# Kallio MVP TODO

## Current Status (Done)
- Backend deployed at `/home/ubuntu/Kallio/app`
- Runtime env file present at `/home/ubuntu/Kallio/.env.local` (placeholders)
- `systemd` service `kallio` is active and enabled
- Nginx vhost configured for `kallio.clawflip.shop` -> `127.0.0.1:3002`
- Endpoints verified: `/health`, `/admin`, `/admin/config`, `/admin/calls`, `/exotel/ws`
- Synthetic call lifecycle tested and call log created

## Remaining Tasks (Ship-Ready)

### 1) Configure DNS
- Add A record:
  - Host: `kallio.clawflip.shop`
  - Value: `141.148.218.107`
- Verify propagation:
```bash
dig +short kallio.clawflip.shop
```

### 2) Fill real values in `.env.local`
File:
- `/home/ubuntu/Kallio/.env.local`

Replace placeholders for:
- `OPENAI_API_KEY`
- `EXOTEL_API_KEY`
- `EXOTEL_API_TOKEN`
- `EXOTEL_ACCOUNT_SID`
- `EXOTEL_SUBDOMAIN`
- `EXOTEL_EXOPHONE_NUMBER`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `BUSINESS_NAME`
- `AGENT_NAME`
- `ESCALATION_NUMBER`

### 3) Set up Supabase schema
Run SQL from:
- `app/sql/supabase_schema.sql`

### 4) Restart and verify app
```bash
sudo systemctl restart kallio
sudo systemctl status kallio --no-pager -n 40
curl -s http://127.0.0.1:3002/health
```
Expected:
- `"openaiConfigured": true`
- `"supabaseConfigured": true`

### 5) Enable HTTPS (after DNS is live)
```bash
cd /home/ubuntu/Kallio/app
./scripts/enable_tls_after_dns.sh <your-email@example.com>
```
Verify:
```bash
curl -I https://kallio.clawflip.shop/health
```

### 6) Configure Exotel Voicebot Applet
Set:
- WebSocket URL: `wss://kallio.clawflip.shop/exotel/ws`
- Callback URL: `https://kallio.clawflip.shop/exotel/callback`
- Audio profile: `8k mu-law`

### 7) Final live validation
- Call Exophone from: `9987034470`
- Confirm:
  - AI greets and handles callback-only flow
  - No recording/transcript stored (unless enabled)
  - Call appears in `/admin/calls`

## Useful Ops Commands
```bash
# Logs
sudo journalctl -u kallio -f

# Nginx check + reload
sudo nginx -t
sudo systemctl reload nginx

# Service lifecycle
sudo systemctl restart kallio
sudo systemctl status kallio --no-pager -n 60
```

## Security Note
Current config is intentionally MVP-fast:
- Admin auth is disabled (`ADMIN_AUTH_ENABLED=false`)
- Admin is publicly reachable

For safer operation, enable auth in `.env.local` and restart service.
