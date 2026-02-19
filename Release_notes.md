# Release Notes - LiveKit/Sarvam Demo Stabilization

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`

## Summary
This release stabilizes the two-way Hinglish real-estate demo runtime for the `livekit_sarvam_bulbul_v3` flow by fixing configuration drift, worker startup/runtime incompatibilities, and DB fallback handling.

## Observed Production Issue
- Demo sessions reached `live` state but failed with `livekit.agent_unavailable`.
- Failure reason surfaced as `worker_not_joined`.
- Conversations could not start reliably.

## Root Causes
1. Sarvam model-speaker mismatch:
- `SARVAM_TTS_MODEL=bulbul:v3` with incompatible speaker (`anushka`) crashed worker jobs before stable join.

2. Deployment env drift:
- `rsync app/` copied local `.env.local` to VM and silently reverted runtime config.

3. STT streaming mismatch in worker:
- Non-streaming STT backend was used in a streaming path, causing runtime STT task errors.

4. Supabase schema-cache column error:
- Call record insert path did not robustly treat PostgREST schema-cache missing-column responses as a fallback case.

## Changes Implemented
### Runtime and Worker
- Added Sarvam model-speaker compatibility guardrails and explicit failure classification.
- Added STT/VAD streaming compatibility handling in LiveKit worker using StreamAdapter path for non-streaming STT backends.
- Improved LiveKit readiness/failure signaling and typed failure propagation to call stop/finalize reason fields.

### Server and Persistence
- Expanded DB missing-column detection to include schema-cache/code-based variants (`42703`, `PGRST204`, schema-cache text patterns).
- Preserved browser session creation path even when DB insert falls back to legacy columns.

### Deployment and Service Configuration
- Standard deploy sync now excludes env files:
  - `--exclude='.env.local' --exclude='.env.*'`
- Standardized systemd env path to:
  - `/home/ubuntu/Kallio/app/.env.local`

## Important Clarification About `.env.local`
Excluding `.env.local` in rsync does **not** discard the file.

It means:
- Local `.env.local` is not uploaded during code deploy.
- VM `.env.local` is preserved and not overwritten by local content.
- This is a permanent deployment safety fix (not a temporary hotfix).

## Validation Evidence
- VM services active after restart:
  - `kallio`
  - `kallio-livekit-worker`
- `POST /api/voice/session` returned `200` for `livekit_sarvam_bulbul_v3`.
- Worker logs showed:
  - worker registration
  - job reception
  - Sarvam websocket connection
- No fresh `worker_not_joined` or STT streaming crash signature in latest post-fix log window.

## Operational Guidance
- Keep runtime secrets only on VM in `app/.env.local`.
- Keep only templates/examples in git (`.env.local.example`).
- Continue using env-safe rsync for all future releases.

---

## Hotfix Addendum - LiveKit OpenAI Model Routing

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`

### Observed Issue
- LiveKit calls connected and reached `assistant_responding`, but no usable assistant speech was produced.
- Worker logs showed repeated OpenAI 404 errors:
  - `This is not a chat model and thus not supported in the v1/chat/completions endpoint`

### Root Cause
- Worker LLM reasoning path used `OPENAI_REALTIME_MODEL` (default `gpt-realtime-mini`) in `openai.LLM(...)`.
- LiveKit OpenAI LLM plugin uses chat-completions style inference for reasoning; realtime-only models are not valid there.

### Fix Implemented
- Split model configuration by runtime purpose:
  - `OPENAI_REALTIME_MODEL` stays for browser OpenAI Realtime/WebRTC path.
  - `OPENAI_LLM_MODEL` (new, default `gpt-4o-mini`) is now used for LiveKit worker reasoning.
- Worker now emits warning `config_suspect_openai_llm_model` when `OPENAI_LLM_MODEL` appears to be a realtime model.
- Health/startup diagnostics include both configured model ids for easier drift detection.
- Added regression tests to enforce independent defaults/overrides for realtime vs worker LLM models.

### Deployment Follow-up Applied
- Updated VM worker code at:
  - `/home/ubuntu/Kallio/app/agent/livekit_worker.py`
- Ensured VM runtime env includes:
  - `OPENAI_REALTIME_MODEL=gpt-realtime-mini`
  - `OPENAI_LLM_MODEL=gpt-4o-mini`
- Restarted service:
  - `kallio-livekit-worker` active after restart at `2026-02-19 09:00:17 UTC`

---

## Hotfix Addendum - LiveKit Listening/Transcript Recovery

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`

### Observed Issue
- Assistant greeting audio played, turn moved to `awaiting_user_speech`, but user turns did not advance.
- Browser debug traces lacked `conversation.item.input_audio_transcription.completed` events after greeting.

### Fix Implemented
- Worker now connects with `auto_subscribe=audio_only` to enforce inbound audio subscription for agent jobs.
- Worker emits richer diagnostics for session/input path:
  - `livekit.room.connected`
  - `livekit.participant.connected` / `livekit.participant.disconnected`
  - `livekit.track.subscribed`
  - `livekit.stt.pipeline.ready`
  - `livekit.stt.transcript.partial` / `livekit.stt.transcript.final`
- Browser now logs `user.state_changed` transitions with `old_state`/`new_state`.
- Browser adds a worker transcript watchdog (`12000ms`) in worker-turn mode:
  - if no worker transcript final event appears while waiting for user speech, browser enables local STT fallback and logs `livekit.local_stt_fallback_enabled`.
  - if worker transcript resumes, fallback is stopped and logged with `livekit.local_stt_fallback_recovered`.

### Validation Targets
- After greeting, at least one worker transcript event family appears for user speech.
- If worker transcript is delayed/missing, local fallback engages and the user can still continue conversation.

### Deployment Verification (VM)
- Code synced to VM with env-safe deploy:
  - `rsync -az --exclude='.env.local' --exclude='.env.*' app/ ubuntu@141.148.218.107:/home/ubuntu/Kallio/app/`
- Services restarted and verified active:
  - `kallio=active`
  - `kallio-livekit-worker=active`
- Worker deployment markers verified on VM:
  - `AutoSubscribe.AUDIO_ONLY`
  - `livekit.room.connected`
  - `livekit.stt.pipeline.ready`
  - `livekit.stt.transcript.final`
- VM health check passed:
  - `GET http://127.0.0.1:3002/health` returned `status=ok` at `2026-02-19T09:55:35.965Z`
- Session creation and dispatch validated in service logs:
  - `POST /api/voice/session` processed at `2026-02-19 09:56:01 UTC`
  - call id `1a068c72-044e-46d1-a5c5-afd325ac8491`
  - dispatch id `AD_uV37vwg3wnog`
  - worker job id `AJ_4P3den5qA2bT`
- LiveKit plugin smoke check on VM passed:
  - `python3 scripts/sarvam_livekit_smoke.py --check livekit-plugin --output json`
  - `overall_status: pass`

Note:
- During SSH-run `curl` invocations, an intermittent local process kill (`exit 137`) was observed for `POST /api/voice/session`. Backend and worker logs still confirm successful request handling and dispatch on the same validation window.

---

## Hotfix Addendum - LiveKit STT Root Cause Work (No Fallback Masking)

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`

### Why this release
- Calls showed healthy mic publish + uplink, but worker STT events were missing during `awaiting_user_speech`.
- Browser local STT fallback masked the worker failure and delayed diagnosis.

### Changes implemented
1. STT provider control in runtime config
- Added:
  - `LIVEKIT_STT_PROVIDER` (`deepgram` or `openai`)
  - `DEEPGRAM_API_KEY`
  - `DEEPGRAM_STT_MODEL` (default `nova-3`)
  - `DEEPGRAM_STT_LANGUAGE` (default `multi`)
  - `LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK` (default `true`)

2. Worker STT pipeline hardening (`app/agent/livekit_worker.py`)
- Added provider-based STT initialization (Deepgram default, OpenAI optional).
- Added explicit provider failure classification:
  - `stt_provider_unavailable`
  - `deepgram_plugin_missing`
  - `deepgram_api_key_missing`
  - `openai_stt_init_failed:*`
- Worker now fails loudly on unavailable STT provider instead of silently degrading.
- Extended emitted diagnostics:
  - `stt_provider_requested`
  - `stt_provider_effective`
  - `stt_provider_issue`

3. Browser fallback behavior (`app/src/demo-page.js`)
- Added hard gate to block automatic local STT fallback when disabled.
- New warning event when blocked:
  - `livekit.local_stt_fallback_blocked`
- Added richer turn-control telemetry:
  - `disable_browser_local_stt_fallback`
  - `stt_provider`

4. Persistent runtime diagnostics (`app/src/db.js`, `app/src/server.js`, `app/sql/supabase_schema.sql`)
- Added `livekit_runtime_events` table and indexes.
- Browser now sends filtered runtime evidence with finalize payload.
- Server persists runtime events per call, with schema-not-ready fallback safety.

5. Documentation and tests
- Updated environment and dependency docs in `app/README.md` and `app/.env.local.example`.
- Extended regression coverage in `app/tests/demo-realtime-flow.test.js`.

### Deployment and verification
- Code synced to VM and both services restarted:
  - `kallio=active`
  - `kallio-livekit-worker=active`
- Verified deployed code markers on VM:
  - STT provider config and fallback disable flags
  - runtime-event persistence path
- Applied Supabase migration for `livekit_runtime_events`.
- Installed worker plugin dependency on VM:
  - `livekit-plugins-deepgram`
- Verified worker startup preload includes:
  - `livekit.plugins.deepgram`

### Runtime env note
- VM did not have `DEEPGRAM_API_KEY` set at deploy time.
- To avoid service interruption, VM was configured to:
  - `LIVEKIT_STT_PROVIDER=openai`
  - `LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK=true`
  - `OPENAI_STT_MODEL=gpt-4o-mini-transcribe`
  - `OPENAI_STT_LANGUAGE=en`
- This keeps fallback disabled and preserves root-cause visibility while Deepgram key onboarding is pending.

---

## Post-Deploy Verification Addendum - Worker Transcript Still Missing Pre-Fallback

Date: 2026-02-19
Environment: `https://kallio.clawflip.shop/demo`
Reference room: `kallio-demo-flat_outbound-224deba6`

### What was confirmed
- Browser mic track was live and published:
  - `livekit.mic_track.state_changed` (`ready_state=live`, `enabled=true`, `muted=false`)
  - `livekit.mic_track.published`
- Uplink transport was healthy during listening windows:
  - repeated `livekit.uplink.stats.sample` with continuously increasing `bytes_sent` and `packets_sent`
  - low RTT/jitter and no retransmit spikes

### What still failed
- During `awaiting_user_speech`, no worker transcript final events arrived.
- Watchdog warning fired first:
  - `worker_transcript_missing_during_listening`
- Then fallback path activated after timeout:
  - `livekit.local_stt_fallback_enabled` (reason: `worker_transcript_timeout`)
- User speech was then accepted via local fallback provider:
  - `provider: livekit_local_stt`

### Additional runtime signal observed
- Recoverable TTS provider network error was seen once:
  - `tts_error ... APIConnectionError('Connection error.', retryable=True)`
- This affected one response generation step but did not explain the upstream transcript-missing condition.

### Current conclusion
- The issue is not browser microphone capture or WebRTC uplink.
- The failing segment is worker-side transcript production/propagation before fallback engages.
- New telemetry now clearly isolates this boundary and confirms fallback is only masking the worker transcript gap.
