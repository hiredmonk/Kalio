# Kallio MVP (Voice Agent)

Node.js backend for:
- Browser-first OpenAI Realtime demo console (v2 MVP)
- Exotel -> OpenAI Realtime voice bridging (kept for future PSTN phase)

## Endpoints
- `GET /health`
- `GET /` (redirects to demo console)
- `GET /demo` (browser voice demo UI)
- `GET /api/scenarios`
- `GET /api/knowledge/graph`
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
2. Click one of 4 scenarios:
   - Flat Outbound
   - Flat Inbound
   - Plot Outbound
   - Plot Inbound
3. Click `Start Voice Demo` and allow microphone.
4. Speak naturally; transcript updates live.
5. Click `Stop` to end the live call.
6. Click `New Call` to save the transcript to logs and reset the UI for the next call.
7. Click any saved log row to open its structured output and transcript in the UI.

## Environment
Copy `.env.local` and replace placeholders:
- `OPENAI_API_KEY`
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

## Supabase setup
Run `sql/supabase_schema.sql` in Supabase SQL editor.

## Deployment (Oracle Ubuntu)
```bash
# from your laptop
rsync -az app/ ubuntu@141.148.218.107:/home/ubuntu/Kallio/app/

# on server
cd /home/ubuntu/Kallio/app
npm ci
sudo cp systemd/kallio.service /etc/systemd/system/kallio.service
sudo systemctl daemon-reload
sudo systemctl enable --now kallio
```

Nginx template is at `nginx/kallio.clawflip.shop.conf`.

After DNS `kallio.clawflip.shop -> 141.148.218.107` is live:
```bash
cd /home/ubuntu/Kallio/app
./scripts/enable_tls_after_dns.sh your-email@example.com
```
