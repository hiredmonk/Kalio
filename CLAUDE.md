# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Kallio** is a production voice AI agent for a Jaipur real-estate builder. It runs two voice runtimes:
- **OpenAI Realtime** (browser WebRTC, `gpt-realtime-mini`)
- **LiveKit + Sarvam** (Python worker, Hinglish TTS via `bulbul:v3`)

Live at `https://kallio.clawflip.shop`, deployed on Oracle Ubuntu VM (141.148.218.107) via rsync + systemd.

## Commands

All commands run from `app/`:

```bash
npm run dev          # Start server with auto-reload (node --watch)
npm start            # Start server (production)
npm run check        # Syntax-check server.js without running it
npm test             # Run all tests (Node.js native test runner)
node --test tests/call-task.test.js   # Run a single test file
```

Python LiveKit worker:
```bash
python3 agent/livekit_worker.py dev   # Start LiveKit agent worker
python3 scripts/sarvam_livekit_smoke.py  # Integration smoke test
```

Markdown linting:
```bash
npx markdownlint-cli2 "**/*.md"
```

## Architecture

```
Browser (demo-page.js)
  └─ WebRTC → OpenAI Realtime  OR  LiveKit room

Node.js Server (Fastify, port 3002) — app/src/server.js
  ├─ REST API: /api/realtime/session, /api/voice/session, /api/calls, /api/models, /api/scenarios
  ├─ WebSocket: Exotel bridge (/exotel/ws)
  ├─ DB: app/src/db.js → Supabase PostgreSQL
  └─ Knowledge: app/src/demo-knowledge.js → app/knowledge/jaipur-builder-kg.json

Python LiveKit Worker (port 8091) — app/agent/livekit_worker.py
  ├─ LLM: OpenAI chat-completions (gpt-4o-mini)
  ├─ TTS: Sarvam bulbul:v3 streaming
  ├─ STT: Deepgram nova-3 streaming (or OpenAI via StreamAdapter)
  └─ VAD: Silero

Supabase PostgreSQL
  ├─ calls — transcript, structured_data, livekit_failure_reason, model_id, runtime_transport
  ├─ agent_config — agent personality and language_mode
  └─ livekit_runtime_events — STT/transcript/connection diagnostics (call_id, event_type, payload_json)
```

## Key Files

| File | Purpose |
|------|---------|
| `app/src/server.js` | Main Fastify server, all route handlers and state |
| `app/src/models.js` | Voice model catalog (openai_realtime_mini, livekit_sarvam_bulbul_v3) |
| `app/src/config.js` | Typed env config loader with validation |
| `app/src/db.js` | All Supabase queries (calls, agent_config, diagnostics) |
| `app/src/demo-page.js` | Browser voice demo console (~100KB inline HTML/JS) |
| `app/src/realtime-bridge.js` | OpenAI Realtime session management |
| `app/src/prompt.js` | Scenario-aware system prompt builder |
| `app/src/call-task.js` | Call state machine lifecycle |
| `app/agent/livekit_worker.py` | Python LiveKit agent (STT/TTS/LLM/VAD pipeline) |
| `app/sql/supabase_schema.sql` | DB schema, RLS policies, indexes |
| `app/knowledge/jaipur-builder-kg.json` | Real-estate knowledge graph (projects, amenities) |
| `Prd/` | Product requirements and architecture docs |

## Environment

Copy `app/.env.local.example` to `app/.env.local`. Required keys:

- `OPENAI_API_KEY`, `OPENAI_REALTIME_MODEL`, `OPENAI_LLM_MODEL`, `OPENAI_STT_MODEL`
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- `ENABLE_LIVEKIT_MODEL=true`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
- `DEEPGRAM_API_KEY` (for LiveKit STT)
- `SARVAM_TTS_MODEL=bulbul:v3`, `SARVAM_SPEAKER` (for LiveKit TTS)

LiveKit tuning env vars: `LIVEKIT_AGENT_READY_TIMEOUT_MS` (default 25s), `LIVEKIT_DUPLICATE_TRANSCRIPT_COOLDOWN_MS` (default 6s), `LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK`.

## Important Patterns

- **No build step**: Plain ES modules, runs directly with `node`. `"type": "module"` in package.json.
- **Server holds API keys**: Browser only receives short-lived client secrets from `/api/realtime/session`.
- **Worker as source-of-truth**: In LiveKit mode, the Python worker controls transcript turn progression; browser waits for transcript events over the data channel.
- **STT adapter**: OpenAI STT (non-streaming) is wrapped in a `StreamAdapter` for the LiveKit streaming pipeline.
- **Failure classification**: `livekit_failure_reason` in the `calls` table captures detailed error codes (e.g., `config_invalid_sarvam_voice`, `agent_unavailable`).
- **RLS locked down**: All Supabase tables deny anon access; server uses `SUPABASE_SERVICE_ROLE_KEY`.

## Deployment

Manual deployment (no CI/CD):
```bash
# From laptop — sync app/ to VM (excludes secrets)
rsync -az --exclude='.env.local' --exclude='.env.*' app/ ubuntu@141.148.218.107:/home/ubuntu/Kallio/app/

# On VM
npm ci
sudo systemctl restart kallio               # Node.js server
sudo systemctl restart kallio-livekit-worker  # Python worker
```

systemd units: `app/systemd/kallio.service`, `app/systemd/kallio-livekit-worker.service`
Nginx config: `app/nginx/kallio.clawflip.shop.conf`

## Documentation

Product requirements and runtime contracts live in `Prd/`. Key docs:
- `Prd/VoiceAgent_MVP_PRD_v2.md` — current scope (browser demo)
- `Prd/VoiceAgent_LiveKit_Runtime_Contract.md` — browser↔worker message protocol
- `Prd/VoiceAgent_LiveKit_Sarvam_Bridge_Guide.md` — integration patterns

Keep requirement IDs (`FR-1`, `FR-2`, etc.) intact when editing PRD files.
