# VoiceAgent LiveKit Runtime Contract

## Purpose
Define the browser and worker control/data contract for the `livekit_sarvam_bulbul_v3` demo runtime so the UI state machine stays deterministic.

## Topics
- Browser -> worker control topic: `agent-control`
- Worker -> browser event topic: `agent-events`

## Browser -> Worker Messages
### `session.update`
```json
{
  "type": "session.update",
  "session": {
    "type": "realtime",
    "audio": {
      "input": {
        "turn_detection": { "type": "server_vad", "create_response": false },
        "transcription": { "model": "gpt-4o-mini-transcribe" }
      }
    }
  }
}
```

Notes:
- `session.update` is treated as capability/config handshake in LiveKit mode.
- Worker remains source-of-truth for turn progression (`worker_turn_control = "worker"`).

### `response.create`
```json
{
  "type": "response.create",
  "response": {}
}
```

### `response.cancel`
```json
{
  "type": "response.cancel"
}
```

## Worker -> Browser Events
Required event families (OpenAI-compatible shape):
- `session.updated`
- `conversation.item.input_audio_transcription.completed`
- `response.created`
- `response.output_audio.done`
- `response.done`
- `response.cancelled`
- `response.failed`
- `error`
- `agent.state_changed`
- `user.state_changed`
- Worker diagnostics (LiveKit-specific, optional but expected in this repo):
  - `livekit.room.connected`
  - `livekit.participant.connected`
  - `livekit.participant.disconnected`
  - `livekit.track.subscribed`
  - `livekit.stt.pipeline.ready`
  - `livekit.stt.trace.stage` (optional, when `LIVEKIT_STT_TRACE_ENABLED=true`)
  - `livekit.stt.transcript.partial`
  - `livekit.stt.transcript.final`

Notes:
- Adapter stamps `_provider: "livekit_agent_adapter"` on all worker-emitted events.
- Response events include a stable `response.id` when available.
- `session.updated.session.worker_turn_control` is always `"worker"` for this runtime.
- Browser local STT is optional fallback only (`browser_local_stt_enabled` in session payload).
- Browser includes a worker-transcript watchdog (`12000ms`) in LiveKit worker-turn mode. If no worker transcript finalization events are received while awaiting user speech, browser enables local STT fallback and tags debug events with `livekit.local_stt_fallback_enabled`.

## Failure Behavior
- If browser connects to LiveKit and no agent signal arrives before timeout (`LIVEKIT_AGENT_READY_TIMEOUT_MS`, default `25000`), browser emits `livekit.agent_unavailable` and stops the call.
- If worker detects invalid Sarvam voice config (for example `SARVAM_TTS_MODEL=bulbul:v3` with `SARVAM_SPEAKER=anushka`), worker emits:
  ```json
  {
    "type": "error",
    "error": {
      "reason_code": "config_invalid_sarvam_voice"
    }
  }
  ```
  and browser stops the call with typed failure reason.
- If worker receives `response.cancel` without an active response, worker emits:
  ```json
  { "type": "error", "error": { "message": "no active response found" } }
  ```

## Dispatch Contract
- Server dispatches the agent job to the created room before returning `/api/voice/session`.
- If dispatch fails, `/api/voice/session` fails with `5xx` and does not return a runnable LiveKit session.
