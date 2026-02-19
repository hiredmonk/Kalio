# VoiceAgent LiveKit + Sarvam Bridge Guide (Bulbul v2/v3)

## Purpose
This guide captures implementation findings and a clean integration path for using Sarvam TTS (`bulbul:v2` and `bulbul:v3`) with LiveKit in this repository.

As of **February 19, 2026**, this repo has a working smoke-check script and validated run for:
- Sarvam backend TTS (REST)
- Sarvam TTS streaming (WebSocket)
- LiveKit Sarvam TTS plugin path (separate from direct Sarvam calls)

## Where This Lives in Repo
- Smoke script: `app/scripts/sarvam_livekit_smoke.py`
- Env keys: `app/.env.local`
- Basic run instructions: `app/README.md`

## Confirmed Findings (From Actual Runs)
1. **LiveKit + Sarvam plugin can use `bulbul:v3` directly** in this repo.
2. **Speaker/model compatibility is strict**:
   - `anushka` is valid for `bulbul:v2`.
   - `anushka` is not valid for `bulbul:v3`; use `shubh`, `ritu`, etc.
3. **Sarvam WS streaming protocol must send `config` first**, then `text`, then `flush`.
4. **Plugin checks outside a full LiveKit worker context need explicit `http_session`** to avoid session-context errors.
5. **Docs drift exists**:
   - LiveKit Sarvam plugin guide still states `bulbul:v2` only.
   - Sarvam API docs and practical testing show `bulbul:v3` works.
   - LiveKit Sarvam plugin API/source also contains `bulbul:v3` handling.

Inference note: point (5) is based on comparing official docs plus observed runtime behavior in this repo.

## Architecture Recommended for This Repo
Use three independent validation layers:

1. `sarvam-http` check
   - Validates Sarvam API key + model + speaker via REST.
   - Isolates backend correctness from LiveKit/plugin issues.

2. `sarvam-ws` check
   - Validates low-latency streaming semantics and message protocol.
   - Confirms that streaming works with the same model/speaker.

3. `livekit-plugin` check
   - Validates LiveKit plugin import, instantiation, and audio streaming events.
   - Confirms bridge compatibility, not just raw Sarvam API.

For browser runtime behavior in this repo:
- Use **worker-owned turn control** for LiveKit (`worker_turn_control = "worker"`).
- Keep browser local STT disabled by default to avoid speaker-loop echo and duplicate `response.create` churn.
- Emit worker-side transcription events (`conversation.item.input_audio_transcription.completed`) and map session speech lifecycle to `response.created`/`response.done`.

This is implemented in `app/scripts/sarvam_livekit_smoke.py`.

## Required Env Contract
Use these keys in `app/.env.local`:

```env
SARVAM_API_KEY=<SARVAM_API_KEY>
SARVAM_TTS_MODEL=bulbul:v3
SARVAM_SPEAKER=shubh
SARVAM_TARGET_LANGUAGE_CODE=en-IN
SARVAM_TEST_TEXT=Hello from Kallio smoke test.

LIVEKIT_URL=<LIVEKIT_URL>
LIVEKIT_API_KEY=<LIVEKIT_API_KEY>
LIVEKIT_API_SECRET=<LIVEKIT_API_SECRET>
```

Notes:
- For `bulbul:v2`, use a v2-compatible speaker (`anushka`, `manisha`, `vidya`, etc.).
- For `bulbul:v3`, use a v3-compatible speaker (`shubh`, `ritu`, `priya`, etc.).

## How to Run Validation
From `app/`:

```bash
python3 -m pip install websockets "livekit-agents[sarvam]"
python3 scripts/sarvam_livekit_smoke.py --check all --output json
```

Useful single-check runs:

```bash
python3 scripts/sarvam_livekit_smoke.py --check sarvam-http
python3 scripts/sarvam_livekit_smoke.py --check sarvam-ws
python3 scripts/sarvam_livekit_smoke.py --check livekit-plugin
```

## Integration Pattern for New Developers
### LiveKit AgentSession + Sarvam TTS (`bulbul:v3`)

```python
from livekit.agents import AgentSession
from livekit.plugins import sarvam

session = AgentSession(
    tts=sarvam.TTS(
        target_language_code="en-IN",
        model="bulbul:v3",
        speaker="shubh",
    )
)
```

### LiveKit AgentSession + Sarvam TTS (`bulbul:v2`)

```python
from livekit.agents import AgentSession
from livekit.plugins import sarvam

session = AgentSession(
    tts=sarvam.TTS(
        target_language_code="en-IN",
        model="bulbul:v2",
        speaker="anushka",
        pitch=0.0,
        loudness=1.0,
        pace=1.0,
    )
)
```

## WebSocket Protocol Contract (Sarvam Streaming)
For direct WS clients, send messages in this order:
1. `{"type":"config","data":{...}}`
2. `{"type":"text","data":{"text":"..."}}`
3. `{"type":"flush"}`

Expect:
- `type="audio"` chunks (base64 payload in `data.audio`)
- `type="event"` completion (`event_type="final"` when configured)
- `type="error"` for protocol/input failures

## Troubleshooting Quick Map
1. `HTTP 400 speaker is not compatible`
   - Fix speaker/model pair.

2. `WS 422 Input parameters has to be a valid dictionary`
   - You are likely sending text before config or wrong WS shape.

3. `Attempted to use an http session outside of a job context`
   - In non-worker checks, pass explicit `aiohttp.ClientSession` into plugin constructor.

4. Plugin receives no frames
   - Verify API key, model, speaker compatibility, target language code.
   - Confirm direct `sarvam-http` and `sarvam-ws` pass first.

## Documentation You Should Read
### LiveKit (Core + Sarvam Plugin)
1. Sarvam TTS plugin guide  
   https://docs.livekit.io/agents/models/tts/plugins/sarvam/
2. Sarvam plugin Python API reference  
   https://docs.livekit.io/reference/python/livekit/plugins/sarvam/index.html
3. Voice AI quickstart  
   https://docs.livekit.io/agents/start/voice-ai-quickstart/
4. Agent session lifecycle and options  
   https://docs.livekit.io/agents/logic/sessions/
5. Job lifecycle  
   https://docs.livekit.io/agents/server/job/
6. Server lifecycle  
   https://docs.livekit.io/agents/server/lifecycle/
7. Agent CLI reference (`lk agent ...`)  
   https://docs.livekit.io/reference/other/agent-cli/
8. Testing and evaluation  
   https://docs.livekit.io/agents/start/testing/
9. LiveKit Sarvam plugin source  
   https://github.com/livekit/agents/tree/main/livekit-plugins/livekit-plugins-sarvam

### Sarvam (TTS + Streaming + Integration)
1. Developer quickstart  
   https://docs.sarvam.ai/api-reference-docs/getting-started/quickstart
2. TTS REST convert endpoint  
   https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
3. TTS streaming guide (WebSocket)  
   https://docs.sarvam.ai/api-reference-docs/api-guides-tutorials/text-to-speech/streaming-api
4. `output_audio_codec` behavior  
   https://docs.sarvam.ai/api-reference-docs/api-guides-tutorials/text-to-speech/how-to/set-audio-format-for-output
5. Sarvam + LiveKit integration guide  
   https://docs.sarvam.ai/api-reference-docs/integration/build-voice-agent-with-live-kit
6. Models overview  
   https://docs.sarvam.ai/api-reference-docs/getting-started/models
7. SDKs and libraries  
   https://docs.sarvam.ai/api-reference-docs/getting-started/sd-ks-libraries
8. Credits and rate limits  
   https://docs.sarvam.ai/api-reference-docs/ratelimits

## Version Snapshot Used During Validation
Collected locally during this validation cycle:
- `livekit`: `1.1.2`
- `livekit-agents`: `1.4.2`
- `livekit-plugins-sarvam`: `1.4.2`
- `websockets`: `15.0.1`

## Final Recommendation
For this repo, treat `app/scripts/sarvam_livekit_smoke.py` as the pre-integration gate:
1. Run all three checks.
2. Fix backend or protocol issues before touching agent orchestration.
3. Only then wire Sarvam TTS into your LiveKit `AgentSession`.
