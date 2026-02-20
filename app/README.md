# Kallio MVP (Voice Agent)

Node.js backend for:
- Browser-first multi-runtime demo console (OpenAI Realtime + LiveKit/Sarvam)
- Exotel -> OpenAI Realtime voice bridging (kept for future PSTN phase)

## Endpoints
- `GET /health`
- `GET /` (redirects to demo console)
- `GET /demo` (browser voice demo UI)
- `GET /api/scenarios`
- `GET /api/models`
- `GET /api/knowledge/graph`
- `POST /api/voice/session`
- `POST /api/realtime/session`
- `POST /api/calls/:callId/finalize`
- `GET /api/calls`
- `POST /exotel/callback`
- `GET /exotel/ws` (WebSocket)
- `GET /admin`
- `GET /admin/config`
- `POST /admin/config`
- `GET /admin/calls`

## Local run
```bash
cd app
npm install
npm run start
```

Open demo console:
`http://localhost:3002/demo`

## Browser demo flow (no phone number required)
1. Open `/demo`.
2. Select call runtime from dropdown:
   - OpenAI GPT Realtime Mini
   - LiveKit + Sarvam bulbul:v3
3. Click one of 4 scenarios:
   - Flat Outbound
   - Flat Inbound
   - Plot Outbound
   - Plot Inbound
4. Click `Start Voice Demo` and allow microphone.
5. Speak naturally; transcript updates live.
6. Click `Stop` to end the live call.
7. Click `New Call` to save the transcript to logs and reset the UI for the next call.
8. Click any saved log row to open its structured output and transcript in the UI.

## Environment
Copy `.env.local` and replace placeholders:
- `OPENAI_API_KEY`
- `OPENAI_REALTIME_MODEL` (optional, default `gpt-realtime-mini`; browser OpenAI Realtime/WebRTC model)
- `OPENAI_LLM_MODEL` (optional, default `gpt-4o-mini`; LiveKit worker reasoning model, must be a chat model)
- LiveKit worker prefers `openai.responses.LLM` when available and falls back to `openai.LLM` for compatibility.
- `DEMO_MODEL_DEFAULT_ID` (optional, default `openai_realtime_mini`)
- `ENABLE_LIVEKIT_MODEL` (optional, default `true`)
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `LIVEKIT_TOKEN_TTL_SECONDS` (optional, default `900`)
- `LIVEKIT_AGENT_DISPATCH_URL` (optional, defaults to `<LIVEKIT_URL>/twirp/livekit.AgentDispatchService/CreateDispatch`)
- `LIVEKIT_AGENT_DISPATCH_TOKEN_TTL_SECONDS` (optional, default `120`)
- `LIVEKIT_AGENT_NAME` (optional, default `kallio_livekit_agent`; must match worker `agent_name` for dispatch)
- `LIVEKIT_AGENT_READY_TIMEOUT_MS` (optional, default `25000`; browser wait window for agent readiness)
- `LIVEKIT_BROWSER_LOCAL_STT_ENABLED` (optional, default `false`; keep browser STT disabled unless explicitly testing fallback mode)
- `LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK` (optional, default `true`; blocks browser local-STT auto-fallback so worker STT failures are visible)
- `LIVEKIT_DUPLICATE_TRANSCRIPT_COOLDOWN_MS` (optional, default `6000`; duplicate suppression window for LiveKit transcript handling)
- `LIVEKIT_STT_TRACE_ENABLED` (optional, default `false`; enables worker-side transcript pipeline trace events + logs)
- `LIVEKIT_STT_TRACE_SAMPLE_MS` (optional, default `1000`; sampling interval for high-frequency STT trace markers)
- `LIVEKIT_STT_TRACE_PREVIEW_CHARS` (optional, default `80`; max transcript preview chars in worker trace logs)
- `LIVEKIT_STT_DEBUG_WAV_ENABLED` (optional, default `false`; writes one short inbound mic WAV per call to `/tmp` for format/energy debugging)
- `LIVEKIT_STT_DEBUG_WAV_SECONDS` (optional, default `3`; capture duration for debug WAVs)
- `KALLIO_LIVEKIT_LOG_LEVEL` (optional, default `INFO`; worker stdout/stderr log level)
- LiveKit browser runtime includes an internal worker transcript watchdog (`12000ms`, first listen window `20000ms`) and uplink diagnostics sampler (`1500ms`).
- `LIVEKIT_STT_PROVIDER` (optional, default `sarvam`; supported: `sarvam`, `deepgram`, `openai`)
- `SARVAM_API_KEY` (required for Sarvam TTS + STT runtime)
- `SARVAM_STT_MODEL` (optional, default `saaras:v3`; used when `LIVEKIT_STT_PROVIDER=sarvam`)
- `SARVAM_STT_MODE` (optional, default `codemix`; used when `LIVEKIT_STT_PROVIDER=sarvam`)
- `SARVAM_STT_LANGUAGE` (optional, default `en-IN`; used when `LIVEKIT_STT_PROVIDER=sarvam`)
- `DEEPGRAM_API_KEY` (required when `LIVEKIT_STT_PROVIDER=deepgram`)
- `DEEPGRAM_STT_MODEL` (optional, default `nova-3`)
- `DEEPGRAM_STT_LANGUAGE` (optional, default `multi`)
- `LIVEKIT_WORKER_PORT` (optional, default `8091`; avoids conflict with other services using `8081`)
- `OPENAI_STT_MODEL` (optional, default `gpt-4o-mini-transcribe`; used when `LIVEKIT_STT_PROVIDER=openai`)
- `OPENAI_STT_LANGUAGE` (optional, default `en`; used when `LIVEKIT_STT_PROVIDER=openai`)
- `LIVEKIT_ENABLE_VAD_FALLBACK` (optional, default `false`; enable only if explicitly required for debugging)
- `SARVAM_TTS_MODEL` (must be `bulbul:v3` for LiveKit runtime)
- `SARVAM_SPEAKER` (must be compatible with `SARVAM_TTS_MODEL`; for `bulbul:v3` use `shubh`, `ritu`, `priya`, etc.)
- `SARVAM_TARGET_LANGUAGE_CODE` (optional, default `en-IN`)
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `EXOTEL_*`
- `CALL_HEARTBEAT_MS` (optional, default `10000`)
- `CALL_IDLE_TIMEOUT_MS` (optional, default `300000`)
- `CALL_IDLE_CHECK_MS` (optional, default `5000`)
- `LOG_LEVEL` (optional, e.g. `info`, `debug`)
- `CALL_FLOW_DEBUG` (optional, default `false`)
- `LOG_DEBUG_AREAS` (optional CSV, supports `*` and `call_flow`)
- `LOG_CALLER_POLICY` (optional: `mask`, `raw`, `none`; default `mask`)
- `LOG_SAMPLE_AUDIO_EVENTS_EVERY` (optional, default `20`)

All runtime dependencies are loaded from `.env.local` via `dotenv`.

Important LiveKit guardrail:
- `livekit_sarvam_bulbul_v3` is marked unavailable if `SARVAM_TTS_MODEL`/`SARVAM_SPEAKER` are incompatible.
- Worker emits `reason_code: "config_invalid_sarvam_voice"` when a Sarvam voice config mismatch is detected.
- Worker emits `reason_code: "config_suspect_openai_llm_model"` when `OPENAI_LLM_MODEL` appears to be a realtime model.

## Sarvam + LiveKit smoke test
This repo includes a small script to validate:
- Sarvam backend TTS support (`bulbul:v3`)
- Sarvam streaming support over WebSocket
- LiveKit Sarvam plugin support (separate from direct Sarvam HTTP/WS)

Detailed integration findings and architecture notes are documented in
`../Prd/VoiceAgent_LiveKit_Sarvam_Bridge_Guide.md`.

Install Python dependencies:
```bash
cd app
python3 -m pip install websockets "livekit-agents[sarvam,deepgram]"
```

Run all checks:
```bash
cd app
python3 scripts/sarvam_livekit_smoke.py --check all
```

Run checks individually:
```bash
python3 scripts/sarvam_livekit_smoke.py --check sarvam-http
python3 scripts/sarvam_livekit_smoke.py --check sarvam-ws
python3 scripts/sarvam_livekit_smoke.py --check livekit-plugin
```

JSON output:
```bash
python3 scripts/sarvam_livekit_smoke.py --check all --output json
```

Run LiveKit worker (for `livekit_sarvam_bulbul_v3` dropdown option):
```bash
cd app
python3 -m pip install "livekit-agents[sarvam,deepgram,openai,silero]"
python3 agent/livekit_worker.py dev
```

LiveKit runtime contract:
`../Prd/VoiceAgent_LiveKit_Runtime_Contract.md`

## Supabase setup
Run `sql/supabase_schema.sql` in Supabase SQL editor.

## Deployment (Oracle Ubuntu)
```bash
# from your laptop
rsync -az --exclude='.env.local' --exclude='.env.*' app/ ubuntu@141.148.218.107:/home/ubuntu/Kallio/app/

# on server
cd /home/ubuntu/Kallio/app
npm ci
sudo cp systemd/kallio.service /etc/systemd/system/kallio.service
python3 -m pip install "livekit-agents[sarvam,deepgram,openai,silero]"
sudo cp systemd/kallio-livekit-worker.service /etc/systemd/system/kallio-livekit-worker.service
sudo systemctl daemon-reload
sudo systemctl enable --now kallio
sudo systemctl enable --now kallio-livekit-worker
```

Keep runtime env only on the VM at `/home/ubuntu/Kallio/app/.env.local` and do not sync env files from local.

Check service health:
```bash
sudo systemctl status kallio --no-pager
sudo systemctl status kallio-livekit-worker --no-pager
sudo journalctl -u kallio-livekit-worker -n 80 --no-pager
```

Nginx template is at `nginx/kallio.clawflip.shop.conf`.

After DNS `kallio.clawflip.shop -> 141.148.218.107` is live:
```bash
cd /home/ubuntu/Kallio/app
./scripts/enable_tls_after_dns.sh your-email@example.com
```
