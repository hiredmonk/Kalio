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
