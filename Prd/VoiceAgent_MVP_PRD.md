# Voice Calling AI Agent MVP (India) — PRD
Version: v0.1 (MVP)
Owner: Himanshu
Last updated: 2026-02-16

> Note: This v0.1 PRD is the original Exotel-first scope. The updated browser-first scope is documented in `Prd/VoiceAgent_MVP_PRD_v2.md` (2026-02-17).

## 1) Goal
Ship an MVP in **1–2 days** that lets anyone call an Indian phone number and have a **natural, real-time voice conversation** with an AI agent powered by **GPT Realtime Mini**.

The MVP must feel “wow” in a client demo:
- fast response
- clear voice
- consistent persona + scripted business flow
- basic call logs to prove it works

## 2) Non-goals (for MVP)
To ship fast, we will **not** build these in MVP:
- multi-tenant enterprise admin, roles, permissions
- payment, billing
- CRM integrations (Zoho/Salesforce), WhatsApp
- heavy analytics, dashboards
- complex knowledge base / RAG over documents
- custom ASR/TTS (we rely on GPT Realtime voice)

## 3) Target user
A small business or CA firm in India that wants a phone-based agent for:
- inbound support
- inbound lead capture
- appointment booking / callback scheduling

## 4) MVP scope (what we will ship)
### A. Calling experience
1. Public Exophone number (Exotel) receives inbound call.
2. Call is streamed to our server (WebSocket, bidirectional).
3. Server bridges audio to GPT Realtime Mini.
4. AI talks back in real-time (speech-to-speech).
5. AI follows a simple “business flow”:
   - greet
   - ask purpose
   - collect name + phone + company (optional)
   - summarize request
   - offer callback / next step

### B. Simple “Admin” configuration (minimal)
A tiny web page (or config file for day-1) to set:
- **Agent name**
- **Business name**
- **Primary language** (English / Hinglish)
- **System instructions** (a prompt textbox)
- **Escalation phone number** (optional; if user asks “talk to human”)
- **Business hours** (optional for MVP; can be hardcoded)

### C. Logs
Store minimal call metadata:
- call_id / session_id
- start time, end time, duration
- caller number (masked if needed)
- outcome tags (lead/support/other)
- short AI summary (2–4 lines)
- optional transcript (only if reliable + quick)

## 5) Success criteria
A demo is “successful” if:
- Caller hears the AI within **< 1.5 seconds** after speaking (typical).
- AI stays in character, asks 1 question at a time.
- AI collects at least **Name + Reason** in 80% of test calls.
- We can show a “Call log” screen with summary immediately after call.

## 6) Key UX flows
### Flow 1: Inbound call (happy path)
1. Caller dials Exophone number.
2. AI: greeting + “How can I help?”
3. Caller explains.
4. AI asks for name + company + best callback time.
5. AI confirms details and ends politely.

### Flow 2: Human handoff (optional)
If caller says: “I want to talk to a human”
- AI says: “Sure, connecting you.”
- System transfers / dials escalation number (depends on Exotel capabilities + your current call flow).
If transfer is not implemented in MVP, AI says:
- “I’ll request a callback. What’s the best time?”

### Flow 3: After-call summary
- System generates a short structured summary:
  - intent
  - key details captured
  - next action
- Saved to DB and shown in admin page.

## 7) Functional requirements
### FR-1: Exotel integration
- Use **Exotel Voicebot Applet** (bidirectional streaming) connected to our WebSocket endpoint.
- Our endpoint must accept Exotel’s WebSocket handshake and stream audio both ways.

Acceptance:
- When an Exotel test call comes in, our server receives audio frames and can send audio frames back.

### FR-2: Realtime AI conversation
- Use **GPT Realtime Mini** via API.
- Maintain a single realtime session per call.
- Support interruption (“barge-in”): caller speaking should stop AI audio quickly.

Acceptance:
- 2-way conversation works for at least 2 minutes without crashing.

### FR-3: Custom instructions (persona + flow)
- The agent must follow instructions reliably:
  - keep answers short (1–2 sentences)
  - ask one question at a time
  - collect fields
  - do not invent commitments or prices
- Instructions must be editable without redeploy (MVP: via env var or a single DB row).

Acceptance:
- If admin changes “Business name” and “Agent name,” next call reflects it.

### FR-4: Call log & summary
- Store call metadata and summary.
- Provide minimal web UI: list of calls and view details.

Acceptance:
- Within 5 seconds of call end, log appears with summary.

## 8) Non-functional requirements
- Latency: “feels live” (target < 1.5s).
- Uptime: good enough for demo (single instance is okay).
- Security:
  - API key never exposed to browser.
  - Basic auth for admin page (password in env).

## 9) System architecture (minimal)
### Components
1. **Exotel Exophone Number**
2. **Exotel Voicebot Applet** → connects to:
3. **Voice Bridge Server** (our app)
   - WebSocket endpoint for Exotel
   - Realtime API client to OpenAI
   - Call state machine + prompt builder
4. **DB (optional but recommended)**: Supabase Postgres
5. **Admin Web UI** (simple Next.js or plain HTML served from server)

### Minimal deployment choices
**Day-1 Demo (fastest)**
- Run Voice Bridge Server on laptop/VM
- Expose via **ngrok** WSS
- Store logs in SQLite (fast) or Supabase (if already set up)

**Post-demo (cleaner)**
- Deploy on a small VM (Oracle / AWS Lightsail)
- Put behind Nginx + TLS
- Use Supabase for logs/config

## 10) Tech choices (recommended for speed)
### Option A (fastest to ship): Python
- Voice bridge: Python (async websockets)
- Minimal admin: FastAPI + simple HTML templates
- Storage: SQLite (day-1), Supabase later

### Option B (if you prefer JS): Node
- Voice bridge: Node + ws
- Admin: Next.js
- Storage: Supabase

Pick one stack and don’t overbuild.

## 11) Data model (MVP)
### Table: agent_config (single row)
- id (uuid)
- business_name (text)
- agent_name (text)
- instructions (text)
- language_mode (enum: en / hinglish)
- escalation_number (text, nullable)
- updated_at (timestamp)

### Table: calls
- id (uuid)
- exotel_call_id (text)
- from_number (text, nullable/masked)
- started_at (timestamp)
- ended_at (timestamp)
- duration_sec (int)
- outcome (text: lead/support/other)
- summary (text)
- transcript (text, nullable)
- created_at (timestamp)

## 12) Prompt / instruction template (MVP)
System instructions are assembled like:

- Role: “You are {agent_name}, a phone agent for {business_name}.”
- Tone: polite, concise, confident.
- Constraints:
  - Ask one question at a time.
  - If uncertain: ask a clarifying question.
  - Never promise discounts, refunds, or legal outcomes.
  - If asked for pricing: say a human will follow up.
- Flow:
  - greet → understand issue → capture details → recap → next step.

## 13) Edge cases
- Silence: if caller silent 8–10s, prompt: “Hello—can you hear me?”
- Background noise: ask to repeat once.
- Caller asks to stop: politely end call.
- Abuse: refuse and end.

## 14) MVP milestones (1–2 day plan)
### Day 0.5 — Setup (2–4 hours)
- Confirm Exotel Exophone routing to Voicebot Applet
- Get public WSS endpoint (ngrok or VM TLS)
- Run bridge server locally
- First successful “AI says hello” call

### Day 1 — Demo ready (6–10 hours)
- Add instruction template + config editing (env or DB)
- Add call logging + after-call summary
- Add basic admin UI with password

### Day 2 (optional polish)
- Better summaries + tagging
- Human handoff attempt
- Improve barge-in and silence handling
- Recordings/transcripts if needed

## 15) Acceptance checklist (demo)
- [ ] Inbound call works from any phone
- [ ] AI responds naturally and quickly
- [ ] Instructions clearly match your pitch (support agent / lead agent)
- [ ] After call, call appears in log with summary
- [ ] You can change instructions and show it live in next call

## 16) Open questions (answer now to lock MVP)
1. What exact demo persona do you want?
   - Sales lead capture OR Support agent OR Appointment scheduler
2. Which language?
   - English only OR Hinglish
3. Do you need human handoff in demo?
   - If yes, what number should receive escalation?

---

## Appendix A — “Sales Lead Capture” demo script (recommended)
**Greeting**
“Hi! You’ve reached {business_name}. I’m {agent_name}. How can I help today?”

**Capture**
“Got it. May I have your name?”
“Thanks. What company are you calling from?”
“What’s the best number and time for a callback?”

**Close**
“Perfect. I’ve noted that. A team member will call you back at {time}. Thank you!”

## Appendix B — “Support” demo script
“Hi! This is {agent_name} from {business_name} support. What issue are you facing?”
“Thanks. Which product/service is this about?”
“Can you describe what you see on your screen?”
“I’ll summarize and have the team follow up. What’s the best callback time?”
