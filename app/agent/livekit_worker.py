#!/usr/bin/env python3
"""LiveKit Agent worker for Kallio demo.

This worker is designed for the `livekit_sarvam_bulbul_v3` runtime selected from
the `/demo` dropdown. It keeps conversation reasoning in OpenAI and speech
output in Sarvam (`bulbul:v3`), while preserving interruption behavior.
"""

from __future__ import annotations

import asyncio
import math
import inspect
import json
import logging
import os
import re
import sys
import time
import wave
from array import array
from dataclasses import dataclass
from typing import Any

logger = logging.getLogger("kallio.livekit.worker")

from livekit.agents import (
    Agent,
    AgentSession,
    AutoSubscribe,
    JobContext,
    WorkerOptions,
    cli,
    stt as lk_stt,
)
from livekit.plugins import openai, sarvam, silero

try:
    from livekit.plugins import deepgram
except Exception:  # pragma: no cover - optional dependency in some environments
    deepgram = None

try:
    from livekit import rtc as lk_rtc
except Exception:  # pragma: no cover - optional dependency in some environments
    lk_rtc = None


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip() or default


def _env_int(name: str, default: int) -> int:
    raw = _env(name, str(default))
    try:
        value = int(raw)
    except ValueError:
        return default
    return value if value > 0 else default


def _env_bool(name: str, default: bool) -> bool:
    raw = _env(name, "true" if default else "false").strip().lower()
    if raw in {"1", "true", "yes", "on"}:
        return True
    if raw in {"0", "false", "no", "off"}:
        return False
    return default


def _normalize_transcript(value: str | None) -> str:
    if not value:
        return ""
    normalized = " ".join(str(value).strip().lower().split())
    return normalized


def _stt_supports_streaming(stt_backend: Any) -> bool:
    if stt_backend is None:
        return False
    capabilities = getattr(stt_backend, "capabilities", None)
    if capabilities is not None:
        streaming = getattr(capabilities, "streaming", None)
        if isinstance(streaming, bool):
            return streaming
    return False


def _backend_name(instance: Any) -> str | None:
    if instance is None:
        return None
    instance_type = type(instance)
    module_name = getattr(instance_type, "__module__", "") or ""
    class_name = getattr(instance_type, "__name__", "") or "unknown"
    if module_name:
        return f"{module_name}.{class_name}"
    return class_name


def _truncate_preview(value: str, *, max_chars: int) -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    if max_chars <= 0:
        return ""
    return text[:max_chars]


@dataclass
class SessionMetadata:
    instructions: str
    scenario_id: str
    language_mode: str
    model_id: str
    call_id: str


def parse_session_metadata(raw: str | None) -> SessionMetadata:
    if not raw:
        return SessionMetadata(
            instructions="You are a concise Hinglish real-estate sales agent.",
            scenario_id="unknown",
            language_mode="hinglish",
            model_id="livekit_sarvam_bulbul_v3",
            call_id="unknown",
        )
    try:
        payload: dict[str, Any] = json.loads(raw)
    except json.JSONDecodeError:
        payload = {}
    return SessionMetadata(
        instructions=str(payload.get("instructions") or "You are a concise Hinglish sales agent."),
        scenario_id=str(payload.get("scenario_id") or "unknown"),
        language_mode=str(payload.get("language_mode") or "hinglish"),
        model_id=str(payload.get("model_id") or "livekit_sarvam_bulbul_v3"),
        call_id=str(payload.get("call_id") or "unknown"),
    )


class KallioSalesAgent(Agent):
    pass


CONTROL_TOPIC = "agent-control"
EVENTS_TOPIC = "agent-events"
SARVAM_MODEL_SPEAKER_COMPATIBILITY = {
    "bulbul:v2": {
        "anushka",
        "manisha",
        "vidya",
        "arya",
        "abhilash",
        "karun",
        "hitesh",
    },
    "bulbul:v3": {
        "shubh",
        "ritu",
        "rahul",
        "pooja",
        "simran",
        "kavya",
        "amit",
        "ratan",
        "rohan",
        "dev",
        "ishita",
        "shreya",
        "manan",
        "sumit",
        "priya",
        "aditya",
        "kabir",
        "neha",
        "varun",
        "roopa",
        "aayan",
        "ashutosh",
        "advait",
        "amelia",
        "sophia",
    },
}


def _normalize_sarvam_model(model: str) -> str:
    normalized = str(model or "").strip().lower()
    if normalized == "bulbul:v3-beta":
        return "bulbul:v3"
    return normalized


def _validate_sarvam_speaker(model: str, speaker: str) -> tuple[bool, str | None]:
    normalized_model = _normalize_sarvam_model(model)
    normalized_speaker = str(speaker or "").strip().lower()
    compatible = SARVAM_MODEL_SPEAKER_COMPATIBILITY.get(normalized_model)
    if compatible is None:
        return True, None
    if normalized_speaker in compatible:
        return True, None
    compatible_list = ", ".join(sorted(compatible))
    message = (
        f"Speaker '{speaker}' is not compatible with model '{normalized_model}'. "
        f"Compatible speakers: {compatible_list}"
    )
    return False, message


async def _publish_event(ctx: JobContext, event: dict[str, Any]) -> bool:
    """Best-effort event publishing for browser debug timeline."""
    try:
        event.setdefault("_provider", "livekit_agent_adapter")
        payload = json.dumps(event).encode("utf-8")
        await ctx.room.local_participant.publish_data(payload, topic=EVENTS_TOPIC)
        return True
    except Exception as error:
        logger.warning(
            "publish_event_failed type=%s error=%s",
            str(event.get("type") or "unknown"),
            type(error).__name__,
        )
        return False


def _build_openai_llm_backend(model: str) -> tuple[Any, str]:
    responses_namespace = getattr(openai, "responses", None)
    responses_ctor = getattr(responses_namespace, "LLM", None) if responses_namespace is not None else None
    if callable(responses_ctor):
        return responses_ctor(model=model), "responses"
    llm_ctor = getattr(openai, "LLM", None)
    if callable(llm_ctor):
        return llm_ctor(model=model), "chat_completions"
    raise RuntimeError("OpenAI LiveKit plugin missing LLM constructor")


def _extract_track_source(value: Any) -> str | None:
    if value is None:
        return None
    source = getattr(value, "source", None)
    if source is None:
        return None
    return str(source)


def _classify_track_source(source_value: Any) -> tuple[str | None, str, bool]:
    raw = str(source_value).strip() if source_value is not None else None
    normalized = (raw or "").lower()

    numeric_value: int | None = None
    if raw is not None:
        try:
            numeric_value = int(raw)
        except (TypeError, ValueError):
            numeric_value = None

    if "microphone" in normalized:
        return raw, "microphone", True
    if "screen_share_audio" in normalized or "screenshareaudio" in normalized:
        return raw, "screen_share_audio", False
    if "screen_share" in normalized or "screenshare" in normalized:
        return raw, "screen_share", False
    if "camera" in normalized:
        return raw, "camera", False

    if numeric_value == 2:
        return raw, "microphone", True
    if numeric_value == 1:
        return raw, "camera", False
    if numeric_value == 3:
        return raw, "screen_share", False
    if numeric_value == 4:
        return raw, "screen_share_audio", False
    if numeric_value == 0:
        return raw, "unknown", False

    return raw, "unknown", False


def _extract_track_kind(value: Any) -> str | None:
    if value is None:
        return None
    kind = getattr(value, "kind", None)
    if kind is None:
        return None
    return str(kind)


def _extract_track_sid(value: Any) -> str | None:
    if value is None:
        return None
    sid = getattr(value, "sid", None) or getattr(value, "track_sid", None)
    if sid is None:
        return None
    return str(sid)


def _extract_track(value: Any) -> Any | None:
    for candidate in (
        value,
        getattr(value, "track", None) if value is not None else None,
        getattr(value, "audio_track", None) if value is not None else None,
    ):
        if candidate is None:
            continue
        if getattr(candidate, "kind", None) is not None and _extract_track_sid(candidate):
            return candidate
    return None


def _extract_publication(value: Any) -> Any | None:
    for candidate in (
        value,
        getattr(value, "publication", None) if value is not None else None,
        getattr(value, "track_publication", None) if value is not None else None,
    ):
        if candidate is None:
            continue
        if hasattr(candidate, "source") and (hasattr(candidate, "is_muted") or hasattr(candidate, "muted")):
            return candidate
    return None


def _extract_publication_muted(value: Any) -> bool | None:
    if value is None:
        return None
    muted = getattr(value, "is_muted", None)
    if muted is None:
        muted = getattr(value, "muted", None)
    if muted is None:
        return None
    return bool(muted)


def _is_audio_kind(kind_value: str | None) -> bool:
    if kind_value is None:
        return False
    normalized = str(kind_value).strip().lower()
    if "audio" in normalized:
        return True
    return normalized in {"1", "kind_audio", "trackkind.kind_audio"}


def _safe_slug(value: str | None, fallback: str) -> str:
    text = str(value or "").strip()
    if not text:
        return fallback
    text = re.sub(r"[^a-zA-Z0-9_-]+", "_", text)
    return text[:64] or fallback


def _pcm16_rms_peak(frame_data: bytes) -> tuple[float, int, int]:
    if not frame_data:
        return 0.0, 0, 0
    usable_len = len(frame_data) - (len(frame_data) % 2)
    if usable_len <= 0:
        return 0.0, 0, 0
    samples = array("h")
    samples.frombytes(frame_data[:usable_len])
    if sys.byteorder != "little":
        samples.byteswap()
    sample_count = len(samples)
    if sample_count <= 0:
        return 0.0, 0, 0
    sum_sq = 0
    peak = 0
    for sample in samples:
        value = int(sample)
        abs_value = abs(value)
        if abs_value > peak:
            peak = abs_value
        sum_sq += value * value
    rms = math.sqrt(sum_sq / sample_count)
    return rms, peak, sample_count


def _coerce_bytes(value: Any) -> bytes | None:
    if value is None:
        return None
    if isinstance(value, bytes):
        return value
    if isinstance(value, bytearray):
        return bytes(value)
    if isinstance(value, memoryview):
        return value.tobytes()
    if isinstance(value, str):
        return value.encode("utf-8")
    return None


def _extract_identity(value: Any) -> str | None:
    if value is None:
        return None
    identity = getattr(value, "identity", None)
    if identity:
        return str(identity)
    participant = getattr(value, "participant", None)
    if participant is not None:
        nested_identity = getattr(participant, "identity", None)
        if nested_identity:
            return str(nested_identity)
    participant_identity = getattr(value, "participant_identity", None)
    if participant_identity:
        return str(participant_identity)
    return None


def _extract_control_message(*args: Any, **kwargs: Any) -> tuple[str | None, str | None, str | None]:
    payload: bytes | None = None
    topic: str | None = None
    sender: str | None = None

    values = list(args) + list(kwargs.values())
    for value in values:
        if value is None:
            continue
        if payload is None:
            payload = _coerce_bytes(value)
        if payload is None:
            payload = _coerce_bytes(getattr(value, "data", None))
        if payload is None:
            payload = _coerce_bytes(getattr(value, "payload", None))

        if topic is None:
            topic_value = getattr(value, "topic", None) or getattr(value, "data_topic", None)
            if isinstance(topic_value, str) and topic_value:
                topic = topic_value
            elif isinstance(value, str) and value in {CONTROL_TOPIC, EVENTS_TOPIC}:
                topic = value

        if sender is None:
            sender = _extract_identity(value)

    if payload is None:
        payload = _coerce_bytes(kwargs.get("data")) or _coerce_bytes(kwargs.get("payload"))
    if topic is None:
        kw_topic = kwargs.get("topic") or kwargs.get("data_topic")
        if isinstance(kw_topic, str) and kw_topic:
            topic = kw_topic
    if sender is None:
        sender = _extract_identity(kwargs.get("participant")) or _extract_identity(kwargs.get("sender"))

    if payload is None:
        return None, topic, sender

    try:
        text = payload.decode("utf-8", errors="ignore").strip()
    except Exception:
        text = ""
    if not text:
        return None, topic, sender
    return text, topic, sender


def _register_room_handler(room: Any, event_name: str, handler: Any) -> bool:
    try:
        room.on(event_name, handler)
        return True
    except TypeError:
        try:
            decorator = room.on(event_name)
            decorator(handler)
            return True
        except Exception:
            return False
    except Exception:
        return False


async def _invoke_session_reply(session: AgentSession) -> tuple[str, Any]:
    for method_name in ("generate_reply", "respond", "request_response"):
        method = getattr(session, method_name, None)
        if not callable(method):
            continue
        result = method()
        if inspect.isawaitable(result):
            result = await result
        return method_name, result
    raise RuntimeError("AgentSession does not expose generate_reply/respond/request_response")


async def _close_session(session: AgentSession) -> None:
    for method_name in ("aclose", "close", "shutdown", "stop"):
        method = getattr(session, method_name, None)
        if not callable(method):
            continue
        try:
            result = method()
            if inspect.isawaitable(result):
                await result
            return
        except Exception:
            continue


class _LoggingSTTWrapper:
    """Transparent STT wrapper that logs raw SpeechEvent lifecycle for debugging.

    Intercepts ``stream()`` calls and emits one ``stt.stream.event.<type>``
    diagnostic event per raw SpeechEvent so we can distinguish between
    "Sarvam never emitted START_OF_SPEECH" and "AgentSession swallowed it".
    """

    def __init__(self, inner: Any, publish_fn: Any, trace_enabled: bool) -> None:
        self._inner = inner
        self._publish_fn = publish_fn
        self._trace_enabled = trace_enabled
        self._stream_count = 0

    @property
    def capabilities(self) -> Any:
        return self._inner.capabilities

    def stream(self, *args: Any, **kwargs: Any) -> Any:
        inner_stream = self._inner.stream(*args, **kwargs)
        if inspect.isawaitable(inner_stream):
            # Backend returned a coroutine — our wrapper is sync and cannot await it.
            # Close the coroutine to suppress "never awaited" warning and emit a diagnostic.
            try:
                inner_stream.close()
            except Exception:
                pass
            if self._trace_enabled:
                asyncio.create_task(
                    self._publish_fn({"type": "stt.stream.backend_async_error"})
                )
            # Wrap None — _iterate will raise TypeError (clearly visible in logs)
            inner_stream = None
        self._stream_count += 1
        if self._trace_enabled:
            asyncio.create_task(
                self._publish_fn({
                    "type": "stt.stream.created",
                    "stream_count": self._stream_count,
                })
            )
        return self._LoggingStream(inner_stream, self._publish_fn, self._trace_enabled)

    class _LoggingStream:
        def __init__(self, inner: Any, publish_fn: Any, trace_enabled: bool) -> None:
            self._inner = inner
            self._publish_fn = publish_fn
            self._trace_enabled = trace_enabled
            self._push_frames = 0
            self._push_bytes = 0
            self._push_last_sample_s = 0.0

        def __aiter__(self) -> Any:
            return self._iterate()

        async def _iterate(self) -> Any:
            async for event in self._inner:
                event_type = str(getattr(event, "type", None) or "")
                if self._trace_enabled:
                    try:
                        alts = getattr(event, "alternatives", None)
                        if alts:
                            raw_text = alts[0].get("text", "") if isinstance(alts[0], dict) else getattr(alts[0], "text", "")
                        else:
                            raw_text = getattr(event, "transcript", "") or ""
                        asyncio.create_task(
                            self._publish_fn({
                                "type": f"stt.stream.event.{event_type.lower()}",
                                "event_type": event_type,
                                "transcript_chars": len(str(raw_text)),
                            })
                        )
                    except Exception:
                        pass
                yield event

        async def __aenter__(self) -> "_LoggingSTTWrapper._LoggingStream":
            enter_fn = getattr(self._inner, "__aenter__", None)
            if callable(enter_fn):
                await enter_fn()
            return self

        async def __aexit__(self, *args: Any) -> None:
            exit_fn = getattr(self._inner, "__aexit__", None)
            if callable(exit_fn):
                await exit_fn(*args)
            else:
                await self.aclose()

        async def aclose(self) -> None:
            close_fn = getattr(self._inner, "aclose", None)
            if callable(close_fn):
                await close_fn()

        def push_frame(self, *args: Any, **kwargs: Any) -> Any:
            result = self._inner.push_frame(*args, **kwargs)
            if self._trace_enabled:
                self._push_frames += 1
                frame = args[0] if args else None
                try:
                    raw = getattr(frame, "data", None) or getattr(frame, "buffer", None) or b""
                    frame_data = bytes(memoryview(raw)) if isinstance(raw, memoryview) else bytes(raw)
                except Exception:
                    frame_data = b""
                self._push_bytes += len(frame_data)
                now = time.monotonic()
                if now - self._push_last_sample_s >= 1.0:
                    self._push_last_sample_s = now
                    asyncio.create_task(
                        self._publish_fn({
                            "type": "stt.audio_push.sample",
                            "push_frames": self._push_frames,
                            "push_bytes": self._push_bytes,
                        })
                    )
            return result

        def end_input(self, *args: Any, **kwargs: Any) -> Any:
            if self._trace_enabled:
                asyncio.create_task(
                    self._publish_fn({
                        "type": "stt.audio_push.end_input",
                        "push_frames_total": self._push_frames,
                        "push_bytes_total": self._push_bytes,
                    })
                )
            return self._inner.end_input(*args, **kwargs)


class LivekitControlAdapter:
    def __init__(
        self,
        ctx: JobContext,
        session: AgentSession,
        metadata: SessionMetadata,
        *,
        stt_listening_timeout_ms: int,
    ) -> None:
        self._ctx = ctx
        self._session = session
        self._metadata = metadata
        self._active_response_id: str | None = None
        self._active_speech_handle: Any | None = None
        self._cancelled_response_ids: set[str] = set()
        self._response_ids_seen: set[str] = set()
        self._last_user_transcript_normalized: str = ""
        self._last_user_transcript_at_ms: int = 0
        self._duplicate_cooldown_ms = _env_int("LIVEKIT_DUPLICATE_TRANSCRIPT_COOLDOWN_MS", 6_000)
        self._stt_listening_timeout_ms = max(2_000, int(stt_listening_timeout_ms))
        self._stt_watchdog_task: asyncio.Task[Any] | None = None
        self._stt_watchdog_seq = 0
        self._stt_watchdog_window_id: str | None = None
        self._stt_watchdog_source: str | None = None
        self._stt_watchdog_started_at_ms: int = 0
        self._user_state: str = "unknown"
        self._last_worker_transcript_event_ms: int = 0
        self._last_worker_transcript_event_type: str | None = None
        self._last_input_activity_published_at_ms: int = 0
        self._trace_enabled = _env_bool("LIVEKIT_STT_TRACE_ENABLED", False)
        self._trace_sample_ms = max(100, _env_int("LIVEKIT_STT_TRACE_SAMPLE_MS", 1_000))
        self._trace_preview_chars = max(24, _env_int("LIVEKIT_STT_TRACE_PREVIEW_CHARS", 80))
        self._trace_seq = 0
        self._trace_last_sampled_at_ms = 0
        self._lock = asyncio.Lock()

    def _summarize_session_event(self, event: Any) -> dict[str, Any]:
        summary: dict[str, Any] = {}
        for attr in (
            "type",
            "event_type",
            "state",
            "old_state",
            "new_state",
            "is_final",
            "language",
            "speaker_id",
            "reason",
            "reason_code",
        ):
            value = getattr(event, attr, None)
            if value is not None:
                summary[attr] = str(value) if not isinstance(value, (bool, int, float)) else value
        transcript = str(getattr(event, "transcript", "") or "").strip()
        if transcript:
            summary["transcript_chars"] = len(transcript)
            summary["transcript_preview"] = _truncate_preview(transcript, max_chars=self._trace_preview_chars)
        return summary

    async def _handle_generic_session_event(self, event_name: str, event: Any) -> None:
        details = self._summarize_session_event(event)
        await self._emit_trace_event(
            f"session.event.{event_name}",
            sampled=event_name in {"interim_transcript", "input_speech_event", "speech_event"},
            **details,
        )

    async def handle_message(self, message: dict[str, Any], sender: str | None) -> None:
        msg_type = str(message.get("type") or "").strip()
        if not msg_type:
            await self._publish_error("control message missing type")
            return

        if msg_type == "session.update":
            await self._handle_session_update(message)
            return
        if msg_type == "response.create":
            await self._handle_response_create(sender=sender)
            return
        if msg_type == "response.cancel":
            await self._handle_response_cancel()
            return

        await self._publish_error(f"unsupported control message type: {msg_type}")

    async def _emit_trace_event(
        self,
        stage: str,
        *,
        level: str = "info",
        force: bool = False,
        sampled: bool = False,
        **details: Any,
    ) -> None:
        if not self._trace_enabled and not force:
            return

        now_ms = self._now_ms()
        if sampled and not force:
            if self._trace_last_sampled_at_ms > 0 and now_ms - self._trace_last_sampled_at_ms < self._trace_sample_ms:
                return
            self._trace_last_sampled_at_ms = now_ms

        self._trace_seq += 1
        payload = {
            "type": "livekit.stt.trace.stage",
            "level": level,
            "stage": stage,
            "seq": self._trace_seq,
            "call_id": self._metadata.call_id,
            "scenario_id": self._metadata.scenario_id,
            "room_name": getattr(self._ctx.room, "name", None),
            "room_id": self._room_id(),
            "job_id": self._job_id(),
            "window_id": self._stt_watchdog_window_id,
            "details": details,
        }
        await _publish_event(self._ctx, payload)
        if level == "error":
            logger.error("stt_trace %s", json.dumps(payload, ensure_ascii=True))
        elif level == "warn":
            logger.warning("stt_trace %s", json.dumps(payload, ensure_ascii=True))
        else:
            logger.info("stt_trace %s", json.dumps(payload, ensure_ascii=True))

    def bind_session_events(self) -> None:
        def _spawn(coro: Any) -> None:
            if inspect.isawaitable(coro):
                asyncio.create_task(coro)

        def _on_user_input_transcribed(event: Any) -> None:
            transcript = str(getattr(event, "transcript", "") or "").strip()
            is_final = bool(getattr(event, "is_final", False))
            logger.info(
                "user_input_transcribed fired: is_final=%s transcript_len=%d preview=%s",
                is_final,
                len(transcript),
                transcript[:80] if transcript else "(empty)",
            )
            _spawn(
                self._emit_trace_event(
                    "session.user_input_transcribed.callback",
                    is_final=is_final,
                    transcript_chars=len(transcript),
                    transcript_preview=_truncate_preview(transcript, max_chars=self._trace_preview_chars),
                    user_state=self._user_state,
                )
            )
            _spawn(self._handle_user_input_transcribed(event))

        def _on_agent_state_changed(event: Any) -> None:
            _spawn(
                _publish_event(
                    self._ctx,
                    {
                        "type": "agent.state_changed",
                        "old_state": getattr(event, "old_state", None),
                        "new_state": getattr(event, "new_state", None),
                    },
                )
            )

        def _on_user_state_changed(event: Any) -> None:
            _spawn(self._handle_user_state_changed(event))

        def _on_speech_created(event: Any) -> None:
            _spawn(self._handle_speech_created(event))

        def _on_error(event: Any) -> None:
            source = getattr(event, "source", None)
            error = getattr(event, "error", None)
            reason_code = getattr(event, "reason_code", None) or getattr(error, "reason_code", None)
            logger.error(
                "session error: source=%s reason_code=%s message=%s",
                source,
                reason_code,
                str(error)[:220] if error else "unknown",
            )
            _spawn(
                _publish_event(
                    self._ctx,
                    {
                        "type": "error",
                        "error": {
                            "message": str(error)[:220] if error else "unknown session error",
                            "source": str(source)[:120] if source else None,
                            "reason_code": str(reason_code)[:120] if reason_code else None,
                        },
                    },
                )
            )
            _spawn(
                self._emit_trace_event(
                    "session.error",
                    level="error",
                    force=True,
                    source=str(source)[:120] if source else None,
                    reason_code=str(reason_code)[:120] if reason_code else None,
                    message=str(error)[:220] if error else "unknown",
                )
            )

        def _make_generic_handler(event_name: str) -> Any:
            def _handler(event: Any) -> None:
                _spawn(self._handle_generic_session_event(event_name, event))
            return _handler

        self._session.on("user_input_transcribed", _on_user_input_transcribed)
        self._session.on("agent_state_changed", _on_agent_state_changed)
        self._session.on("user_state_changed", _on_user_state_changed)
        self._session.on("speech_created", _on_speech_created)
        self._session.on("error", _on_error)
        for event_name in (
            "input_speech_started",
            "input_speech_stopped",
            "interim_transcript",
            "final_transcript",
            "input_speech_event",
            "speech_event",
            "stt_event",
        ):
            try:
                self._session.on(event_name, _make_generic_handler(event_name))
            except Exception:
                continue

    async def shutdown(self) -> None:
        await self._clear_stt_listening_watchdog(reason="shutdown")
        speech_handle = self._active_speech_handle
        if speech_handle is not None:
            interrupt = getattr(speech_handle, "interrupt", None)
            if callable(interrupt):
                try:
                    maybe_future = interrupt(force=True)
                    if inspect.isawaitable(maybe_future):
                        await maybe_future
                except Exception:
                    pass
        self._active_speech_handle = None
        self._active_response_id = None

    def _now_ms(self) -> int:
        return int(asyncio.get_event_loop().time() * 1000)

    def _job_id(self) -> str | None:
        job = getattr(self._ctx, "job", None)
        if job is None:
            return None
        for attr in ("id", "job_id", "jid"):
            value = getattr(job, attr, None)
            if value:
                return str(value)
        return None

    def _room_id(self) -> str | None:
        job = getattr(self._ctx, "job", None)
        if job is not None:
            for attr in ("room_id", "room_sid", "sid"):
                value = getattr(job, attr, None)
                if value:
                    return str(value)
            job_room = getattr(job, "room", None)
            if job_room is not None:
                for attr in ("id", "room_id", "sid", "room_sid"):
                    value = getattr(job_room, attr, None)
                    if value:
                        return str(value)

        room = getattr(self._ctx, "room", None)
        if room is None:
            return None
        for attr in ("sid", "room_sid", "id"):
            value = getattr(room, attr, None)
            if inspect.isawaitable(value):
                continue
            if value:
                return str(value)
        return None

    async def _clear_stt_listening_watchdog(self, reason: str | None = None) -> None:
        task = self._stt_watchdog_task
        window_id = self._stt_watchdog_window_id
        source = self._stt_watchdog_source
        active_for_ms = (
            self._now_ms() - self._stt_watchdog_started_at_ms
            if self._stt_watchdog_started_at_ms > 0
            else None
        )
        if task is not None:
            task.cancel()
        self._stt_watchdog_task = None
        self._stt_watchdog_window_id = None
        self._stt_watchdog_source = None
        self._stt_watchdog_started_at_ms = 0
        if reason and window_id:
            await _publish_event(
                self._ctx,
                {
                    "type": "livekit.stt.no_transcript_watchdog.cleared",
                    "window_id": window_id,
                    "source": source,
                    "reason": reason,
                    "active_for_ms": active_for_ms,
                },
            )
            await self._emit_trace_event(
                "watchdog.cleared",
                window_id=window_id,
                source=source,
                reason=reason,
                active_for_ms=active_for_ms,
            )

    async def _run_stt_listening_watchdog(self, window_id: str, source: str) -> None:
        try:
            await asyncio.sleep(self._stt_listening_timeout_ms / 1000)
        except asyncio.CancelledError:
            return
        if self._stt_watchdog_window_id != window_id:
            return
        elapsed_since_worker_transcript_ms = (
            self._now_ms() - self._last_worker_transcript_event_ms
            if self._last_worker_transcript_event_ms > 0
            else None
        )
        await _publish_event(
            self._ctx,
            {
                "type": "warning",
                "warning": {
                    "message": "No worker transcript event observed within listening timeout",
                    "reason_code": "worker_transcript_missing_during_listening",
                    "window_id": window_id,
                    "source": source,
                    "timeout_ms": self._stt_listening_timeout_ms,
                    "elapsed_since_worker_transcript_ms": elapsed_since_worker_transcript_ms,
                    "last_worker_event_type": self._last_worker_transcript_event_type,
                    "user_state": self._user_state,
                },
            },
        )
        await self._emit_trace_event(
            "watchdog.timeout",
            level="warn",
            force=True,
            window_id=window_id,
            source=source,
            timeout_ms=self._stt_listening_timeout_ms,
            elapsed_since_worker_transcript_ms=elapsed_since_worker_transcript_ms,
            last_worker_event_type=self._last_worker_transcript_event_type,
            user_state=self._user_state,
        )

    async def _start_stt_listening_watchdog(self, source: str) -> None:
        await self._clear_stt_listening_watchdog(reason=None)
        self._stt_watchdog_seq += 1
        window_id = f"stt_watchdog_{self._stt_watchdog_seq}"
        self._stt_watchdog_window_id = window_id
        self._stt_watchdog_source = source
        self._stt_watchdog_started_at_ms = self._now_ms()
        await _publish_event(
            self._ctx,
            {
                "type": "livekit.stt.no_transcript_watchdog.started",
                "window_id": window_id,
                "source": source,
                "timeout_ms": self._stt_listening_timeout_ms,
                "user_state": self._user_state,
                "last_worker_event_type": self._last_worker_transcript_event_type,
            },
        )
        await self._emit_trace_event(
            "watchdog.started",
            window_id=window_id,
            source=source,
            timeout_ms=self._stt_listening_timeout_ms,
            user_state=self._user_state,
            last_worker_event_type=self._last_worker_transcript_event_type,
        )
        self._stt_watchdog_task = asyncio.create_task(
            self._run_stt_listening_watchdog(window_id=window_id, source=source)
        )

    async def _handle_user_state_changed(self, event: Any) -> None:
        old_state_raw = str(getattr(event, "old_state", "") or "").strip()
        new_state_raw = str(getattr(event, "new_state", "") or "").strip()
        new_state = new_state_raw.lower()
        self._user_state = new_state or "unknown"
        await _publish_event(
            self._ctx,
            {
                "type": "user.state_changed",
                "old_state": old_state_raw or None,
                "new_state": new_state_raw or None,
            },
        )
        await self._emit_trace_event(
            "user.state.changed",
            old_state=old_state_raw or None,
            new_state=new_state_raw or None,
        )
        if new_state in {"listening", "away"}:
            await self._start_stt_listening_watchdog(source=f"user_state:{new_state}")
            return
        await self._clear_stt_listening_watchdog(reason=f"user_state:{new_state or 'unknown'}")

    async def _note_worker_transcript_event(
        self,
        *,
        event_type: str,
        is_final: bool,
        transcript_chars: int,
    ) -> None:
        now_ms = self._now_ms()
        self._last_worker_transcript_event_ms = now_ms
        self._last_worker_transcript_event_type = event_type
        should_publish_activity = (
            is_final
            or self._last_input_activity_published_at_ms <= 0
            or now_ms - self._last_input_activity_published_at_ms >= 1_000
        )
        if should_publish_activity:
            self._last_input_activity_published_at_ms = now_ms
            await _publish_event(
                self._ctx,
                {
                    "type": "livekit.stt.input_activity",
                    "source": event_type,
                    "is_final": is_final,
                    "transcript_chars": transcript_chars,
                    "user_state": self._user_state,
                    "window_id": self._stt_watchdog_window_id,
                },
            )
        if self._user_state in {"listening", "away"}:
            await self._start_stt_listening_watchdog(source=f"worker_transcript:{event_type}")
        await self._emit_trace_event(
            "worker.transcript.observed",
            sampled=True,
            event_type=event_type,
            is_final=is_final,
            transcript_chars=transcript_chars,
            user_state=self._user_state,
            last_worker_event_type=self._last_worker_transcript_event_type,
        )

    async def _handle_session_update(self, message: dict[str, Any]) -> None:
        session_payload = message.get("session")
        await _publish_event(
            self._ctx,
            {
                "type": "session.updated",
                "session": {
                    "scenario_id": self._metadata.scenario_id,
                    "language_mode": self._metadata.language_mode,
                    "model_id": self._metadata.model_id,
                    "call_id": self._metadata.call_id,
                    "has_session_payload": isinstance(session_payload, dict),
                    "worker_turn_control": "worker",
                },
            },
        )

    def _extract_response_id(self, speech_handle: Any) -> str:
        handle_id = getattr(speech_handle, "id", None)
        if isinstance(handle_id, str) and handle_id.strip():
            return handle_id.strip()
        return f"resp_fallback_{int(asyncio.get_event_loop().time() * 1000)}"

    def _speech_done(self, speech_handle: Any) -> bool:
        done_attr = getattr(speech_handle, "done", None)
        if callable(done_attr):
            try:
                return bool(done_attr())
            except Exception:
                return False
        return bool(done_attr)

    def _is_duplicate_user_transcript(self, transcript: str) -> tuple[bool, str]:
        normalized = _normalize_transcript(transcript)
        if not normalized:
            return True, "empty_transcript"
        now_ms = int(asyncio.get_event_loop().time() * 1000)
        if (
            self._last_user_transcript_normalized
            and self._last_user_transcript_normalized == normalized
            and now_ms - self._last_user_transcript_at_ms <= self._duplicate_cooldown_ms
        ):
            return True, "duplicate_user_transcript"

        self._last_user_transcript_normalized = normalized
        self._last_user_transcript_at_ms = now_ms
        return False, "accepted"

    async def _handle_user_input_transcribed(self, event: Any) -> None:
        transcript = str(getattr(event, "transcript", "") or "").strip()
        is_final = bool(getattr(event, "is_final", False))
        if not transcript:
            logger.debug(
                "user_input_transcribed skipped (empty transcript); is_final=%s",
                is_final,
            )
            await self._emit_trace_event(
                "worker.transcript.empty",
                level="warn",
                is_final=is_final,
            )
            return
        transcript_event_type = "livekit.stt.transcript.final" if is_final else "livekit.stt.transcript.partial"
        await self._note_worker_transcript_event(
            event_type=transcript_event_type,
            is_final=is_final,
            transcript_chars=len(transcript),
        )

        transcript_event_published = await _publish_event(
            self._ctx,
            {
                "type": transcript_event_type,
                "transcript_preview": transcript[:120],
                "transcript_chars": len(transcript),
                "is_final": is_final,
                "provider": "livekit_worker_stt",
                "language": getattr(event, "language", None),
                "speaker_id": getattr(event, "speaker_id", None),
            },
        )
        if not transcript_event_published:
            await self._emit_trace_event(
                "worker.transcript.publish_failed",
                level="error",
                force=True,
                event_type=transcript_event_type,
            )

        if is_final:
            blocked, reason = self._is_duplicate_user_transcript(transcript)
            if blocked:
                await _publish_event(
                    self._ctx,
                    {
                        "type": "user.transcript.rejected",
                        "transcript_preview": transcript[:120],
                        "reason": reason,
                        "provider": "livekit_worker_stt",
                    },
                )
                return

        transcript_completed_published = await _publish_event(
            self._ctx,
            {
                "type": "conversation.item.input_audio_transcription.completed" if is_final else "conversation.item.input_audio_transcription.partial",
                "transcript": transcript,
                "is_final": is_final,
                "provider": "livekit_worker_stt",
                "language": getattr(event, "language", None),
                "speaker_id": getattr(event, "speaker_id", None),
            },
        )
        if not transcript_completed_published:
            await self._emit_trace_event(
                "worker.conversation_transcript.publish_failed",
                level="error",
                force=True,
                event_type="conversation.item.input_audio_transcription.completed" if is_final else "conversation.item.input_audio_transcription.partial",
            )

    async def _register_speech_handle(
        self,
        speech_handle: Any,
        *,
        source: str,
        sender: str | None = None,
        adapter_method: str | None = None,
    ) -> None:
        response_id = self._extract_response_id(speech_handle)
        async with self._lock:
            if response_id in self._response_ids_seen:
                return
            self._response_ids_seen.add(response_id)
            self._active_response_id = response_id
            self._active_speech_handle = speech_handle

        await _publish_event(
            self._ctx,
            {
                "type": "response.created",
                "response": {
                    "id": response_id,
                },
                "sender": sender,
                "adapter": {
                    "source": source,
                    "method": adapter_method,
                },
            },
        )

        callback = getattr(speech_handle, "add_done_callback", None)
        if callable(callback):
            def _on_done(done_handle: Any) -> None:
                asyncio.create_task(self._on_speech_done(done_handle))

            callback(_on_done)
            return

        await self._on_speech_done(speech_handle)

    async def _on_speech_done(self, speech_handle: Any) -> None:
        response_id = self._extract_response_id(speech_handle)
        async with self._lock:
            was_cancelled = response_id in self._cancelled_response_ids
            if was_cancelled:
                self._cancelled_response_ids.discard(response_id)
            if self._active_response_id == response_id:
                self._active_response_id = None
                self._active_speech_handle = None

        if was_cancelled:
            return

        await _publish_event(
            self._ctx,
            {
                "type": "response.output_audio.done",
                "response_id": response_id,
            },
        )
        await _publish_event(
            self._ctx,
            {
                "type": "response.done",
                "response": {
                    "id": response_id,
                    "output": [],
                },
            },
        )

    async def _handle_speech_created(self, event: Any) -> None:
        speech_handle = getattr(event, "speech_handle", None)
        if speech_handle is None:
            return
        await self._register_speech_handle(
            speech_handle,
            source=f"session_{getattr(event, 'source', 'generate_reply')}",
            sender=None,
            adapter_method=getattr(event, "source", None),
        )

    async def _handle_response_create(self, sender: str | None) -> None:
        async with self._lock:
            if self._active_speech_handle is not None and not self._speech_done(self._active_speech_handle):
                await self._publish_error("response already in progress")
                return
        method_name = None
        try:
            method_name, speech_handle = await _invoke_session_reply(self._session)
            if speech_handle is None:
                raise RuntimeError("session reply did not return a speech handle")
            await self._register_speech_handle(
                speech_handle,
                source="control_response_create",
                sender=sender,
                adapter_method=method_name,
            )
        except Exception as error:
            await _publish_event(
                self._ctx,
                {
                    "type": "response.failed",
                    "response": {
                        "id": self._active_response_id or None,
                    },
                    "error": {
                        "message": str(error),
                        "adapter_method": method_name,
                    },
                },
            )

    async def _handle_response_cancel(self) -> None:
        async with self._lock:
            if not self._active_speech_handle or not self._active_response_id:
                await self._publish_error("no active response found")
                return
            response_id = self._active_response_id
            speech_handle = self._active_speech_handle
            self._cancelled_response_ids.add(response_id)
            self._active_response_id = None
            self._active_speech_handle = None

        interrupt = getattr(speech_handle, "interrupt", None)
        if callable(interrupt):
            try:
                maybe_future = interrupt(force=True)
                if inspect.isawaitable(maybe_future):
                    await maybe_future
            except Exception:
                pass
        await _publish_event(
            self._ctx,
            {
                "type": "response.cancelled",
                "response": {
                    "id": response_id,
                },
            },
        )

    async def _publish_error(self, message: str, reason_code: str | None = None) -> None:
        error_payload: dict[str, Any] = {
            "message": message[:220],
        }
        if reason_code:
            error_payload["reason_code"] = reason_code[:120]
        await _publish_event(
            self._ctx,
            {
                "type": "error",
                "error": error_payload,
            },
        )


async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
    await _publish_event(
        ctx,
        {
            "type": "livekit.room.connected",
            "auto_subscribe": "audio_only",
        },
    )

    metadata = parse_session_metadata(getattr(ctx.room, "metadata", None))
    instructions = metadata.instructions
    raw_metadata = json.loads(getattr(ctx.room, "metadata", None) or "{}")
    tts_meta = raw_metadata.get("tts", {}) if isinstance(raw_metadata, dict) else {}
    sarvam_model = tts_meta.get("model") or _env("SARVAM_TTS_MODEL", "bulbul:v3")
    sarvam_speaker = tts_meta.get("speaker") or _env("SARVAM_SPEAKER", "shubh")
    sarvam_language = tts_meta.get("target_language_code") or _env("SARVAM_TARGET_LANGUAGE_CODE", "en-IN")

    speaker_ok, speaker_error = _validate_sarvam_speaker(sarvam_model, sarvam_speaker)
    if not speaker_ok:
        await _publish_event(
            ctx,
            {
                "type": "error",
                "error": {
                    "message": speaker_error,
                    "reason_code": "config_invalid_sarvam_voice",
                    "sarvam_tts_model": sarvam_model,
                    "sarvam_speaker": sarvam_speaker,
                },
            },
        )
        return

    try:
        tts = sarvam.TTS(
            model=sarvam_model,
            speaker=sarvam_speaker,
            target_language_code=sarvam_language,
        )
    except Exception as error:
        message = str(error)
        reason_code = "config_invalid_sarvam_voice" if "not compatible" in message.lower() else "worker_tts_init_failed"
        await _publish_event(
            ctx,
            {
                "type": "error",
                "error": {
                    "message": message[:220],
                    "reason_code": reason_code,
                    "sarvam_tts_model": sarvam_model,
                    "sarvam_speaker": sarvam_speaker,
                },
            },
        )
        return

    stt_backend = None
    stt_provider_requested = _env("LIVEKIT_STT_PROVIDER", "sarvam").strip().lower() or "sarvam"
    stt_provider_effective = "none"
    stt_provider_issue: str | None = None
    openai_stt_model = _env("OPENAI_STT_MODEL", "gpt-4o-mini-transcribe")
    openai_stt_lang = _env("OPENAI_STT_LANGUAGE", "en")
    deepgram_stt_model = _env("DEEPGRAM_STT_MODEL", "nova-3")
    deepgram_stt_lang = _env("DEEPGRAM_STT_LANGUAGE", "multi")
    deepgram_api_key_present = bool(_env("DEEPGRAM_API_KEY", ""))
    sarvam_stt_model = _env("SARVAM_STT_MODEL", "saaras:v3")
    sarvam_stt_mode = _env("SARVAM_STT_MODE", "codemix")
    sarvam_stt_lang = _env("SARVAM_STT_LANGUAGE", "en-IN")
    sarvam_stt_sample_rate = _env_int("SARVAM_STT_SAMPLE_RATE", 16_000)
    sarvam_stt_high_vad_sensitivity = _env_bool("SARVAM_STT_HIGH_VAD_SENSITIVITY", True)
    sarvam_stt_flush_signal = _env_bool("SARVAM_STT_FLUSH_SIGNAL", True)
    sarvam_stt_input_audio_codec = _env("SARVAM_STT_INPUT_AUDIO_CODEC", "")
    sarvam_api_key_present = bool(_env("SARVAM_API_KEY", ""))
    openai_llm_model = _env("OPENAI_LLM_MODEL", "gpt-4o-mini")
    stt_listening_timeout_ms = _env_int("LIVEKIT_STT_LISTENING_TIMEOUT_MS", 12_000)
    stt_debug_wav_enabled = _env_bool("LIVEKIT_STT_DEBUG_WAV_ENABLED", False)
    stt_debug_wav_seconds = max(1, _env_int("LIVEKIT_STT_DEBUG_WAV_SECONDS", 3))
    if stt_provider_requested == "deepgram":
        deepgram_stt_ctor = getattr(deepgram, "STT", None) if deepgram is not None else None
        if deepgram is None or not callable(deepgram_stt_ctor):
            stt_provider_issue = "deepgram_plugin_missing"
        elif not deepgram_api_key_present:
            stt_provider_issue = "deepgram_api_key_missing"
        else:
            try:
                try:
                    stt_backend = deepgram_stt_ctor(model=deepgram_stt_model, language=deepgram_stt_lang)
                except TypeError:
                    stt_backend = deepgram_stt_ctor(model=deepgram_stt_model)
            except Exception as error:
                stt_provider_issue = f"deepgram_init_failed:{type(error).__name__}"
    elif stt_provider_requested == "openai":
        openai_stt_ctor = getattr(openai, "STT", None)
        if callable(openai_stt_ctor):
            try:
                stt_backend = openai_stt_ctor(model=openai_stt_model, language=openai_stt_lang)
            except TypeError:
                stt_backend = openai_stt_ctor(model=openai_stt_model)
            except Exception as error:
                stt_provider_issue = f"openai_stt_init_failed:{type(error).__name__}"
        else:
            stt_provider_issue = "openai_stt_ctor_missing"
    elif stt_provider_requested == "sarvam":
        sarvam_stt_ctor = getattr(sarvam, "STT", None)
        if not callable(sarvam_stt_ctor):
            stt_provider_issue = "sarvam_stt_ctor_missing"
        elif not sarvam_api_key_present:
            stt_provider_issue = "sarvam_api_key_missing"
        else:
            sarvam_full_kwargs: dict[str, Any] = {
                "model": sarvam_stt_model,
                "mode": sarvam_stt_mode,
                "language": sarvam_stt_lang,
                "sample_rate": sarvam_stt_sample_rate,
                "high_vad_sensitivity": sarvam_stt_high_vad_sensitivity,
                "flush_signal": sarvam_stt_flush_signal,
            }
            if sarvam_stt_input_audio_codec:
                sarvam_full_kwargs["input_audio_codec"] = sarvam_stt_input_audio_codec
            try:
                stt_backend = sarvam_stt_ctor(**sarvam_full_kwargs)
            except TypeError:
                try:
                    reduced_kwargs = dict(sarvam_full_kwargs)
                    for field_name in (
                        "input_audio_codec",
                        "flush_signal",
                        "high_vad_sensitivity",
                        "sample_rate",
                        "mode",
                    ):
                        if field_name in reduced_kwargs:
                            reduced_kwargs.pop(field_name)
                            try:
                                stt_backend = sarvam_stt_ctor(**reduced_kwargs)
                                break
                            except TypeError:
                                continue
                    else:
                        stt_backend = sarvam_stt_ctor(model=sarvam_stt_model, language=sarvam_stt_lang)
                except TypeError:
                    stt_backend = sarvam_stt_ctor(model=sarvam_stt_model)
            except Exception as error:
                stt_provider_issue = f"sarvam_stt_init_failed:{type(error).__name__}"
    else:
        stt_provider_issue = "unsupported_stt_provider"

    if stt_backend is not None:
        stt_provider_effective = stt_provider_requested
    elif stt_provider_issue:
        await _publish_event(
            ctx,
            {
                "type": "error",
                "error": {
                    "message": "worker STT provider unavailable",
                    "reason_code": "stt_provider_unavailable",
                    "stt_provider_requested": stt_provider_requested,
                    "stt_provider_issue": stt_provider_issue,
                },
            },
        )
        return

    raw_stt_backend = stt_backend
    raw_stt_streaming_supported = _stt_supports_streaming(raw_stt_backend)
    # Always load VAD — needed for turn detection, interruption handling, and StreamAdapter.
    vad_backend = silero.VAD.load()
    # Wrap non-streaming STT with StreamAdapter so VAD-gated audio chunks reach the batch API.
    # StreamAdapter reports capabilities.streaming=True, but does NOT provide real-time endpointing,
    # so always use "vad" turn detection for non-streaming backends.
    if raw_stt_backend is not None and not raw_stt_streaming_supported:
        stt_backend = lk_stt.StreamAdapter(stt=raw_stt_backend, vad=vad_backend)
    turn_detection_mode = "stt" if raw_stt_streaming_supported else "vad"
    if stt_backend is not None and _env_bool("LIVEKIT_STT_TRACE_ENABLED", False):
        stt_backend = _LoggingSTTWrapper(
            inner=stt_backend,
            publish_fn=lambda evt: _publish_event(ctx, evt),
            trace_enabled=True,
        )
    if "realtime" in openai_llm_model.lower():
        await _publish_event(
            ctx,
            {
                "type": "warning",
                "warning": {
                    "message": (
                        "OPENAI_LLM_MODEL appears to be a realtime model; use a chat model "
                        "such as gpt-4o-mini for LiveKit worker reasoning"
                    ),
                    "reason_code": "config_suspect_openai_llm_model",
                    "openai_llm_model": openai_llm_model,
                },
            },
        )

    llm_backend, llm_backend_mode = _build_openai_llm_backend(openai_llm_model)
    if llm_backend_mode != "responses":
        await _publish_event(
            ctx,
            {
                "type": "warning",
                "warning": {
                    "message": "openai.responses.LLM unavailable; falling back to openai.LLM",
                    "reason_code": "openai_llm_backend_fallback",
                    "openai_llm_backend_mode": llm_backend_mode,
                },
            },
        )
    session = AgentSession(
        turn_detection=turn_detection_mode,
        stt=stt_backend,
        llm=llm_backend,
        tts=tts,
        vad=vad_backend,
        allow_interruptions=True,
    )
    control_adapter = LivekitControlAdapter(
        ctx=ctx,
        session=session,
        metadata=metadata,
        stt_listening_timeout_ms=stt_listening_timeout_ms,
    )
    control_adapter.bind_session_events()
    stop_event = asyncio.Event()

    await _publish_event(
        ctx,
        {
            "type": "session.updated",
            "session": {
                "scenario_id": metadata.scenario_id,
                "language_mode": metadata.language_mode,
                "model_id": metadata.model_id,
                "call_id": metadata.call_id,
                "worker_turn_control": "worker",
                "stt_configured": stt_backend is not None,
                "stt_provider_requested": stt_provider_requested,
                "stt_provider_effective": stt_provider_effective,
                "stt_provider_issue": stt_provider_issue,
                "openai_llm_model": openai_llm_model,
                "openai_llm_backend_mode": llm_backend_mode,
                "openai_stt_model": openai_stt_model,
                "openai_stt_language": openai_stt_lang,
                "deepgram_stt_model": deepgram_stt_model,
                "deepgram_stt_language": deepgram_stt_lang,
                "sarvam_stt_model": sarvam_stt_model,
                "sarvam_stt_mode": sarvam_stt_mode,
                "sarvam_stt_language": sarvam_stt_lang,
                "sarvam_stt_sample_rate": sarvam_stt_sample_rate,
                "sarvam_stt_high_vad_sensitivity": sarvam_stt_high_vad_sensitivity,
                "sarvam_stt_flush_signal": sarvam_stt_flush_signal,
                "sarvam_stt_input_audio_codec": sarvam_stt_input_audio_codec or None,
                "stt_backend_raw": _backend_name(raw_stt_backend),
                "stt_backend_effective": _backend_name(stt_backend),
                "stt_raw_streaming_supported": raw_stt_streaming_supported,
                "stt_streaming_supported": _stt_supports_streaming(stt_backend),
                "stt_stream_adapter_enabled": raw_stt_backend is not None and not raw_stt_streaming_supported,
                "turn_detection": turn_detection_mode,
                "vad_enabled": vad_backend is not None,
                "stt_no_transcript_timeout_ms": stt_listening_timeout_ms,
                "stt_trace_enabled": _env_bool("LIVEKIT_STT_TRACE_ENABLED", False),
                "stt_trace_sample_ms": _env_int("LIVEKIT_STT_TRACE_SAMPLE_MS", 1_000),
                "stt_trace_preview_chars": _env_int("LIVEKIT_STT_TRACE_PREVIEW_CHARS", 80),
                "stt_debug_wav_enabled": stt_debug_wav_enabled,
                "stt_debug_wav_seconds": stt_debug_wav_seconds,
            },
        },
    )
    if stt_backend is None:
        await _publish_event(
            ctx,
            {
                "type": "error",
                "error": {
                    "message": "worker STT backend unavailable; LiveKit turn handling may be degraded",
                },
            },
        )
    if raw_stt_backend is not None and not raw_stt_streaming_supported:
        await _publish_event(
            ctx,
            {
                "type": "info",
                "info": {
                    "message": "worker STT backend is non-streaming; wrapped with StreamAdapter + VAD turn detection",
                    "reason_code": "stt_stream_adapter_enabled",
                },
            },
        )
    await _publish_event(
        ctx,
        {
            "type": "livekit.stt.pipeline.ready",
            "stt_provider_requested": stt_provider_requested,
            "stt_provider_effective": stt_provider_effective,
            "stt_provider_issue": stt_provider_issue,
            "turn_detection": turn_detection_mode,
            "openai_llm_backend_mode": llm_backend_mode,
            "stt_streaming_supported": _stt_supports_streaming(stt_backend),
            "stt_stream_adapter_enabled": raw_stt_backend is not None and not raw_stt_streaming_supported,
            "stt_backend_raw": _backend_name(raw_stt_backend),
            "stt_backend_effective": _backend_name(stt_backend),
            "openai_stt_model": openai_stt_model,
            "openai_stt_language": openai_stt_lang,
            "deepgram_stt_model": deepgram_stt_model,
            "deepgram_stt_language": deepgram_stt_lang,
            "sarvam_stt_model": sarvam_stt_model,
            "sarvam_stt_mode": sarvam_stt_mode,
            "sarvam_stt_language": sarvam_stt_lang,
            "sarvam_stt_sample_rate": sarvam_stt_sample_rate,
            "sarvam_stt_high_vad_sensitivity": sarvam_stt_high_vad_sensitivity,
            "sarvam_stt_flush_signal": sarvam_stt_flush_signal,
            "sarvam_stt_input_audio_codec": sarvam_stt_input_audio_codec or None,
            "vad_enabled": vad_backend is not None,
            "stt_no_transcript_timeout_ms": stt_listening_timeout_ms,
            "stt_debug_wav_enabled": stt_debug_wav_enabled,
            "stt_debug_wav_seconds": stt_debug_wav_seconds,
        },
    )
    await _publish_event(
        ctx,
        {
            "type": "stt.output_config.snapshot",
            "room_text_output": str(getattr(ctx.room, "text_output", None)),
            "room_output_options": str(getattr(ctx.room, "output_options", None)),
            "session_output_options": str(getattr(session, "output_options", None)),
            "session_transcription_enabled": getattr(session, "transcription_enabled", None),
            "note": "fields may be unavailable depending on SDK/runtime",
        },
    )

    audio_monitor_tasks: dict[str, asyncio.Task[Any]] = {}

    async def _monitor_audio_track(
        *,
        track: Any,
        track_sid: str,
        participant_identity: str | None,
        publication_source: str | None,
        publication_muted: bool | None,
    ) -> None:
        frames_total = 0
        bytes_total = 0
        if lk_rtc is None:
            await _publish_event(
                ctx,
                {
                    "type": "livekit.audio_ingress.monitor_unavailable",
                    "track_sid": track_sid,
                    "reason": "rtc_module_missing",
                },
            )
            return

        stream = None
        try:
            stream = lk_rtc.AudioStream(track=track)
            logger.info(
                "audio_ingress monitor_started track_sid=%s participant=%s publication_source=%s publication_muted=%s",
                track_sid,
                participant_identity,
                publication_source,
                publication_muted,
            )
            sample_accum = 0
            rms_sum = 0.0
            peak_max = 0
            sample_window_start_ms = int(asyncio.get_event_loop().time() * 1000)
            wav_bytes = bytearray()
            wav_capture_seconds = 0.0
            wav_written = False
            wav_sample_rate = 16000
            wav_channels = 1

            await _publish_event(
                ctx,
                {
                    "type": "livekit.audio_ingress.monitor_started",
                    "track_sid": track_sid,
                    "participant_identity": participant_identity,
                    "publication_source": publication_source,
                    "publication_muted": publication_muted,
                },
            )

            async for frame_event in stream:
                frame = getattr(frame_event, "frame", None) or frame_event
                frame_data = bytes(getattr(frame, "data", b"") or b"")
                frame_sample_rate = int(getattr(frame, "sample_rate", 0) or 0)
                frame_channels = int(getattr(frame, "num_channels", 1) or 1)
                frame_samples_per_channel = int(getattr(frame, "samples_per_channel", 0) or 0)
                frame_duration_s = 0.0
                if frame_sample_rate > 0 and frame_samples_per_channel > 0:
                    frame_duration_s = frame_samples_per_channel / frame_sample_rate

                rms, peak, sample_count = _pcm16_rms_peak(frame_data)
                frames_total += 1
                bytes_total += len(frame_data)
                sample_accum += sample_count
                rms_sum += (rms * rms) * sample_count
                if peak > peak_max:
                    peak_max = peak

                if stt_debug_wav_enabled and not wav_written and frame_data:
                    if not wav_bytes:
                        wav_sample_rate = frame_sample_rate if frame_sample_rate > 0 else wav_sample_rate
                        wav_channels = frame_channels if frame_channels > 0 else wav_channels
                    if frame_sample_rate == wav_sample_rate and frame_channels == wav_channels:
                        wav_bytes.extend(frame_data)
                        wav_capture_seconds += frame_duration_s
                    if wav_capture_seconds >= stt_debug_wav_seconds:
                        call_slug = _safe_slug(metadata.call_id, "unknown_call")
                        track_slug = _safe_slug(track_sid, "unknown_track")
                        wav_path = f"/tmp/kallio_stt_debug_{call_slug}_{track_slug}.wav"
                        with wave.open(wav_path, "wb") as wav_file:
                            wav_file.setnchannels(max(1, wav_channels))
                            wav_file.setsampwidth(2)
                            wav_file.setframerate(max(1, wav_sample_rate))
                            wav_file.writeframes(bytes(wav_bytes))
                        wav_written = True
                        logger.info(
                            "audio_ingress debug_wav_written track_sid=%s path=%s seconds=%.3f sample_rate=%s channels=%s bytes=%s",
                            track_sid,
                            wav_path,
                            wav_capture_seconds,
                            wav_sample_rate,
                            wav_channels,
                            len(wav_bytes),
                        )
                        await _publish_event(
                            ctx,
                            {
                                "type": "livekit.audio_ingress.debug_wav_written",
                                "track_sid": track_sid,
                                "path": wav_path,
                                "seconds": round(wav_capture_seconds, 3),
                                "sample_rate": wav_sample_rate,
                                "channels": wav_channels,
                                "bytes": len(wav_bytes),
                            },
                        )

                now_ms = int(asyncio.get_event_loop().time() * 1000)
                if now_ms - sample_window_start_ms >= 1_000:
                    rms_window = math.sqrt(rms_sum / sample_accum) if sample_accum > 0 else 0.0
                    logger.info(
                        "audio_ingress sample track_sid=%s frames_total=%s bytes_total=%s rms=%.2f peak=%s sample_rate=%s channels=%s",
                        track_sid,
                        frames_total,
                        bytes_total,
                        rms_window,
                        peak_max,
                        frame_sample_rate,
                        frame_channels,
                    )
                    await _publish_event(
                        ctx,
                        {
                            "type": "livekit.audio_ingress.sample",
                            "track_sid": track_sid,
                            "participant_identity": participant_identity,
                            "publication_source": publication_source,
                            "publication_muted": publication_muted,
                            "frames_total": frames_total,
                            "bytes_total": bytes_total,
                            "rms": round(rms_window, 2),
                            "peak": peak_max,
                            "sample_rate": frame_sample_rate,
                            "channels": frame_channels,
                        },
                    )
                    sample_window_start_ms = now_ms
                    sample_accum = 0
                    rms_sum = 0.0
                    peak_max = 0
        except asyncio.CancelledError:
            raise
        except Exception as error:
            await _publish_event(
                ctx,
                {
                    "type": "livekit.audio_ingress.monitor_error",
                    "track_sid": track_sid,
                    "participant_identity": participant_identity,
                    "error": str(error)[:220],
                },
            )
        finally:
            if stream is not None:
                try:
                    await stream.aclose()
                except Exception:
                    pass
            logger.info(
                "audio_ingress monitor_stopped track_sid=%s participant=%s frames_total=%s bytes_total=%s",
                track_sid,
                participant_identity,
                frames_total,
                bytes_total,
            )
            await _publish_event(
                ctx,
                {
                    "type": "livekit.audio_ingress.monitor_stopped",
                    "track_sid": track_sid,
                    "participant_identity": participant_identity,
                },
            )

    async def _handle_incoming_control(*args: Any, **kwargs: Any) -> None:
        text, topic, sender = _extract_control_message(*args, **kwargs)
        if not text:
            return
        if topic and topic != CONTROL_TOPIC:
            return
        try:
            payload = json.loads(text)
        except json.JSONDecodeError:
            await _publish_event(
                ctx,
                {
                    "type": "error",
                    "error": {
                        "message": "control message is not valid json",
                    },
                },
            )
            return
        if not isinstance(payload, dict):
            await _publish_event(
                ctx,
                {
                    "type": "error",
                    "error": {
                        "message": "control message must be a json object",
                    },
                },
            )
            return
        await control_adapter.handle_message(payload, sender)

    def _spawn_control_handler(*args: Any, **kwargs: Any) -> None:
        asyncio.create_task(_handle_incoming_control(*args, **kwargs))

    def _mark_stop(*_args: Any, **_kwargs: Any) -> None:
        stop_event.set()

    def _on_track_subscribed(*args: Any, **kwargs: Any) -> None:
        values = list(args) + list(kwargs.values())
        participant_identity = None
        track_source = None
        track_kind = None
        track_sid = None
        track_obj = None
        publication_obj = None
        publication_muted = None
        publication_source = None
        for value in values:
            if participant_identity is None:
                participant_identity = _extract_identity(value)
            if track_source is None:
                track_source = _extract_track_source(value)
            if track_kind is None:
                track_kind = _extract_track_kind(value)
            if track_sid is None:
                track_sid = _extract_track_sid(value)
            if track_obj is None:
                track_obj = _extract_track(value)
            if publication_obj is None:
                publication_obj = _extract_publication(value)
        if publication_obj is not None:
            publication_source = _extract_track_source(publication_obj)
            publication_muted = _extract_publication_muted(publication_obj)
        source_repr = repr(getattr(publication_obj, "source", None)) if publication_obj is not None else None
        _source_raw, source_label, source_is_microphone = _classify_track_source(publication_source or track_source)
        logger.info(
            (
                "track_subscribed: identity=%s source=%s kind=%s track_sid=%s "
                "publication_source=%s publication_source_label=%s publication_muted=%s "
                "source_is_microphone=%s"
            ),
            participant_identity,
            track_source,
            track_kind,
            track_sid,
            publication_source,
            source_label,
            publication_muted,
            source_is_microphone,
        )
        asyncio.create_task(
            _publish_event(
                ctx,
                {
                    "type": "livekit.track.subscribed",
                    "participant_identity": participant_identity,
                    "track_source": track_source,
                    "track_kind": track_kind,
                    "track_sid": track_sid,
                    "publication_source": publication_source,
                    "publication_source_label": source_label,
                    "publication_source_repr": source_repr,
                    "publication_muted": publication_muted,
                    "source_is_microphone": source_is_microphone,
                },
            )
        )
        if track_obj is None or not _is_audio_kind(_extract_track_kind(track_obj) or track_kind):
            return
        normalized_track_sid = _safe_slug(track_sid, "unknown_track")
        if normalized_track_sid in audio_monitor_tasks:
            return
        audio_monitor_tasks[normalized_track_sid] = asyncio.create_task(
            _monitor_audio_track(
                track=track_obj,
                track_sid=normalized_track_sid,
                participant_identity=participant_identity,
                publication_source=publication_source or track_source,
                publication_muted=publication_muted,
            )
        )

    def _on_participant_connected(*args: Any, **kwargs: Any) -> None:
        participant_identity = None
        for value in list(args) + list(kwargs.values()):
            participant_identity = _extract_identity(value)
            if participant_identity:
                break
        asyncio.create_task(
            _publish_event(
                ctx,
                {
                    "type": "livekit.participant.connected",
                    "participant_identity": participant_identity,
                },
            )
        )

    def _on_participant_disconnected(*args: Any, **kwargs: Any) -> None:
        participant_identity = None
        for value in list(args) + list(kwargs.values()):
            participant_identity = _extract_identity(value)
            if participant_identity:
                break
        asyncio.create_task(
            _publish_event(
                ctx,
                {
                    "type": "livekit.participant.disconnected",
                    "participant_identity": participant_identity,
                },
            )
        )

    _register_room_handler(ctx.room, "data_received", _spawn_control_handler)
    _register_room_handler(ctx.room, "data_packet_received", _spawn_control_handler)
    _register_room_handler(ctx.room, "track_subscribed", _on_track_subscribed)
    _register_room_handler(ctx.room, "participant_connected", _on_participant_connected)
    _register_room_handler(ctx.room, "participant_disconnected", _on_participant_disconnected)
    _register_room_handler(ctx.room, "disconnected", _mark_stop)

    logger.info(
        "session.start room=%s participant_count=%s",
        getattr(ctx.room, "name", None),
        len(getattr(ctx.room, "remote_participants", {})) if getattr(ctx.room, "remote_participants", None) else 0,
    )
    await session.start(
        room=ctx.room,
        agent=KallioSalesAgent(instructions=instructions),
    )
    logger.info("session started; STT pipeline active for user audio")

    while not stop_event.is_set():
        connection_state = str(getattr(ctx.room, "connection_state", "") or "").lower()
        if connection_state in {"disconnected", "closed"}:
            break
        await asyncio.sleep(0.25)
    for task in list(audio_monitor_tasks.values()):
        task.cancel()
    if audio_monitor_tasks:
        await asyncio.gather(*audio_monitor_tasks.values(), return_exceptions=True)
    await control_adapter.shutdown()
    await _close_session(session)


if __name__ == "__main__":
    # Surface transcript pipeline logs for debugging (e.g. user_input_transcribed, track_subscribed)
    _log_level = _env("KALLIO_LIVEKIT_LOG_LEVEL", "INFO").upper()
    if _log_level in ("DEBUG", "INFO", "WARNING", "ERROR"):
        logging.basicConfig(level=getattr(logging, _log_level), format="%(levelname)s %(name)s %(message)s")
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            agent_name=_env("LIVEKIT_AGENT_NAME", "kallio_livekit_agent"),
            port=_env_int("LIVEKIT_WORKER_PORT", 8091),
        )
    )
