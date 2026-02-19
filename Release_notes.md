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
