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
- `response.created`
- `response.output_audio.done`
- `response.done`
- `response.cancelled`
- `response.failed`
- `error`

Notes:
- Adapter stamps `_provider: "livekit_agent_adapter"` on all worker-emitted events.
- Response events include a stable `response.id` when available.

## Failure Behavior
- If browser connects to LiveKit and no agent signal arrives before timeout (`LIVEKIT_AGENT_READY_TIMEOUT_MS`, default `8000`), browser emits `livekit.agent_unavailable` and stops the call.
- If worker receives `response.cancel` without an active response, worker emits:
  ```json
  { "type": "error", "error": { "message": "no active response found" } }
  ```

## Dispatch Contract
- Server dispatches the agent job to the created room before returning `/api/voice/session`.
- If dispatch fails, `/api/voice/session` fails with `5xx` and does not return a runnable LiveKit session.
