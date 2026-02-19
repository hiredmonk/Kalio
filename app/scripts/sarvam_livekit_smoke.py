#!/usr/bin/env python3
"""Smoke checks for Sarvam (HTTP + WebSocket) and LiveKit Sarvam plugin."""

from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any


SARVAM_HTTP_URL = "https://api.sarvam.ai/text-to-speech"
SARVAM_WS_URL = "wss://api.sarvam.ai/text-to-speech/ws"
MODEL_SPEAKER_COMPATIBILITY = {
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
DEFAULT_SPEAKER_BY_MODEL = {
    "bulbul:v2": "anushka",
    "bulbul:v3": "shubh",
}


class CheckError(Exception):
    """Base failure for check execution."""


class DependencyError(CheckError):
    """Raised when an optional dependency is missing."""


@dataclass
class CheckResult:
    name: str
    status: str
    latency_ms: int
    details: str
    error: str | None = None


@dataclass
class SmokeConfig:
    api_key: str
    model: str
    speaker: str
    speaker_note: str | None
    target_language_code: str
    text: str
    timeout_seconds: int


def load_env_file(env_file: Path) -> None:
    if not env_file.exists():
        return

    for raw_line in env_file.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def build_config(timeout_seconds: int) -> SmokeConfig:
    api_key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not api_key:
        raise CheckError(
            "Missing SARVAM_API_KEY. Add it in app/.env.local or export it in your shell."
        )

    model = os.environ.get("SARVAM_TTS_MODEL", "bulbul:v3").strip() or "bulbul:v3"
    requested_speaker = os.environ.get("SARVAM_SPEAKER", "").strip()
    resolved_speaker, speaker_note = resolve_speaker(model, requested_speaker)

    return SmokeConfig(
        api_key=api_key,
        model=model,
        speaker=resolved_speaker,
        speaker_note=speaker_note,
        target_language_code=(
            os.environ.get("SARVAM_TARGET_LANGUAGE_CODE", "en-IN").strip() or "en-IN"
        ),
        text=os.environ.get("SARVAM_TEST_TEXT", "Hello from Kallio smoke test.").strip()
        or "Hello from Kallio smoke test.",
        timeout_seconds=timeout_seconds,
    )


def normalize_model(model: str) -> str:
    if model == "bulbul:v3-beta":
        return "bulbul:v3"
    return model


def resolve_speaker(model: str, requested_speaker: str) -> tuple[str, str | None]:
    normalized_model = normalize_model(model)
    compatible = MODEL_SPEAKER_COMPATIBILITY.get(normalized_model)
    default = DEFAULT_SPEAKER_BY_MODEL.get(normalized_model, "shubh")

    if not requested_speaker:
        return default, f"No SARVAM_SPEAKER set; using '{default}' for {model}."

    if compatible is None:
        return requested_speaker, None

    if requested_speaker.lower() in compatible:
        return requested_speaker, None

    return (
        default,
        (
            f"Speaker '{requested_speaker}' is incompatible with {model}; "
            f"using '{default}' for this run."
        ),
    )


def run_timed(check_name: str, fn: Any) -> CheckResult:
    started = time.perf_counter()
    try:
        details = fn()
        latency_ms = int((time.perf_counter() - started) * 1000)
        return CheckResult(
            name=check_name,
            status="pass",
            latency_ms=latency_ms,
            details=str(details),
        )
    except Exception as exc:  # pragma: no cover - keep failures explicit at runtime.
        latency_ms = int((time.perf_counter() - started) * 1000)
        return CheckResult(
            name=check_name,
            status="fail",
            latency_ms=latency_ms,
            details="check failed",
            error=str(exc),
        )


def check_sarvam_http(cfg: SmokeConfig) -> str:
    payload = {
        "text": cfg.text,
        "model": cfg.model,
        "speaker": cfg.speaker,
        "target_language_code": cfg.target_language_code,
        "pace": 1.0,
        "enable_preprocessing": False,
    }
    if normalize_model(cfg.model) == "bulbul:v2":
        payload["pitch"] = 0.0
        payload["loudness"] = 1.0

    request = urllib.request.Request(
        SARVAM_HTTP_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "api-subscription-key": cfg.api_key,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=cfg.timeout_seconds) as response:
            body = response.read().decode("utf-8")
            status = response.status
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise CheckError(f"HTTP {exc.code}: {body[:240]}") from exc
    except urllib.error.URLError as exc:
        raise CheckError(f"HTTP request failed: {exc.reason}") from exc

    if status < 200 or status >= 300:
        raise CheckError(f"Unexpected HTTP status: {status}")

    try:
        parsed = json.loads(body)
    except json.JSONDecodeError as exc:
        raise CheckError(f"Invalid JSON response: {body[:240]}") from exc

    audios = parsed.get("audios")
    if isinstance(audios, list) and any(isinstance(item, str) and item for item in audios):
        first_b64 = next((item for item in audios if isinstance(item, str) and item), "")
        try:
            first_audio = base64.b64decode(first_b64)
        except Exception as exc:
            raise CheckError("Audio payload was not valid base64.") from exc
        header = first_audio[:4]
        if header == b"RIFF":
            codec = "wav"
        elif header.startswith(b"ID3") or (len(first_audio) > 1 and first_audio[0] == 0xFF):
            codec = "mp3"
        else:
            codec = "unknown"
        return (
            f"received {len(audios)} audio payload(s) for model={cfg.model}, "
            f"speaker={cfg.speaker}, first_codec={codec}"
        )

    raise CheckError(f"No audio payload in response: {body[:240]}")


async def _check_sarvam_ws_stream_async(cfg: SmokeConfig) -> str:
    try:
        import websockets
    except ImportError as exc:
        raise DependencyError(
            "Missing dependency: websockets. Install with: python3 -m pip install websockets"
        ) from exc

    model_q = urllib.parse.quote(cfg.model, safe="")
    uri = f"{SARVAM_WS_URL}?model={model_q}&send_completion_event=true"
    headers = {"api-subscription-key": cfg.api_key}
    connect_kwargs = {"open_timeout": cfg.timeout_seconds, "close_timeout": cfg.timeout_seconds}

    try:
        connector = websockets.connect(
            uri,
            additional_headers=headers,
            **connect_kwargs,
        )
    except TypeError:
        connector = websockets.connect(
            uri,
            extra_headers=headers,
            **connect_kwargs,
        )

    saw_chunk = False
    chunk_count = 0
    started = time.monotonic()

    try:
        async with connector as ws:
            config_data: dict[str, Any] = {
                "target_language_code": cfg.target_language_code,
                "speaker": cfg.speaker,
                "pace": 1.0,
                "enable_preprocessing": False,
                "model": cfg.model,
            }
            if normalize_model(cfg.model) == "bulbul:v2":
                config_data["pitch"] = 0.0
                config_data["loudness"] = 1.0

            await ws.send(json.dumps({"type": "config", "data": config_data}))
            await ws.send(json.dumps({"type": "text", "data": {"text": cfg.text}}))
            await ws.send(json.dumps({"type": "flush"}))

            while time.monotonic() - started < cfg.timeout_seconds:
                remaining = cfg.timeout_seconds - (time.monotonic() - started)
                if remaining <= 0:
                    break

                message = await asyncio.wait_for(ws.recv(), timeout=remaining)
                if isinstance(message, bytes):
                    if message:
                        saw_chunk = True
                        chunk_count += 1
                        continue
                    continue

                try:
                    parsed = json.loads(message)
                except json.JSONDecodeError:
                    continue

                msg_type = parsed.get("type")
                if msg_type == "audio":
                    audio_b64 = ((parsed.get("data") or {}).get("audio") or "")
                    if isinstance(audio_b64, str) and audio_b64:
                        try:
                            audio_bytes = base64.b64decode(audio_b64)
                        except Exception as exc:
                            raise CheckError(
                                "Sarvam WS returned invalid base64 audio payload."
                            ) from exc
                        if audio_bytes:
                            saw_chunk = True
                            chunk_count += 1
                elif msg_type == "error":
                    raise CheckError(f"Sarvam WS error: {parsed}")
                elif msg_type == "event":
                    event_type = ((parsed.get("data") or {}).get("event_type") or "")
                    if event_type != "final":
                        continue
                    if saw_chunk:
                        break
                    raise CheckError("Received WS final event before any audio chunk.")
    except asyncio.TimeoutError as exc:
        raise CheckError("Timed out waiting for WebSocket message.") from exc

    if not saw_chunk:
        raise CheckError("No streaming chunk received before timeout.")

    return f"received {chunk_count} streamed chunk event(s) for model={cfg.model}"


def check_sarvam_ws_stream(cfg: SmokeConfig) -> str:
    return asyncio.run(_check_sarvam_ws_stream_async(cfg))


async def _check_livekit_plugin_async(cfg: SmokeConfig) -> str:
    try:
        import aiohttp
        from livekit.agents import Agent, AgentSession
        from livekit.plugins import sarvam as livekit_sarvam
    except ImportError as exc:
        raise DependencyError(
            'Missing dependency: livekit-agents[sarvam]. Install with: '
            'python3 -m pip install "livekit-agents[sarvam]"'
        ) from exc

    try:
        _agent = Agent(instructions="You are a smoke-test voice assistant.")
    except TypeError:
        _agent = Agent()

    saw_frame = False
    sample_rate: int | None = None
    samples_per_channel: int | None = None
    event_count = 0
    capabilities_streaming: bool | None = None
    event_type_name = ""

    async with aiohttp.ClientSession() as http_session:
        tts = livekit_sarvam.TTS(
            api_key=cfg.api_key,
            model=cfg.model,
            speaker=cfg.speaker,
            target_language_code=cfg.target_language_code,
            http_session=http_session,
        )
        capabilities = getattr(tts, "capabilities", None)
        capabilities_streaming = getattr(capabilities, "streaming", None)

        try:
            _session = AgentSession(tts=tts)
        except TypeError as exc:
            raise CheckError(
                "AgentSession(tts=...) could not be instantiated. "
                "Your livekit-agents version may be incompatible."
            ) from exc

        stream = tts.stream()
        stream.push_text(cfg.text)
        stream.flush()
        stream.end_input()

        try:
            async with stream:
                async for event in stream:
                    event_count += 1
                    event_type_name = type(event).__name__
                    frame = getattr(event, "frame", None)
                    if frame is None:
                        continue
                    saw_frame = True
                    sample_rate = getattr(frame, "sample_rate", None)
                    samples_per_channel = getattr(frame, "samples_per_channel", None)
                    break
        finally:
            close_fn = getattr(stream, "aclose", None)
            if callable(close_fn):
                await close_fn()
            await tts.aclose()

    if not saw_frame:
        raise CheckError(
            "LiveKit Sarvam stream produced no audio frame. "
            f"events_seen={event_count}, last_event_type={event_type_name or 'none'}"
        )

    return (
        "plugin initialized and streamed audio frame "
        f"(sample_rate={sample_rate}, samples_per_channel={samples_per_channel}, "
        f"events_seen={event_count}, capabilities.streaming={capabilities_streaming})"
    )


def check_livekit_plugin(cfg: SmokeConfig) -> str:
    return asyncio.run(_check_livekit_plugin_async(cfg))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Smoke test Sarvam backend + streaming + LiveKit Sarvam plugin support."
    )
    parser.add_argument(
        "--check",
        choices=["all", "sarvam-http", "sarvam-ws", "livekit-plugin"],
        default="all",
        help="Which check to run.",
    )
    parser.add_argument(
        "--timeout-seconds",
        type=int,
        default=20,
        help="Network timeout for each check (default: 20).",
    )
    parser.add_argument(
        "--output",
        choices=["text", "json"],
        default="text",
        help="Output format.",
    )
    parser.add_argument(
        "--env-file",
        default=str(Path(__file__).resolve().parents[1] / ".env.local"),
        help="Path to env file (default: app/.env.local).",
    )
    return parser.parse_args()


def choose_checks(selected: str) -> list[tuple[str, Any]]:
    checks = [
        ("sarvam-http", check_sarvam_http),
        ("sarvam-ws", check_sarvam_ws_stream),
        ("livekit-plugin", check_livekit_plugin),
    ]
    if selected == "all":
        return checks
    return [item for item in checks if item[0] == selected]


def print_text_summary(cfg: SmokeConfig, results: list[CheckResult]) -> None:
    overall = "PASS" if all(r.status == "pass" for r in results) else "FAIL"
    print(f"Model: {cfg.model}")
    print(f"Speaker: {cfg.speaker}")
    if cfg.speaker_note:
        print(f"Speaker note: {cfg.speaker_note}")
    print(f"Overall: {overall}")
    print("")
    for result in results:
        print(
            f"[{result.status.upper()}] {result.name} "
            f"({result.latency_ms}ms): {result.details}"
        )
        if result.error:
            print(f"  error: {result.error}")


def print_json_summary(cfg: SmokeConfig, results: list[CheckResult]) -> None:
    overall = "pass" if all(r.status == "pass" for r in results) else "fail"
    payload = {
        "overall_status": overall,
        "model": cfg.model,
        "speaker": cfg.speaker,
        "speaker_note": cfg.speaker_note,
        "checks": [asdict(result) for result in results],
    }
    print(json.dumps(payload, indent=2))


def main() -> int:
    args = parse_args()
    load_env_file(Path(args.env_file))

    try:
        cfg = build_config(args.timeout_seconds)
    except CheckError as exc:
        if args.output == "json":
            print(
                json.dumps(
                    {
                        "overall_status": "fail",
                        "model": None,
                        "checks": [],
                        "error": str(exc),
                    },
                    indent=2,
                )
            )
        else:
            print(f"Configuration error: {exc}")
        return 2

    results: list[CheckResult] = []
    for check_name, check_fn in choose_checks(args.check):
        results.append(run_timed(check_name, lambda fn=check_fn: fn(cfg)))

    if args.output == "json":
        print_json_summary(cfg, results)
    else:
        print_text_summary(cfg, results)

    return 0 if all(r.status == "pass" for r in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
