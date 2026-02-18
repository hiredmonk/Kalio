# VoiceAgent MVP v2 (Builder Demo, Jaipur) — PRD
Version: v2.0 (Demo-first browser release)  
Owner: Himanshu  
Last updated: 2026-02-17

## 1) Product Goal
Ship a **demo-ready voice agent console** for a Jaipur real-estate builder that runs fully in browser using **OpenAI `gpt-realtime-mini`** and saves every call into a structured lead log in near real time.

The demo must let a builder test both:
- **Caller Agent** (outbound simulation)
- **Receiver Agent** (inbound simulation)

without requiring Exotel/PSTN for v2.

## 2) Why v2 scope changed
v1 focused on phone-number inbound calling through Exotel.  
v2 optimizes for fast sales demos and deterministic lead capture quality:
- no telephony dependency for first pitch
- controllable environment
- immediate transcript + structured output on-screen

## 3) Target User and Audience
- Primary user: builder owner/sales manager in Jaipur.
- Secondary user: internal operator pitching AI capability.

## 4) In Scope (v2)
1. Browser voice session (mic + speaker) with OpenAI Realtime.
2. Four one-click scenario buttons:
   - Flat Outbound
   - Flat Inbound
   - Plot Outbound
   - Plot Inbound
3. Single voice agent behavior with scenario-driven instructions.
4. Live transcript panel.
5. Structured lead extraction and call summary saved after call.
6. Simple Jaipur knowledge graph (JSON nodes + edges) for factual responses.
7. Call history list in the same demo UI.

## 5) Out of Scope (v2)
- PSTN calling, phone numbers, SIP trunk routing.
- Exotel webhook dependency for demo execution.
- Multi-tenant enterprise isolation.
- Production CRM integration.
- Complex graph database.

## 6) Success Criteria
The demo is successful if all criteria pass:
1. Voice session starts within 3 seconds after clicking start.
2. Transcript appears live while speaking.
3. For each of 4 scenarios, log is saved within 5 seconds after stop.
4. Structured log includes: intent, property type, budget (if given), timeline, next action.
5. Agent stays within policy and does not invent unavailable project facts.

## 7) UX Flows
### Flow A: Scenario selection
1. User opens `/demo`.
2. User selects one of four scenario buttons.
3. Scenario metadata updates in UI.

### Flow B: Live demo call
1. User clicks **Start Voice Demo**.
2. Browser requests microphone access.
3. Backend creates Realtime client secret.
4. Browser connects to OpenAI Realtime via WebRTC.
5. Agent starts greeting based on selected scenario.
6. Transcript updates for user and assistant turns.

### Flow C: Structured save
1. User clicks **Stop & Save Log**.
2. Frontend sends transcript turns to backend finalize endpoint.
3. Backend runs deterministic extraction + property matching.
4. Call record updates in DB.
5. Structured output card + recent logs refresh in UI.

## 8) Functional Requirements
### FR-1: Realtime browser session
System shall create ephemeral session credentials using server-side OpenAI key and return a client secret.

Acceptance:
- `POST /api/realtime/session` returns `call_id` and `client_secret` for valid scenario.

### FR-2: Four-scenario control
System shall support exactly four predefined scenarios with fixed mapping of direction and property type.

Acceptance:
- `GET /api/scenarios` returns all 4 scenarios and UI renders them.

### FR-3: Scenario-consistent prompting
System shall apply scenario-specific greeting, goal, and required capture fields.

Acceptance:
- Agent opening line changes when scenario changes.

### FR-4: Live transcript
System shall display turn-by-turn transcript from Realtime events.

Acceptance:
- During active call, user and assistant turns are visible without page refresh.

### FR-5: Structured extraction
System shall produce deterministic extraction object on finalize.

Acceptance:
- `POST /api/calls/:callId/finalize` returns `structured_data` with required keys.

### FR-6: Persisted call logs
System shall persist browser demo call metadata and extraction fields.

Acceptance:
- `GET /api/calls?source=browser` returns recently saved rows with summary.

### FR-7: Knowledge graph usage
System shall constrain factual responses using approved Jaipur demo graph context.

Acceptance:
- Prompt includes graph-derived facts for selected property type.

### FR-8: Language mode
Default language is Hinglish; English can be selected by config/request.

Acceptance:
- Session instruction reflects effective language mode.

## 9) Non-Functional Requirements
- Security:
  - OpenAI API key never sent to browser.
  - Client secrets are short-lived.
- Reliability:
  - If DB unavailable, app still serves session flow; persistence errors are logged.
- Performance:
  - Demo should feel real-time and responsive on standard broadband.

## 10) Architecture (v2)
1. **Demo UI (`/demo`)**
   - Scenario buttons, call controls, transcript, structured panel, call logs.
2. **Session API (`POST /api/realtime/session`)**
   - Validates scenario.
   - Builds system instructions from scenario + knowledge facts.
   - Creates OpenAI Realtime client secret.
   - Creates call record.
3. **Finalize API (`POST /api/calls/:callId/finalize`)**
   - Receives transcript turns.
   - Runs deterministic extraction.
   - Computes summary and saves final state.
4. **Knowledge module**
   - JSON graph for properties, amenities, policies, locations.
5. **Storage**
   - Supabase `calls` table (extended fields).

## 11) Public API Contracts
### `POST /api/realtime/session`
Request:
```json
{
  "scenario_id": "flat_outbound",
  "agent_mode": "outbound_caller",
  "language_mode": "hinglish"
}
```
Response:
```json
{
  "call_id": "uuid",
  "scenario_id": "flat_outbound",
  "agent_mode": "outbound_caller",
  "client_secret": "ephemeral_key",
  "expires_at": 1739790000
}
```

### `POST /api/calls/:callId/finalize`
Request:
```json
{
  "scenario_id": "plot_inbound",
  "agent_mode": "inbound_receiver",
  "started_at": "2026-02-17T10:00:00.000Z",
  "ended_at": "2026-02-17T10:03:20.000Z",
  "transcript_turns": [
    { "role": "user", "text": "..." },
    { "role": "assistant", "text": "..." }
  ]
}
```
Response:
```json
{
  "call_id": "uuid",
  "summary": "Lead: ... | Property: ...",
  "outcome": "lead",
  "structured_data": {
    "intent": "pricing_inquiry",
    "property_type": "flat",
    "budget_range": "60-80 lakh",
    "timeline": "within_3_months",
    "next_action": "schedule_site_visit"
  }
}
```

## 12) Knowledge Graph (Simple JSON)
Graph includes:
- Project nodes: flat project and plot colony.
- Amenity nodes.
- Location nodes.
- Policy nodes.
- Edges: `HAS_AMENITY`, `LOCATED_IN`, `HAS_POLICY`.

Deterministic functions:
- `getProjectFacts(propertyType)`
- `getPropertyOptions(propertyType, budgetLakh)`
- `getPolicyAnswer(policyKey)`
- `buildKnowledgeBrief(scenarioId)`

## 13) Deterministic vs Non-Deterministic Split
Deterministic:
- Scenario validation.
- Knowledge lookup.
- Structured extraction and field mapping.
- Persistence and timestamps.

Non-deterministic (LLM):
- Natural conversational wording.
- Clarifying questions.
- Short spoken recaps.

## 14) Data Model Changes
`calls` table extended with:
- `source`
- `agent_mode`
- `scenario_id`
- `call_direction`
- `language_mode`
- `intent`
- `property_type`
- `budget_range`
- `preferred_location`
- `timeline`
- `next_action`
- `structured_data` (jsonb)
- `transcript_turns` (jsonb)

## 15) Test Plan
### Scenario coverage
1. Flat Outbound call
2. Flat Inbound call
3. Plot Outbound call
4. Plot Inbound call

### Functional checks
1. Session API returns valid client secret.
2. Agent starts with correct opening flow.
3. Transcript events appear live.
4. Finalize API returns structured JSON.
5. Logs endpoint returns newly saved row.

### Failure checks
1. Mic permission denied.
2. Invalid scenario ID.
3. OpenAI session create failure.
4. Empty transcript finalize call.

## 16) Rollout Plan
### Phase v2 (current)
Browser-only live demo for builder pitch.

### Phase v3 (next)
Add telephony adapter (Exotel/Twilio SIP/PSTN) while keeping same extraction + logging backend.

## 17) Assumptions and Defaults
1. Demo remains single-tenant for now.
2. Hinglish is default language mode.
3. Structured extraction quality is prioritized over automation depth.
4. Knowledge graph remains static JSON in repository for MVP speed.

## 18) OpenAI References Used
- Realtime guide: https://platform.openai.com/docs/guides/realtime
- Realtime WebRTC guide: https://platform.openai.com/docs/guides/realtime-webrtc
- Voice agents guide: https://platform.openai.com/docs/guides/voice-agents
- Realtime API reference: https://platform.openai.com/docs/api-reference/realtime
