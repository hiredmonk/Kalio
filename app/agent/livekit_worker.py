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
import uuid
from dataclasses import dataclass
from typing import Any

from livekit.agents import Agent, AgentSession, JobContext, WorkerOptions, cli
from livekit.plugins import openai, sarvam, silero


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip() or default


def _env_int(name: str, default: int) -> int:
    raw = _env(name, str(default))
    try:
        value = int(raw)
    except ValueError:
        return default
    return value if value > 0 else default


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


async def _publish_event(ctx: JobContext, event: dict[str, Any]) -> None:
    """Best-effort event publishing for browser debug timeline."""
    try:
        event.setdefault("_provider", "livekit_agent_adapter")
        payload = json.dumps(event).encode("utf-8")
        await ctx.room.local_participant.publish_data(payload, topic=EVENTS_TOPIC)
    except Exception:
        return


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


async def _invoke_session_reply(session: AgentSession) -> str:
    for method_name in ("generate_reply", "respond", "request_response"):
        method = getattr(session, method_name, None)
        if not callable(method):
            continue
        result = method()
        if inspect.isawaitable(result):
            await result
        return method_name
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
    def __init__(self, ctx: JobContext, session: AgentSession, metadata: SessionMetadata) -> None:
        self._ctx = ctx
        self._session = session
        self._metadata = metadata
        self._active_response_id: str | None = None
        self._active_task: asyncio.Task[None] | None = None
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

    async def shutdown(self) -> None:
        task = self._active_task
        if task and not task.done():
            task.cancel()
            try:
                await task
            except Exception:
                pass
        self._active_task = None
        self._active_response_id = None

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
                },
            },
        )

    async def _handle_response_create(self, sender: str | None) -> None:
        async with self._lock:
            if self._active_task and not self._active_task.done():
                await self._publish_error("response already in progress")
                return
            response_id = f"resp_{uuid.uuid4().hex[:12]}"
            self._active_response_id = response_id
            await _publish_event(
                self._ctx,
                {
                    "type": "response.created",
                    "response": {
                        "id": response_id,
                    },
                    "sender": sender,
                },
            )
            self._active_task = asyncio.create_task(self._run_response(response_id))

    async def _handle_response_cancel(self) -> None:
        async with self._lock:
            if not self._active_task or self._active_task.done() or not self._active_response_id:
                await self._publish_error("no active response found")
                return
            self._active_task.cancel()

    async def _run_response(self, response_id: str) -> None:
        method_name = None
        try:
            method_name = await _invoke_session_reply(self._session)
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
                    "adapter": {
                        "method": method_name,
                    },
                },
            )
        except asyncio.CancelledError:
            await _publish_event(
                self._ctx,
                {
                    "type": "response.cancelled",
                    "response": {
                        "id": response_id,
                    },
                },
            )
            raise
        except Exception as error:
            await _publish_event(
                self._ctx,
                {
                    "type": "response.failed",
                    "response": {
                        "id": response_id,
                    },
                    "error": {
                        "message": str(error),
                        "adapter_method": method_name,
                    },
                },
            )
        finally:
            async with self._lock:
                self._active_task = None
                self._active_response_id = None

    async def _publish_error(self, message: str) -> None:
        await _publish_event(
            self._ctx,
            {
                "type": "error",
                "error": {
                    "message": message[:220],
                },
            },
        )


async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect()

    metadata = parse_session_metadata(getattr(ctx.room, "metadata", None))
    instructions = metadata.instructions

    tts = sarvam.TTS(
        model=_env("SARVAM_TTS_MODEL", "bulbul:v3"),
        speaker=_env("SARVAM_SPEAKER", "shubh"),
        target_language_code=_env("SARVAM_TARGET_LANGUAGE_CODE", "en-IN"),
    )

    session = AgentSession(
        llm=openai.LLM(model=_env("OPENAI_REALTIME_MODEL", "gpt-realtime-mini")),
        tts=tts,
        vad=silero.VAD.load(),
        allow_interruptions=True,
    )
    control_adapter = LivekitControlAdapter(ctx=ctx, session=session, metadata=metadata)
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
            },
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

    _register_room_handler(ctx.room, "data_received", _spawn_control_handler)
    _register_room_handler(ctx.room, "data_packet_received", _spawn_control_handler)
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
