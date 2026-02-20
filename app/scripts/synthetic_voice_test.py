#!/usr/bin/env python3
"""
Synthetic voice test — joins a LiveKit room as a browser participant,
publishes 5s of 440 Hz tone as microphone audio, then listens for
data-channel events from the Kallio agent worker.

Usage:
    python3 scripts/synthetic_voice_test.py <scenario_id>

Reads LIVEKIT_API_KEY / LIVEKIT_API_SECRET / LIVEKIT_URL from .env.local.
Calls the local Kallio API at http://localhost:3002 to get a session token.
"""
from __future__ import annotations

import asyncio
import json
import math
import os
import sys
import time
import struct
import urllib.request
import urllib.parse

# ── Try loading .env.local ────────────────────────────────────────────────────
_env_path = os.path.join(os.path.dirname(__file__), "..", ".env.local")
if os.path.exists(_env_path):
    with open(_env_path) as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, _, v = line.partition("=")
            os.environ.setdefault(k.strip(), v.strip())

import livekit.rtc as rtc

SCENARIO_ID = sys.argv[1] if len(sys.argv) > 1 else "flat_inbound"
KALLIO_API = "http://localhost:3002"
SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"
LISTEN_AFTER_S = 25          # seconds to wait for agent events after audio ends
SAMPLES_PER_FRAME = 960      # 60ms @ 16kHz


def fetch_sarvam_tts_wav() -> bytes:
    """Call Sarvam TTS HTTP API and return raw WAV bytes."""
    api_key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("SARVAM_API_KEY not set — cannot fetch TTS audio")
    # Use a realistic Hindi sentence so Silero VAD detects it as speech
    text = (
        "Namaste, aap Kalio ke flat desk par connected hain. "
        "Main Sumit hoon. Aaj aapko kis type ka flat chahiye? "
        "Hum aapko best options batayenge."
    )
    payload = json.dumps({
        "text": text,
        "model": os.environ.get("SARVAM_TTS_MODEL", "bulbul:v3"),
        "speaker": os.environ.get("SARVAM_SPEAKER", "shubh"),
        "target_language_code": "hi-IN",
        "pace": 1.0,
        "enable_preprocessing": False,
    }).encode()
    req = urllib.request.Request(
        SARVAM_TTS_URL,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "API-Subscription-Key": api_key,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        body = json.loads(resp.read())
    import base64
    audio_b64 = body.get("audios", [None])[0]
    if not audio_b64:
        raise RuntimeError(f"No audio in TTS response: {list(body.keys())}")
    return base64.b64decode(audio_b64)


def parse_wav_pcm(wav_bytes: bytes) -> tuple[int, int, bytes]:
    """Parse WAV and return (sample_rate, num_channels, pcm_s16le_bytes)."""
    import io, wave
    with wave.open(io.BytesIO(wav_bytes)) as wf:
        sr = wf.getframerate()
        ch = wf.getnchannels()
        pcm = wf.readframes(wf.getnframes())
    return sr, ch, pcm


def resample_pcm_s16(pcm: bytes, src_rate: int, dst_rate: int, channels: int) -> bytes:
    """Simple linear interpolation resample for PCM s16le."""
    if src_rate == dst_rate:
        return pcm
    n_src = len(pcm) // (2 * channels)
    n_dst = int(n_src * dst_rate / src_rate)
    src_samples = struct.unpack(f"<{n_src * channels}h", pcm)
    out = []
    for i in range(n_dst):
        src_f = i * src_rate / dst_rate
        src_i = int(src_f)
        frac = src_f - src_i
        for c in range(channels):
            a = src_samples[min(src_i, n_src - 1) * channels + c]
            b = src_samples[min(src_i + 1, n_src - 1) * channels + c]
            out.append(int(a + frac * (b - a)))
    return struct.pack(f"<{len(out)}h", *out)


def mix_to_mono(pcm: bytes, channels: int) -> bytes:
    """Mix multi-channel PCM s16le to mono by averaging."""
    if channels == 1:
        return pcm
    n = len(pcm) // (2 * channels)
    samples = struct.unpack(f"<{n * channels}h", pcm)
    out = []
    for i in range(n):
        avg = sum(samples[i * channels + c] for c in range(channels)) // channels
        out.append(avg)
    return struct.pack(f"<{n}h", *out)


def request_session(scenario_id: str) -> dict:
    body = json.dumps({
        "model_id": "livekit_sarvam_bulbul_v3",
        "scenario_id": scenario_id,
    }).encode()
    req = urllib.request.Request(
        f"{KALLIO_API}/api/voice/session",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read())


async def run_test():
    print(f"[test] requesting LiveKit session for scenario={SCENARIO_ID}")
    session_data = request_session(SCENARIO_ID)
    payload = session_data["connection"]["payload"]
    url   = payload["url"]
    token = payload["token"]
    room_name = payload["room_name"]
    call_id   = session_data["call_id"]
    print(f"[test] call_id={call_id}  room={room_name}")
    print(f"[test] url={url}")

    events_received: list[dict] = []

    room = rtc.Room()

    @room.on("data_received")
    def on_data(data_packet: rtc.DataPacket):
        try:
            payload_bytes = data_packet.data
            msg = json.loads(payload_bytes.decode("utf-8", errors="replace"))
            events_received.append(msg)
            t = msg.get("type", "?")
            print(f"[event] {t}  {json.dumps({k: v for k, v in msg.items() if k != 'type'})}")
        except Exception as exc:
            print(f"[event] raw (parse error: {exc}): {data_packet.data[:80]}")

    @room.on("participant_connected")
    def on_participant(participant: rtc.RemoteParticipant):
        print(f"[room] participant joined: {participant.identity}")

    @room.on("track_published")
    def on_track_pub(pub: rtc.RemoteTrackPublication, participant: rtc.RemoteParticipant):
        print(f"[room] track published: {pub.sid} kind={pub.kind} source={pub.source}")

    print("[test] connecting to LiveKit room…")
    await room.connect(url, token)
    print(f"[test] connected. local sid={room.local_participant.sid}")

    # Fetch real Sarvam TTS speech audio first (to know sample rate before publishing)
    print("[test] fetching Sarvam TTS audio for Silero-compatible speech…")
    wav_bytes = fetch_sarvam_tts_wav()
    src_rate, src_ch, raw_pcm = parse_wav_pcm(wav_bytes)
    print(f"[test] TTS WAV: {src_rate}Hz, {src_ch}ch, {len(raw_pcm)} bytes")

    # Resample to 16kHz mono (what we publish)
    SAMPLE_RATE = 16000
    NUM_CHANNELS = 1
    pcm_mono = mix_to_mono(raw_pcm, src_ch)
    pcm_16k  = resample_pcm_s16(pcm_mono, src_rate, SAMPLE_RATE, 1)
    audio_duration_s = len(pcm_16k) / (SAMPLE_RATE * 2)
    print(f"[test] resampled: {SAMPLE_RATE}Hz mono, {len(pcm_16k)} bytes, {audio_duration_s:.1f}s")

    # Publish a microphone audio track at the correct sample rate
    source = rtc.AudioSource(SAMPLE_RATE, NUM_CHANNELS)
    track = rtc.LocalAudioTrack.create_audio_track("microphone", source)
    pub_opts = rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE)
    publication = await room.local_participant.publish_track(track, pub_opts)
    print(f"[test] published audio track sid={publication.sid}")

    # Push TTS frames
    total_frames = len(pcm_16k) // (SAMPLES_PER_FRAME * 2)
    print(f"[test] pushing {total_frames} frames of real speech audio…")
    for i in range(total_frames):
        chunk = pcm_16k[i * SAMPLES_PER_FRAME * 2 : (i + 1) * SAMPLES_PER_FRAME * 2]
        frame = rtc.AudioFrame(
            data=chunk,
            sample_rate=SAMPLE_RATE,
            num_channels=NUM_CHANNELS,
            samples_per_channel=SAMPLES_PER_FRAME,
        )
        await source.capture_frame(frame)
        if i % 50 == 0:
            t = i * SAMPLES_PER_FRAME / SAMPLE_RATE
            print(f"[test]   frame {i}/{total_frames} t={t:.1f}s")

    print(f"[test] audio done. listening for agent events for {LISTEN_AFTER_S}s…")
    await asyncio.sleep(LISTEN_AFTER_S)

    print(f"\n{'='*60}")
    print(f"[test] SUMMARY — {len(events_received)} events received")
    print(f"{'='*60}")

    # Categorise key events
    types_seen = [e.get("type") for e in events_received]
    checks = {
        "livekit.track.subscribed (source_is_microphone=true)": any(
            e.get("type") == "livekit.track.subscribed" and e.get("source_is_microphone")
            for e in events_received
        ),
        "stt.stream.created": "stt.stream.created" in types_seen,
        "stt.audio_push.sample (push_frames>0)": any(
            e.get("type") == "stt.audio_push.sample" and e.get("push_frames", 0) > 0
            for e in events_received
        ),
        "stt.stream.event.* (transcript)": any(
            str(e.get("type", "")).startswith("stt.stream.event.")
            for e in events_received
        ),
        "stt.stream.backend_async_error (SHOULD NOT appear)": "stt.stream.backend_async_error" in types_seen,
        "agent.turn.start or agent.greeting": any(
            str(e.get("type", "")).startswith("agent.")
            for e in events_received
        ),
    }

    for label, result in checks.items():
        icon = "✓" if result else "✗"
        # backend_async_error is bad if it appears
        if "SHOULD NOT" in label:
            icon = "✗ PROBLEM" if result else "✓ (no error)"
        print(f"  {icon}  {label}")

    print()
    all_types = sorted(set(types_seen))
    print(f"[test] all event types seen: {all_types}")

    await room.disconnect()
    print("[test] disconnected.")


if __name__ == "__main__":
    asyncio.run(run_test())
