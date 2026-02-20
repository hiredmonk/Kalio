#!/usr/bin/env python3
"""LiveKit Agent worker for Kallio demo.

This worker is designed for the `livekit_sarvam_bulbul_v3` runtime selected from
the `/demo` dropdown. It keeps conversation reasoning in OpenAI and speech
output in Sarvam (`bulbul:v3`), while preserving interruption behavior.
"""

from __future__ import annotations

import asyncio
import inspect
import json
import os
from dataclasses import dataclass
from typing import Any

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


async def _publish_event(ctx: JobContext, event: dict[str, Any]) -> None:
    """Best-effort event publishing for browser debug timeline."""
    try:
        event.setdefault("_provider", "livekit_agent_adapter")
        payload = json.dumps(event).encode("utf-8")
        await ctx.room.local_participant.publish_data(payload, topic=EVENTS_TOPIC)
    except Exception:
        return


def _extract_track_source(value: Any) -> str | None:
    if value is None:
        return None
    source = getattr(value, "source", None)
    if source is None:
        return None
    return str(source)


def _extract_track_kind(value: Any) -> str | None:
    if value is None:
        return None
    kind = getattr(value, "kind", None)
    if kind is None:
        return None
    return str(kind)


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
        self._lock = asyncio.Lock()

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

    def bind_session_events(self) -> None:
        def _spawn(coro: Any) -> None:
            if inspect.isawaitable(coro):
                asyncio.create_task(coro)

        def _on_user_input_transcribed(event: Any) -> None:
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

        self._session.on("user_input_transcribed", _on_user_input_transcribed)
        self._session.on("agent_state_changed", _on_agent_state_changed)
        self._session.on("user_state_changed", _on_user_state_changed)
        self._session.on("speech_created", _on_speech_created)
        self._session.on("error", _on_error)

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
            return
        transcript_event_type = "livekit.stt.transcript.final" if is_final else "livekit.stt.transcript.partial"
        await self._note_worker_transcript_event(
            event_type=transcript_event_type,
            is_final=is_final,
            transcript_chars=len(transcript),
        )

        await _publish_event(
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

        await _publish_event(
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
    sarvam_model = _env("SARVAM_TTS_MODEL", "bulbul:v3")
    sarvam_speaker = _env("SARVAM_SPEAKER", "shubh")
    sarvam_language = _env("SARVAM_TARGET_LANGUAGE_CODE", "en-IN")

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
    stt_provider_requested = _env("LIVEKIT_STT_PROVIDER", "deepgram").strip().lower() or "deepgram"
    stt_provider_effective = "none"
    stt_provider_issue: str | None = None
    openai_stt_model = _env("OPENAI_STT_MODEL", "gpt-4o-mini-transcribe")
    openai_stt_lang = _env("OPENAI_STT_LANGUAGE", "en")
    deepgram_stt_model = _env("DEEPGRAM_STT_MODEL", "nova-3")
    deepgram_stt_lang = _env("DEEPGRAM_STT_LANGUAGE", "multi")
    deepgram_api_key_present = bool(_env("DEEPGRAM_API_KEY", ""))
    openai_llm_model = _env("OPENAI_LLM_MODEL", "gpt-4o-mini")
    stt_listening_timeout_ms = _env_int("LIVEKIT_STT_LISTENING_TIMEOUT_MS", 12_000)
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

    session = AgentSession(
        turn_detection=turn_detection_mode,
        stt=stt_backend,
        llm=openai.LLM(model=openai_llm_model),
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
                "openai_stt_model": openai_stt_model,
                "openai_stt_language": openai_stt_lang,
                "deepgram_stt_model": deepgram_stt_model,
                "deepgram_stt_language": deepgram_stt_lang,
                "stt_backend_raw": _backend_name(raw_stt_backend),
                "stt_backend_effective": _backend_name(stt_backend),
                "stt_raw_streaming_supported": raw_stt_streaming_supported,
                "stt_streaming_supported": _stt_supports_streaming(stt_backend),
                "stt_stream_adapter_enabled": raw_stt_backend is not None and not raw_stt_streaming_supported,
                "turn_detection": turn_detection_mode,
                "vad_enabled": vad_backend is not None,
                "stt_no_transcript_timeout_ms": stt_listening_timeout_ms,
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
            "stt_streaming_supported": _stt_supports_streaming(stt_backend),
            "stt_stream_adapter_enabled": raw_stt_backend is not None and not raw_stt_streaming_supported,
            "stt_backend_raw": _backend_name(raw_stt_backend),
            "stt_backend_effective": _backend_name(stt_backend),
            "openai_stt_model": openai_stt_model,
            "openai_stt_language": openai_stt_lang,
            "deepgram_stt_model": deepgram_stt_model,
            "deepgram_stt_language": deepgram_stt_lang,
            "vad_enabled": vad_backend is not None,
            "stt_no_transcript_timeout_ms": stt_listening_timeout_ms,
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
        for value in values:
            if participant_identity is None:
                participant_identity = _extract_identity(value)
            if track_source is None:
                track_source = _extract_track_source(value)
            if track_kind is None:
                track_kind = _extract_track_kind(value)
        asyncio.create_task(
            _publish_event(
                ctx,
                {
                    "type": "livekit.track.subscribed",
                    "participant_identity": participant_identity,
                    "track_source": track_source,
                    "track_kind": track_kind,
                },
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

    await session.start(
        room=ctx.room,
        agent=KallioSalesAgent(instructions=instructions),
    )

    while not stop_event.is_set():
        connection_state = str(getattr(ctx.room, "connection_state", "") or "").lower()
        if connection_state in {"disconnected", "closed"}:
            break
        await asyncio.sleep(0.25)
    await control_adapter.shutdown()
    await _close_session(session)


if __name__ == "__main__":
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            agent_name=_env("LIVEKIT_AGENT_NAME", "kallio_livekit_agent"),
            port=_env_int("LIVEKIT_WORKER_PORT", 8091),
        )
    )
