export function renderDemoPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Kallio V2 Demo Console</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;700&family=IBM+Plex+Sans:wght@400;500;600&display=swap');

    :root {
      --bg: #f6efe3;
      --paper: #fffdf8;
      --ink: #1e242f;
      --ink-soft: #4e5b6e;
      --line: #d9cdb9;
      --brand: #b5592a;
      --brand-dark: #7e3612;
      --mint: #0f7a67;
      --sun: #f2bb55;
      --danger: #b12c2c;
      --shadow: 0 14px 30px rgba(62, 40, 26, 0.12);
      color-scheme: light;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      font-family: 'IBM Plex Sans', sans-serif;
      color: var(--ink);
      background:
        radial-gradient(1100px 420px at 10% -10%, rgba(242, 187, 85, 0.2), transparent 60%),
        radial-gradient(900px 420px at 92% 0%, rgba(181, 89, 42, 0.17), transparent 55%),
        var(--bg);
      min-height: 100vh;
    }

    .shell {
      max-width: 1240px;
      margin: 0 auto;
      padding: 24px 18px 40px;
    }

    .hero {
      border: 1px solid var(--line);
      background: linear-gradient(120deg, rgba(255, 250, 241, 0.95), rgba(255, 242, 221, 0.92));
      border-radius: 20px;
      padding: 20px;
      box-shadow: var(--shadow);
      position: relative;
      overflow: hidden;
    }

    .hero:after {
      content: '';
      position: absolute;
      right: -70px;
      bottom: -100px;
      width: 260px;
      height: 260px;
      background: conic-gradient(from 70deg, rgba(181, 89, 42, 0.32), rgba(242, 187, 85, 0.15), transparent);
      border-radius: 50%;
      pointer-events: none;
    }

    h1 {
      margin: 0 0 8px;
      font-family: 'Rajdhani', sans-serif;
      letter-spacing: 0.6px;
      font-size: clamp(1.8rem, 3.6vw, 3rem);
      line-height: 1;
      color: var(--brand-dark);
    }

    .subhead {
      margin: 0;
      font-size: 0.98rem;
      color: var(--ink-soft);
      max-width: 760px;
    }

    .grid {
      margin-top: 16px;
      display: grid;
      gap: 16px;
      grid-template-columns: 1.05fr 1.3fr 1fr;
      align-items: start;
    }

    .card {
      border: 1px solid var(--line);
      border-radius: 16px;
      background: var(--paper);
      box-shadow: var(--shadow);
      padding: 14px;
      min-height: 160px;
    }

    .card h2 {
      margin: 0 0 10px;
      font-family: 'Rajdhani', sans-serif;
      letter-spacing: 0.4px;
      color: var(--brand-dark);
      font-size: 1.45rem;
    }

    .scenario-grid {
      display: grid;
      gap: 10px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .scenario-btn {
      border: 1px solid #cebea6;
      border-radius: 12px;
      background: #fffaf0;
      padding: 12px;
      cursor: pointer;
      text-align: left;
      transition: transform 120ms ease, border-color 120ms ease, background 120ms ease;
      min-height: 100px;
    }

    .scenario-btn:hover {
      transform: translateY(-2px);
      border-color: var(--brand);
      background: #fff4df;
    }

    .scenario-btn.active {
      border-color: var(--brand);
      background: linear-gradient(180deg, #fff3dd, #ffe6be);
      box-shadow: inset 0 0 0 1px rgba(181, 89, 42, 0.22);
    }

    .scenario-title {
      display: block;
      font-weight: 600;
      color: var(--ink);
      margin-bottom: 6px;
    }

    .scenario-meta {
      font-size: 12px;
      color: var(--ink-soft);
      line-height: 1.35;
      text-transform: capitalize;
    }

    .control-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 12px;
    }

    button.control {
      border: 0;
      border-radius: 10px;
      padding: 10px 14px;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      transition: transform 120ms ease, opacity 120ms ease;
    }

    button.control:hover {
      transform: translateY(-1px);
    }

    button.start {
      background: var(--brand);
      color: #fff;
    }

    button.stop {
      background: var(--danger);
      color: #fff;
    }

    button.new-call {
      background: #334155;
      color: #fff;
    }

    button.control:disabled {
      opacity: 0.45;
      cursor: not-allowed;
      transform: none;
    }

    .status {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
      color: var(--ink-soft);
      font-size: 13px;
    }

    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #9aa8bb;
      display: inline-block;
    }

    .dot.live {
      background: var(--mint);
      box-shadow: 0 0 0 6px rgba(15, 122, 103, 0.16);
      animation: livepulse 1.2s infinite;
    }

    @keyframes livepulse {
      0% { transform: scale(0.95); }
      70% { transform: scale(1.08); }
      100% { transform: scale(0.95); }
    }

    .transcript {
      border: 1px dashed #d8ccb8;
      border-radius: 12px;
      padding: 10px;
      min-height: 230px;
      max-height: 390px;
      overflow: auto;
      background: #fffdf7;
    }

    .turn {
      margin-bottom: 10px;
      padding: 8px 10px;
      border-radius: 10px;
      line-height: 1.35;
      font-size: 14px;
      border: 1px solid transparent;
    }

    .turn.user {
      background: #f1f6ff;
      border-color: #cadcf9;
    }

    .turn.assistant {
      background: #f6fff5;
      border-color: #cae8cf;
    }

    .turn.system {
      background: #fff7ec;
      border-color: #efd7b2;
      color: var(--ink-soft);
    }

    .turn small {
      color: var(--ink-soft);
      display: block;
      margin-bottom: 2px;
      text-transform: uppercase;
      font-size: 11px;
      letter-spacing: 0.4px;
    }

    .mini-label {
      margin: 0 0 8px;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.55px;
      color: var(--ink-soft);
    }

    .summary-grid {
      display: grid;
      gap: 8px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      margin-bottom: 12px;
    }

    .kv {
      border: 1px solid #dfd1be;
      border-radius: 10px;
      padding: 8px;
      background: #fff9ee;
      min-height: 66px;
    }

    .kv b {
      display: block;
      color: var(--ink-soft);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      margin-bottom: 4px;
    }

    .kv span {
      font-size: 14px;
      font-weight: 500;
      word-break: break-word;
    }

    .logs {
      margin-top: 10px;
      border-top: 1px solid var(--line);
      padding-top: 10px;
      max-height: 290px;
      overflow: auto;
    }

    .log-row {
      border: 1px solid #e7d8c4;
      border-radius: 10px;
      padding: 8px;
      margin-bottom: 8px;
      background: #fffcf6;
      font-size: 13px;
      line-height: 1.35;
    }

    .log-row.clickable {
      cursor: pointer;
    }

    .log-row.clickable:hover {
      border-color: #b9956f;
      background: #fff7e9;
    }

    .log-row.active {
      border-color: var(--brand);
      box-shadow: inset 0 0 0 1px rgba(181, 89, 42, 0.22);
      background: #fff2db;
    }

    .pill {
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 11px;
      background: #f4ece0;
      color: #6a4c2d;
      margin-right: 6px;
    }

    audio {
      width: 100%;
      margin-top: 10px;
      border-radius: 8px;
      background: #f2e5ce;
    }

    .debug-panel {
      margin-top: 12px;
      border-top: 1px solid var(--line);
      padding-top: 10px;
    }

    .debug-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .debug-copy-btn {
      border: 1px solid #b9956f;
      border-radius: 8px;
      background: #fff4df;
      color: #5f3916;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      padding: 6px 10px;
      cursor: pointer;
    }

    .debug-copy-btn:hover {
      background: #ffebc8;
    }

    .debug-events {
      margin-top: 8px;
      border: 1px solid #e7d8c4;
      border-radius: 10px;
      background: #fffcf6;
      max-height: 180px;
      overflow: auto;
      padding: 8px;
    }

    .debug-event-row {
      margin-bottom: 7px;
      font-size: 12px;
      line-height: 1.35;
      color: #34465f;
      word-break: break-word;
    }

    .debug-event-row:last-child {
      margin-bottom: 0;
    }

    .debug-event-row b {
      color: #7e3612;
    }

    .debug-event-row.error b {
      color: #b12c2c;
    }

    .debug-empty {
      color: #607084;
      font-size: 12px;
    }

    @media (max-width: 1120px) {
      .grid {
        grid-template-columns: 1fr;
      }
      .card {
        min-height: 0;
      }
    }

    @media (max-width: 560px) {
      .scenario-grid {
        grid-template-columns: 1fr;
      }
      .summary-grid {
        grid-template-columns: 1fr;
      }
    }
  </style>
</head>
<body>
  <div class="shell">
    <section class="hero">
      <h1>Jaipur Builder Voice Agent Demo</h1>
      <p class="subhead">
        Browser-only GPT Realtime Mini demo. The human always speaks as the customer, the AI only speaks as the agent. Use headphones to reduce echo loops and keep turns clean.
      </p>
    </section>

    <main class="grid">
      <section class="card">
        <h2>Scenario Control</h2>
        <p class="mini-label">4 Quick Demo Buttons</p>
        <div id="scenario-grid" class="scenario-grid"></div>
      </section>

      <section class="card">
        <h2>Live Call Console</h2>
        <div class="control-row">
          <button id="start-btn" class="control start">Start Voice Demo</button>
          <button id="stop-btn" class="control stop" disabled>Stop</button>
          <button id="new-call-btn" class="control new-call" disabled>New Call</button>
        </div>
        <div class="status"><span id="live-dot" class="dot"></span> <span id="status-text">Idle</span></div>
        <p id="scenario-hint" class="mini-label">Select a scenario. AI gives one greeting, then waits for the human customer.</p>
        <div id="transcript" class="transcript"></div>
        <audio id="remote-audio" autoplay></audio>
        <div class="debug-panel">
          <div class="debug-toolbar">
            <p class="mini-label" style="margin:0;">Local Debug Timeline</p>
            <button id="copy-debug-btn" class="debug-copy-btn" type="button">Copy Debug JSON</button>
          </div>
          <div id="debug-events" class="debug-events"></div>
        </div>
      </section>

      <section class="card">
        <h2>Structured Output</h2>
        <p class="mini-label">Lead Extraction Snapshot</p>
        <div id="summary-grid" class="summary-grid"></div>
        <div id="logs" class="logs"></div>
      </section>
    </main>
  </div>

  <script>
    const PHASES = Object.freeze({
      IDLE: 'idle',
      STARTING: 'starting',
      LIVE: 'live',
      STOPPED_UNSAVED: 'stopped_unsaved',
      SAVING: 'saving'
    });

    const TURN_STATES = Object.freeze({
      AWAITING_INITIAL_GREETING: 'awaiting_initial_greeting',
      AWAITING_USER_SPEECH: 'awaiting_user_speech',
      ASSISTANT_RESPONDING: 'assistant_responding',
      CALL_ENDED: 'call_ended'
    });

    const DEBUG_MAX_EVENTS = 400;
    const HIGH_FREQUENCY_EVENT_SAMPLE = 25;
    const PLAYBACK_GATE_RELEASE_MS = 2200;
    const ASSISTANT_IDLE_FORCE_RELEASE_MS = 6000;
    const ASSISTANT_GATE_WATCHDOG_INTERVAL_MS = 800;
    const MIN_USER_TRANSCRIPT_CHARS = 8;
    const MIN_USER_TRANSCRIPT_WORDS = 2;
    const RUNAWAY_CANCEL_DEBOUNCE_MS = 900;

    const state = {
      scenarios: [],
      selectedScenarioId: null,
      transcriptTurns: [],
      callId: null,
      callScenarioId: null,
      callAgentMode: null,
      startedAt: null,
      pendingFinalization: null,
      phase: PHASES.IDLE,
      pc: null,
      dc: null,
      micStream: null,
      lastTurnKey: null,
      initialGreetingSent: false,
      turnState: TURN_STATES.CALL_ENDED,
      pendingAssistantReason: null,
      assistantTurnSeq: 0,
      lastAcceptedUserTurnAt: 0,
      lastRunawayCancelAt: 0,
      assistantAudioGateReasons: new Set(),
      assistantAudioGateMeta: new Map(),
      assistantPlaybackGateTimeoutId: null,
      assistantIdleWatchdogId: null,
      lastAssistantAudioSignalAt: 0,
      lastMicEnabledState: null,
      realtimeDeltaEventCount: 0,
      debugEvents: [],
      debugSeq: 0,
      recentAssistantUtterances: [],
      logRows: [],
      selectedLogCallId: null
    };

    const ECHO_WINDOW_MS = 1800;
    const MIN_ECHO_TEXT_LENGTH = 12;

    const transcriptEl = document.getElementById('transcript');
    const scenarioGridEl = document.getElementById('scenario-grid');
    const statusTextEl = document.getElementById('status-text');
    const liveDotEl = document.getElementById('live-dot');
    const summaryGridEl = document.getElementById('summary-grid');
    const logsEl = document.getElementById('logs');
    const startBtn = document.getElementById('start-btn');
    const stopBtn = document.getElementById('stop-btn');
    const newCallBtn = document.getElementById('new-call-btn');
    const scenarioHintEl = document.getElementById('scenario-hint');
    const remoteAudioEl = document.getElementById('remote-audio');
    const debugEventsEl = document.getElementById('debug-events');
    const copyDebugBtn = document.getElementById('copy-debug-btn');

    function setStatus(text, isLive) {
      statusTextEl.textContent = text;
      if (isLive) {
        liveDotEl.classList.add('live');
      } else {
        liveDotEl.classList.remove('live');
      }
    }

    function escapeHtml(value) {
      return String(value || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
    }

    function currentDebugCallId() {
      return state.callId || state.pendingFinalization?.callId || null;
    }

    function sanitizeDebugDetails(value, depth = 0) {
      if (value === null || value === undefined) {
        return null;
      }
      if (depth > 2) {
        return '[max-depth]';
      }
      if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed.length > 220 ? trimmed.slice(0, 220) + '...' : trimmed;
      }
      if (typeof value === 'number' || typeof value === 'boolean') {
        return value;
      }
      if (Array.isArray(value)) {
        return value.slice(0, 8).map((item) => sanitizeDebugDetails(item, depth + 1));
      }
      if (typeof value === 'object') {
        const out = {};
        let index = 0;
        for (const [key, innerValue] of Object.entries(value)) {
          if (index >= 10) {
            out.__truncated__ = true;
            break;
          }
          out[key] = sanitizeDebugDetails(innerValue, depth + 1);
          index += 1;
        }
        return out;
      }
      return String(value);
    }

    function summarizeDebugDetails(details) {
      if (!details) {
        return '';
      }
      const text = JSON.stringify(details);
      if (!text) {
        return '';
      }
      return text.length > 220 ? text.slice(0, 220) + '...' : text;
    }

    function renderDebugEvents() {
      if (!debugEventsEl) {
        return;
      }

      if (!state.debugEvents.length) {
        debugEventsEl.innerHTML = '<div class="debug-empty">No debug events yet.</div>';
        return;
      }

      debugEventsEl.innerHTML = state.debugEvents
        .slice(-80)
        .reverse()
        .map((event) => {
          const timeText = event.ts ? new Date(event.ts).toLocaleTimeString() : '-';
          const detailText = summarizeDebugDetails(event.details);
          const className = event.level === 'error' ? 'debug-event-row error' : 'debug-event-row';
          return '<div class="' + className + '">' +
            '<b>[' + escapeHtml(timeText) + '] ' + escapeHtml(event.type) + '</b>' +
            (detailText ? '<div>' + escapeHtml(detailText) + '</div>' : '') +
            '</div>';
        })
        .join('');
    }

    function pushDebugEvent(type, details, options = {}) {
      const entry = {
        seq: state.debugSeq + 1,
        ts: new Date().toISOString(),
        type: String(type || 'unknown'),
        category: String(options.category || 'lifecycle'),
        level: String(options.level || 'info'),
        phase: state.phase,
        call_id: options.callId || currentDebugCallId(),
        details: sanitizeDebugDetails(details)
      };

      state.debugSeq = entry.seq;
      state.debugEvents.push(entry);

      if (state.debugEvents.length > DEBUG_MAX_EVENTS) {
        state.debugEvents = state.debugEvents.slice(-DEBUG_MAX_EVENTS);
      }

      renderDebugEvents();
    }

    function setTurnState(nextState, reason) {
      const current = state.turnState;
      if (!nextState || current === nextState) {
        return;
      }
      state.turnState = nextState;
      pushDebugEvent(
        'turn.state_changed',
        {
          from: current,
          to: nextState,
          reason: reason || null,
          assistant_turn_seq: state.assistantTurnSeq
        },
        { category: 'turns' }
      );
    }

    function isSubstantiveUserTranscript(text) {
      const clean = String(text || '').trim();
      if (!clean) {
        return false;
      }
      const words = clean.split(/\s+/).filter(Boolean);
      return clean.length >= MIN_USER_TRANSCRIPT_CHARS || words.length >= MIN_USER_TRANSCRIPT_WORDS;
    }

    function hasAssistantRoleplayMarker(text) {
      const value = String(text || '').toLowerCase();
      if (!value) {
        return false;
      }
      return /\b(customer|caller|user)\s*[:\-]/i.test(value);
    }

    function requestAssistantResponse(reason) {
      if (!state.dc || state.dc.readyState !== 'open') {
        pushDebugEvent(
          'response.create.skipped_channel_closed',
          { reason, turn_state: state.turnState },
          { category: 'turns', level: 'error' }
        );
        return false;
      }

      state.assistantTurnSeq += 1;
      state.pendingAssistantReason = reason || 'unknown';
      setTurnState(TURN_STATES.ASSISTANT_RESPONDING, reason || 'assistant_response_request');

      try {
        state.dc.send(
          JSON.stringify({
            type: 'response.create',
            response: {}
          })
        );
        pushDebugEvent(
          'response.create.sent',
          {
            reason: state.pendingAssistantReason,
            assistant_turn_seq: state.assistantTurnSeq
          },
          { category: 'turns' }
        );
        return true;
      } catch (error) {
        pushDebugEvent(
          'response.create.failed',
          {
            reason: state.pendingAssistantReason,
            message: String(error?.message || error)
          },
          { category: 'turns', level: 'error' }
        );
        state.pendingAssistantReason = null;
        setTurnState(TURN_STATES.AWAITING_USER_SPEECH, 'response_create_failed');
        return false;
      }
    }

    function ensureUserTurnMicReady(source) {
      if (state.turnState !== TURN_STATES.AWAITING_USER_SPEECH) {
        return;
      }
      clearMicGates('forced_unmute_turn_wait:' + String(source || 'unknown'));
    }

    function blockRunawayAssistant(eventType, reason, details) {
      if (state.turnState !== TURN_STATES.AWAITING_USER_SPEECH) {
        return false;
      }

      const now = Date.now();
      if (now - state.lastRunawayCancelAt < RUNAWAY_CANCEL_DEBOUNCE_MS) {
        return true;
      }
      state.lastRunawayCancelAt = now;

      if (state.dc && state.dc.readyState === 'open') {
        try {
          state.dc.send(JSON.stringify({ type: 'response.cancel' }));
        } catch {}
      }

      state.pendingAssistantReason = null;
      stopMicGate('assistant_audio_stream', 'runaway_blocked');
      stopMicGate('assistant_audio_playback', 'runaway_blocked');
      ensureUserTurnMicReady('runaway_blocked');

      pushDebugEvent(
        reason === 'roleplay_marker' ? 'assistant.roleplay_blocked' : 'assistant.runaway_blocked',
        {
          event_type: eventType,
          reason,
          turn_state: state.turnState,
          assistant_turn_seq: state.assistantTurnSeq,
          ...details
        },
        { category: 'turns', level: 'warn' }
      );

      return true;
    }

    function activeScenario() {
      return state.scenarios.find((item) => item.id === state.selectedScenarioId) || null;
    }

    function getCallExternalId(row) {
      const raw = row?.exotel_call_id || row?.call_id || row?.id || null;
      if (!raw) {
        return null;
      }
      return String(raw).trim() || null;
    }

    function findLogByCallId(callId) {
      if (!callId) {
        return null;
      }
      return state.logRows.find((row) => getCallExternalId(row) === callId) || null;
    }

    function isScenarioLocked() {
      return state.phase === PHASES.STARTING || state.phase === PHASES.LIVE || state.phase === PHASES.SAVING;
    }

    function setPhase(nextPhase) {
      const previousPhase = state.phase;
      state.phase = nextPhase;
      renderControls();
      renderScenarios();
      if (previousPhase !== nextPhase) {
        pushDebugEvent(
          'phase.changed',
          { from: previousPhase, to: nextPhase },
          { category: 'lifecycle' }
        );
      }
    }

    function renderControls() {
      const scenario = activeScenario();
      const hasViewState =
        Boolean(state.selectedLogCallId) ||
        Boolean(state.pendingFinalization) ||
        state.transcriptTurns.length > 0;

      startBtn.disabled = !(state.phase === PHASES.IDLE && Boolean(scenario));
      stopBtn.disabled = state.phase !== PHASES.LIVE;
      newCallBtn.disabled = !(
        state.phase === PHASES.STOPPED_UNSAVED ||
        (state.phase === PHASES.IDLE && hasViewState)
      );
    }

    function normalizeEchoText(value) {
      return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function pruneRecentAssistantUtterances() {
      const cutoff = Date.now() - ECHO_WINDOW_MS;
      state.recentAssistantUtterances = state.recentAssistantUtterances.filter((item) => item.ts >= cutoff);
    }

    function rememberAssistantUtterance(text) {
      const normalized = normalizeEchoText(text);
      if (!normalized) {
        return;
      }

      state.recentAssistantUtterances.push({
        normalized,
        ts: Date.now()
      });
      pruneRecentAssistantUtterances();

      if (state.recentAssistantUtterances.length > 8) {
        state.recentAssistantUtterances = state.recentAssistantUtterances.slice(-8);
      }
    }

    function isLikelyEchoedAssistantSpeech(text) {
      const normalized = normalizeEchoText(text);
      if (!normalized || normalized.length < MIN_ECHO_TEXT_LENGTH) {
        return false;
      }

      pruneRecentAssistantUtterances();
      return state.recentAssistantUtterances.some((item) => {
        return (
          item.normalized === normalized ||
          item.normalized.includes(normalized) ||
          normalized.includes(item.normalized)
        );
      });
    }

    function normalizeTranscriptTurns(turns) {
      if (!Array.isArray(turns)) {
        return [];
      }

      return turns
        .map((turn) => {
          const roleRaw = String(turn?.role || '').toLowerCase();
          const role = roleRaw === 'assistant' || roleRaw === 'user' ? roleRaw : 'system';
          const text = String(turn?.text || turn?.transcript || '').trim();
          if (!text) {
            return null;
          }
          return {
            role,
            text,
            ts: turn?.ts || null
          };
        })
        .filter(Boolean);
    }

    function parseTranscriptText(text) {
      const raw = String(text || '').trim();
      if (!raw) {
        return [];
      }

      return raw
        .split('\\n')
        .map((line) => String(line || '').trim())
        .filter(Boolean)
        .map((line) => {
          const parsed = line.match(/^\[(user|assistant|system)\]\s*(.+)$/i);
          if (parsed) {
            return {
              role: parsed[1].toLowerCase(),
              text: parsed[2].trim(),
              ts: null
            };
          }
          return {
            role: 'system',
            text: line,
            ts: null
          };
        });
    }

    function transcriptTurnsForRow(row) {
      if (!row) {
        return [];
      }

      if (Array.isArray(row.transcript_turns)) {
        return normalizeTranscriptTurns(row.transcript_turns);
      }

      if (typeof row.transcript_turns === 'string' && row.transcript_turns.trim()) {
        try {
          const parsed = JSON.parse(row.transcript_turns);
          if (Array.isArray(parsed)) {
            return normalizeTranscriptTurns(parsed);
          }
        } catch {}
      }

      return parseTranscriptText(row.transcript);
    }

    function displayedTranscriptTurns() {
      if (state.selectedLogCallId) {
        const row = findLogByCallId(state.selectedLogCallId);
        return transcriptTurnsForRow(row);
      }
      return normalizeTranscriptTurns(state.transcriptTurns);
    }

    function renderScenarios() {
      if (!state.scenarios.length) {
        scenarioGridEl.innerHTML = '<div class="turn system"><small>Info</small>No scenarios available.</div>';
        return;
      }

      const locked = isScenarioLocked();
      scenarioGridEl.innerHTML = state.scenarios
        .map((scenario) => {
          const active = scenario.id === state.selectedScenarioId ? 'active' : '';
          const disabledAttr = locked ? ' disabled' : '';
          return '<button class="scenario-btn ' + active + '" data-scenario-id="' + scenario.id + '"' + disabledAttr + '>' +
            '<span class="scenario-title">' + escapeHtml(scenario.label) + '</span>' +
            '<span class="scenario-meta">' +
            escapeHtml(scenario.agent_mode.replace('_', ' ')) + ' • ' +
            escapeHtml(scenario.property_type) + ' • ' +
            escapeHtml(scenario.direction) +
            '</span>' +
            '</button>';
        })
        .join('');

      for (const button of scenarioGridEl.querySelectorAll('.scenario-btn')) {
        button.addEventListener('click', () => {
          if (isScenarioLocked()) {
            return;
          }
          state.selectedScenarioId = button.getAttribute('data-scenario-id');
          renderScenarios();
          renderControls();
        });
      }

      const scenario = activeScenario();
      if (scenario) {
        scenarioHintEl.textContent = 'Selected: ' + scenario.label + ' • Goal: ' + scenario.goal + ' • Human speaks as customer.';
      } else {
        scenarioHintEl.textContent = 'Select a scenario. AI gives one greeting, then waits for the human customer.';
      }
    }

    function addTurn(role, text) {
      if (state.phase !== PHASES.STARTING && state.phase !== PHASES.LIVE) {
        return;
      }

      const clean = String(text || '').trim();
      if (!clean) {
        return;
      }

      const turnKey = role + '::' + clean.toLowerCase();
      if (state.lastTurnKey === turnKey) {
        return;
      }
      state.lastTurnKey = turnKey;
      if (role === 'assistant') {
        rememberAssistantUtterance(clean);
      }

      state.transcriptTurns.push({
        role,
        text: clean,
        ts: new Date().toISOString()
      });

      if (state.transcriptTurns.length > 120) {
        state.transcriptTurns = state.transcriptTurns.slice(-120);
      }
      renderTranscript();
      renderControls();
    }

    function renderTranscript() {
      const turns = displayedTranscriptTurns();
      if (!turns.length) {
        if (state.selectedLogCallId) {
          transcriptEl.innerHTML = '<div class="turn system"><small>Status</small>No transcript stored for the selected call.</div>';
        } else {
          transcriptEl.innerHTML = '<div class="turn system"><small>Status</small>Waiting for live customer and agent transcript...</div>';
        }
        return;
      }

      transcriptEl.innerHTML = turns
        .map((turn) => {
          const role = turn.role === 'assistant' || turn.role === 'user' ? turn.role : 'system';
          return '<div class="turn ' + escapeHtml(role) + '">' +
            '<small>' + escapeHtml(role) + '</small>' +
            escapeHtml(turn.text) +
            '</div>';
        })
        .join('');
      transcriptEl.scrollTop = transcriptEl.scrollHeight;
    }

    function collectAssistantTextFromContent(contentArray) {
      if (!Array.isArray(contentArray)) {
        return [];
      }
      const lines = [];
      for (const part of contentArray) {
        if (part && typeof part.transcript === 'string' && part.transcript.trim()) {
          lines.push(part.transcript.trim());
        } else if (part && typeof part.text === 'string' && part.text.trim()) {
          lines.push(part.text.trim());
        }
      }
      return lines;
    }

    function renderStructuredExtraction(structuredData) {
      const data = structuredData || {};
      const entries = [
        ['Customer', data.customer_name || '-'],
        ['Intent', data.intent || '-'],
        ['Property', data.property_type || '-'],
        ['Budget', data.budget_range || '-'],
        ['Timeline', data.timeline || '-'],
        ['Next Action', data.next_action || '-'],
        ['Preferred Location', data.preferred_location || '-'],
        ['Project Match', data.property_match ? data.property_match.project_name + ' (' + data.property_match.fit + ')' : '-']
      ];

      summaryGridEl.innerHTML = entries
        .map((entry) => {
          return '<div class="kv"><b>' + escapeHtml(entry[0]) + '</b><span>' + escapeHtml(entry[1]) + '</span></div>';
        })
        .join('');
    }

    function selectLogByCallId(callId) {
      if (!callId || state.phase !== PHASES.IDLE) {
        return;
      }
      const row = findLogByCallId(callId);
      if (!row) {
        return;
      }
      state.selectedLogCallId = callId;
      renderStructuredExtraction(row.structured_data || null);
      renderTranscript();
      renderLogs(state.logRows);
      setStatus('Viewing saved call log', false);
      renderControls();
    }

    function renderLogs(rows) {
      if (!rows.length) {
        logsEl.innerHTML = '<div class="log-row">No demo calls saved yet.</div>';
        return;
      }

      const isClickable = state.phase === PHASES.IDLE;
      logsEl.innerHTML = rows
        .map((row) => {
          const callId = getCallExternalId(row);
          const created = row.created_at ? new Date(row.created_at).toLocaleString() : '-';
          const clickableClass = isClickable && callId ? ' clickable' : '';
          const selectedClass = state.selectedLogCallId && callId === state.selectedLogCallId ? ' active' : '';
          const idAttr = callId ? ' data-call-id="' + escapeHtml(callId) + '"' : '';
          return '<div class="log-row' + clickableClass + selectedClass + '"' + idAttr + '>' +
            '<div><span class="pill">' + escapeHtml(row.scenario_id || 'scenario') + '</span>' +
            '<span class="pill">' + escapeHtml(row.agent_mode || 'mode') + '</span>' +
            '<span class="pill">' + escapeHtml(row.outcome || 'other') + '</span></div>' +
            '<div><b>' + escapeHtml(row.summary || 'No summary') + '</b></div>' +
            '<div style="color:#5e6e83;">' + escapeHtml(created) + '</div>' +
            '</div>';
        })
        .join('');

      if (isClickable) {
        for (const rowEl of logsEl.querySelectorAll('.log-row[data-call-id]')) {
          rowEl.addEventListener('click', () => {
            selectLogByCallId(rowEl.getAttribute('data-call-id'));
          });
        }
      }
    }

    function hasSubstantiveTranscript(turns) {
      return normalizeTranscriptTurns(turns).some((turn) => turn.role === 'assistant' || turn.role === 'user');
    }

    function clearForNextCall() {
      state.callId = null;
      state.callScenarioId = null;
      state.callAgentMode = null;
      state.startedAt = null;
      state.pendingFinalization = null;
      state.transcriptTurns = [];
      state.lastTurnKey = null;
      state.selectedLogCallId = null;
      state.initialGreetingSent = false;
      state.pendingAssistantReason = null;
      state.assistantTurnSeq = 0;
      state.lastAcceptedUserTurnAt = 0;
      state.lastRunawayCancelAt = 0;
      setTurnState(TURN_STATES.CALL_ENDED, 'reset_for_new_call');
      clearMicGates('reset_for_new_call');
      state.recentAssistantUtterances = [];
      renderStructuredExtraction(null);
      renderTranscript();
      renderLogs(state.logRows);
      renderControls();
      pushDebugEvent('call.reset_for_new_call', null, { category: 'lifecycle' });
    }

    async function loadScenarios() {
      const res = await fetch('/api/scenarios');
      if (!res.ok) {
        throw new Error('Unable to load scenarios');
      }
      const data = await res.json();
      state.scenarios = Array.isArray(data) ? data : [];
      if (!state.selectedScenarioId && state.scenarios[0]) {
        state.selectedScenarioId = state.scenarios[0].id;
      }
      renderScenarios();
      renderControls();
      pushDebugEvent(
        'scenarios.loaded',
        { count: state.scenarios.length, selected_scenario_id: state.selectedScenarioId },
        { category: 'lifecycle' }
      );
    }

    function parseRealtimeEvent(raw) {
      try {
        return JSON.parse(raw);
      } catch {
        const rawText = String(raw || '');
        pushDebugEvent(
          'realtime.parse_failed',
          { preview: rawText.slice(0, 120) },
          { category: 'realtime', level: 'error' }
        );
        return null;
      }
    }

    function setMicTrackEnabled(enabled, source = 'gate_refresh') {
      if (!state.micStream) {
        return;
      }
      for (const track of state.micStream.getAudioTracks()) {
        track.enabled = enabled;
      }
      if (state.lastMicEnabledState !== enabled) {
        state.lastMicEnabledState = enabled;
        pushDebugEvent(
          'mic.track_state',
          {
            enabled,
            source,
            active_gate_reasons: Array.from(state.assistantAudioGateReasons)
          },
          { category: 'gates' }
        );
      }
    }

    function refreshMicGate(source = 'gate_refresh') {
      const isAssistantSpeaking = state.assistantAudioGateReasons.size > 0;
      setMicTrackEnabled(!isAssistantSpeaking, source);
    }

    function clearPlaybackGateTimeout() {
      if (state.assistantPlaybackGateTimeoutId !== null) {
        clearTimeout(state.assistantPlaybackGateTimeoutId);
        state.assistantPlaybackGateTimeoutId = null;
      }
    }

    function schedulePlaybackGateTimeout() {
      clearPlaybackGateTimeout();
      state.assistantPlaybackGateTimeoutId = setTimeout(() => {
        state.assistantPlaybackGateTimeoutId = null;
        if (!state.assistantAudioGateReasons.has('assistant_audio_playback')) {
          return;
        }
        const idleForMs = Date.now() - state.lastAssistantAudioSignalAt;
        if (idleForMs < PLAYBACK_GATE_RELEASE_MS) {
          schedulePlaybackGateTimeout();
          return;
        }
        stopMicGate('assistant_audio_playback', 'timeout_auto_release');
      }, PLAYBACK_GATE_RELEASE_MS);
    }

    function markAssistantAudioSignal(source) {
      state.lastAssistantAudioSignalAt = Date.now();
      if (state.assistantAudioGateReasons.has('assistant_audio_playback')) {
        schedulePlaybackGateTimeout();
      }
    }

    function startAssistantGateWatchdog() {
      if (state.assistantIdleWatchdogId !== null) {
        return;
      }
      state.assistantIdleWatchdogId = setInterval(() => {
        if (state.phase !== PHASES.LIVE && state.phase !== PHASES.STARTING) {
          return;
        }
        if (!state.assistantAudioGateReasons.size || !state.lastAssistantAudioSignalAt) {
          return;
        }
        const idleForMs = Date.now() - state.lastAssistantAudioSignalAt;
        if (idleForMs < ASSISTANT_IDLE_FORCE_RELEASE_MS) {
          return;
        }
        clearMicGates('idle_force_release');
      }, ASSISTANT_GATE_WATCHDOG_INTERVAL_MS);
      pushDebugEvent(
        'gate.watchdog_started',
        {
          interval_ms: ASSISTANT_GATE_WATCHDOG_INTERVAL_MS,
          idle_force_release_ms: ASSISTANT_IDLE_FORCE_RELEASE_MS
        },
        { category: 'gates' }
      );
    }

    function stopAssistantGateWatchdog(source = 'manual') {
      if (state.assistantIdleWatchdogId === null) {
        return;
      }
      clearInterval(state.assistantIdleWatchdogId);
      state.assistantIdleWatchdogId = null;
      pushDebugEvent('gate.watchdog_stopped', { source }, { category: 'gates' });
    }

    function startMicGate(reason, source = 'event') {
      if (!reason) {
        return;
      }
      const hadReason = state.assistantAudioGateReasons.has(reason);
      state.assistantAudioGateReasons.add(reason);
      if (!hadReason) {
        state.assistantAudioGateMeta.set(reason, {
          started_at: new Date().toISOString(),
          started_ts: Date.now(),
          source
        });
        pushDebugEvent(
          'gate.add',
          {
            reason,
            source,
            active_gate_reasons: Array.from(state.assistantAudioGateReasons)
          },
          { category: 'gates' }
        );
      }
      refreshMicGate('gate_add:' + reason);
    }

    function stopMicGate(reason, source = 'event') {
      if (!reason) {
        return;
      }
      const hadReason = state.assistantAudioGateReasons.has(reason);
      state.assistantAudioGateReasons.delete(reason);
      state.assistantAudioGateMeta.delete(reason);
      if (reason === 'assistant_audio_playback') {
        clearPlaybackGateTimeout();
      }
      if (hadReason) {
        const level = source === 'timeout_auto_release' ? 'warn' : 'info';
        pushDebugEvent(
          'gate.remove',
          {
            reason,
            source,
            active_gate_reasons: Array.from(state.assistantAudioGateReasons)
          },
          { category: 'gates', level }
        );
      }
      refreshMicGate('gate_remove:' + reason);
    }

    function clearMicGates(source = 'manual') {
      const clearedReasons = Array.from(state.assistantAudioGateReasons);
      state.assistantAudioGateReasons.clear();
      state.assistantAudioGateMeta.clear();
      clearPlaybackGateTimeout();
      if (clearedReasons.length) {
        pushDebugEvent(
          'gate.clear_all',
          { source, cleared_reasons: clearedReasons },
          { category: 'gates', level: source === 'idle_force_release' ? 'warn' : 'info' }
        );
      }
      refreshMicGate('gate_clear_all');
    }

    function maybeLogRealtimeEvent(event) {
      if (!event || !event.type) {
        return;
      }

      if (event.type === 'response.audio.delta' || event.type === 'response.output_audio.delta') {
        state.realtimeDeltaEventCount += 1;
        if (state.realtimeDeltaEventCount % HIGH_FREQUENCY_EVENT_SAMPLE === 0) {
          pushDebugEvent(
            'realtime.event.sample',
            {
              type: event.type,
              sampled_at_delta_count: state.realtimeDeltaEventCount
            },
            { category: 'realtime' }
          );
        }
        return;
      }

      const details = {
        type: event.type,
        turn_state: state.turnState,
        pending_assistant_reason: state.pendingAssistantReason || null
      };
      if (typeof event.transcript === 'string' && event.transcript.trim()) {
        details.transcript_preview = event.transcript.trim().slice(0, 120);
      }
      if (event.error?.message) {
        details.error_message = String(event.error.message);
      }

      const level = event.type === 'error' || event.type === 'response.failed' ? 'error' : 'info';
      pushDebugEvent('realtime.event', details, { category: 'realtime', level });
    }

    function consumeRealtimeEvent(event) {
      if (!event || !event.type) {
        return;
      }
      maybeLogRealtimeEvent(event);

      if (event.type === 'session.updated') {
        pushDebugEvent(
          'session.update.acknowledged',
          {
            turn_state: state.turnState
          },
          { category: 'realtime' }
        );
        return;
      }

      if (event.type === 'error') {
        const errorMessage = String(event.error?.message || '');
        if (errorMessage.toLowerCase().includes('session')) {
          pushDebugEvent(
            'realtime.config_error',
            { error_message: errorMessage.slice(0, 200) },
            { category: 'realtime', level: 'error' }
          );
        }
      }

      if (event.type === 'response.created') {
        if (state.turnState === TURN_STATES.AWAITING_USER_SPEECH && !state.pendingAssistantReason) {
          const responseId = event.response?.id || event.id || null;
          pushDebugEvent(
            'assistant.unexpected_response_created',
            {
              turn_state: state.turnState,
              assistant_turn_seq: state.assistantTurnSeq,
              response_id: responseId
            },
            { category: 'turns', level: 'warn' }
          );
          blockRunawayAssistant(event.type, 'unexpected_response_created', { response_id: responseId });
        }
        return;
      }

      if (event.type === 'response.audio.delta' || event.type === 'response.output_audio.delta') {
        if (blockRunawayAssistant(event.type, 'turn_locked')) {
          return;
        }
        markAssistantAudioSignal('assistant_audio_delta');
        startMicGate('assistant_audio_stream', 'realtime_audio_delta');
        return;
      }

      if (event.type === 'response.audio.done' || event.type === 'response.output_audio.done') {
        stopMicGate('assistant_audio_stream', 'realtime_audio_done');
        ensureUserTurnMicReady('audio_done');
        return;
      }

      if (event.type === 'response.cancelled' || event.type === 'response.failed') {
        stopMicGate('assistant_audio_stream', event.type);
        stopMicGate('assistant_audio_playback', event.type);
        state.pendingAssistantReason = null;
        setTurnState(TURN_STATES.AWAITING_USER_SPEECH, event.type);
        ensureUserTurnMicReady(event.type);
        return;
      }

      if (event.type === 'conversation.item.input_audio_transcription.completed' && event.transcript) {
        const transcript = String(event.transcript || '').trim();
        if (!transcript) {
          pushDebugEvent('user.turn_rejected', { reason: 'empty' }, { category: 'turns' });
          return;
        }
        if (isLikelyEchoedAssistantSpeech(event.transcript)) {
          pushDebugEvent(
            'transcript.echo_filtered',
            { transcript_preview: transcript.slice(0, 100) },
            { category: 'realtime' }
          );
          pushDebugEvent('user.turn_rejected', { reason: 'echo_filtered' }, { category: 'turns' });
          return;
        }

        if (!isSubstantiveUserTranscript(transcript)) {
          pushDebugEvent(
            'user.turn_rejected',
            { reason: 'too_short', transcript_preview: transcript.slice(0, 100) },
            { category: 'turns' }
          );
          return;
        }

        if (state.turnState !== TURN_STATES.AWAITING_USER_SPEECH) {
          pushDebugEvent(
            'user.turn_rejected',
            { reason: 'turn_locked', turn_state: state.turnState, transcript_preview: transcript.slice(0, 100) },
            { category: 'turns' }
          );
          return;
        }

        addTurn('user', transcript);
        state.lastAcceptedUserTurnAt = Date.now();
        pushDebugEvent(
          'user.turn_accepted',
          { transcript_preview: transcript.slice(0, 120) },
          { category: 'turns' }
        );
        requestAssistantResponse('after_user_transcript');
        return;
      }

      if ((event.type === 'response.audio_transcript.done' || event.type === 'response.output_audio_transcript.done') && event.transcript) {
        if (blockRunawayAssistant(event.type, 'turn_locked', { transcript_preview: String(event.transcript).slice(0, 100) })) {
          return;
        }
        if (hasAssistantRoleplayMarker(event.transcript)) {
          blockRunawayAssistant(event.type, 'roleplay_marker', { transcript_preview: String(event.transcript).slice(0, 100) });
          return;
        }
        addTurn('assistant', event.transcript);
        return;
      }

      if (event.type === 'response.text.done' && event.text) {
        if (blockRunawayAssistant(event.type, 'turn_locked', { text_preview: String(event.text).slice(0, 100) })) {
          return;
        }
        if (hasAssistantRoleplayMarker(event.text)) {
          blockRunawayAssistant(event.type, 'roleplay_marker', { text_preview: String(event.text).slice(0, 100) });
          return;
        }
        addTurn('assistant', event.text);
        return;
      }

      if (event.type === 'response.output_item.done' && event.item) {
        if (blockRunawayAssistant(event.type, 'turn_locked')) {
          return;
        }
        const lines = collectAssistantTextFromContent(event.item.content);
        for (const line of lines) {
          if (hasAssistantRoleplayMarker(line)) {
            blockRunawayAssistant(event.type, 'roleplay_marker', { line_preview: String(line).slice(0, 100) });
            return;
          }
          addTurn('assistant', line);
        }
        return;
      }

      if (event.type === 'response.done') {
        const lastAssistantReason = state.pendingAssistantReason;
        state.pendingAssistantReason = null;
        stopMicGate('assistant_audio_stream', 'response_done');
        stopMicGate('assistant_audio_playback', 'response_done');
        setTurnState(TURN_STATES.AWAITING_USER_SPEECH, 'response_done');
        ensureUserTurnMicReady('response_done');
        if (event.response && Array.isArray(event.response.output)) {
          for (const outputItem of event.response.output) {
            const lines = collectAssistantTextFromContent(outputItem.content);
            for (const line of lines) {
              if (!lastAssistantReason && state.turnState === TURN_STATES.AWAITING_USER_SPEECH) {
                blockRunawayAssistant(event.type, 'turn_locked', { line_preview: String(line).slice(0, 100) });
                return;
              }
              if (hasAssistantRoleplayMarker(line)) {
                blockRunawayAssistant(event.type, 'roleplay_marker', { line_preview: String(line).slice(0, 100) });
                return;
              }
              addTurn('assistant', line);
            }
          }
        }
      }
    }

    function sendRealtimeSessionUpdate() {
      if (!state.dc || state.dc.readyState !== 'open') {
        return false;
      }

      try {
        state.dc.send(
          JSON.stringify({
            type: 'session.update',
            session: {
              type: 'realtime',
              turn_detection: { type: 'server_vad' },
              input_audio_transcription: { model: 'gpt-4o-mini-transcribe' }
            }
          })
        );
        pushDebugEvent(
          'session.update.sent',
          {
            turn_detection: 'server_vad',
            transcription_model: 'gpt-4o-mini-transcribe'
          },
          { category: 'realtime' }
        );
        return true;
      } catch (error) {
        pushDebugEvent(
          'session.update.failed',
          { message: String(error?.message || error) },
          { category: 'realtime', level: 'error' }
        );
        return false;
      }
    }

    async function openRealtimeConnection(clientSecret, scenario) {
      pushDebugEvent(
        'realtime.connect.start',
        { scenario_id: scenario?.id || null, scenario_label: scenario?.label || null },
        { category: 'lifecycle' }
      );

      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      pushDebugEvent('realtime.connect.mic_granted', null, { category: 'lifecycle' });

      const pc = new RTCPeerConnection();
      state.pc = pc;
      state.micStream = micStream;
      clearMicGates('open_connection');
      startAssistantGateWatchdog();

      micStream.getTracks().forEach((track) => pc.addTrack(track, micStream));

      pc.ontrack = (event) => {
        const stream = event.streams && event.streams[0];
        if (stream) {
          remoteAudioEl.srcObject = stream;
          pushDebugEvent('remote_audio.track_received', null, { category: 'realtime' });
        }
      };

      const dc = pc.createDataChannel('oai-events');
      state.dc = dc;

      remoteAudioEl.onplaying = () => {
        markAssistantAudioSignal('assistant_audio_playback');
        startMicGate('assistant_audio_playback', 'audio_element_playing');
        schedulePlaybackGateTimeout();
      };
      remoteAudioEl.onpause = () => {
        stopMicGate('assistant_audio_playback', 'audio_element_pause');
      };
      remoteAudioEl.onended = () => {
        stopMicGate('assistant_audio_playback', 'audio_element_end');
      };

      dc.addEventListener('open', () => {
        pushDebugEvent('data_channel.open', { label: 'oai-events' }, { category: 'realtime' });
        sendRealtimeSessionUpdate();
        addTurn('system', 'Realtime channel connected for ' + scenario.label + '.');
        if (!state.initialGreetingSent) {
          state.initialGreetingSent = true;
          setTurnState(TURN_STATES.AWAITING_INITIAL_GREETING, 'data_channel_open');
          requestAssistantResponse('initial_greeting');
        }
      });

      dc.addEventListener('message', (event) => {
        const parsed = parseRealtimeEvent(event.data);
        consumeRealtimeEvent(parsed);
      });
      dc.addEventListener('close', () => {
        pushDebugEvent('data_channel.close', null, { category: 'realtime' });
        setTurnState(TURN_STATES.CALL_ENDED, 'data_channel_close');
      });
      dc.addEventListener('error', (event) => {
        pushDebugEvent(
          'data_channel.error',
          { message: String(event?.message || 'unknown') },
          { category: 'realtime', level: 'error' }
        );
      });

      pc.onconnectionstatechange = () => {
        pushDebugEvent(
          'peer.connection_state',
          { connection_state: pc.connectionState },
          { category: 'realtime', level: pc.connectionState === 'failed' ? 'error' : 'info' }
        );
        if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
          setStatus('Connection ' + pc.connectionState, false);
        }
      };

      pushDebugEvent('realtime.connect.offer_create', null, { category: 'lifecycle' });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const sdpRes = await fetch('https://api.openai.com/v1/realtime/calls', {
        method: 'POST',
        body: offer.sdp,
        headers: {
          Authorization: 'Bearer ' + clientSecret,
          'Content-Type': 'application/sdp'
        }
      });

      if (!sdpRes.ok) {
        const errText = await sdpRes.text();
        pushDebugEvent(
          'realtime.connect.sdp_failed',
          { status: sdpRes.status, body_preview: errText.slice(0, 180) },
          { category: 'lifecycle', level: 'error' }
        );
        throw new Error('Realtime SDP failed: ' + errText.slice(0, 220));
      }

      const answer = await sdpRes.text();
      await pc.setRemoteDescription({ type: 'answer', sdp: answer });
      pushDebugEvent('realtime.connect.success', null, { category: 'lifecycle' });
    }

    async function cleanupRealtime() {
      pushDebugEvent('realtime.cleanup.start', null, { category: 'lifecycle' });
      stopAssistantGateWatchdog('cleanup');
      if (state.dc) {
        try {
          state.dc.close();
        } catch {}
      }
      if (state.pc) {
        try {
          state.pc.getSenders().forEach((sender) => {
            try {
              sender.track && sender.track.stop();
            } catch {}
          });
          state.pc.close();
        } catch {}
      }
      if (state.micStream) {
        for (const track of state.micStream.getTracks()) {
          track.stop();
        }
      }
      clearMicGates('cleanup');
      state.dc = null;
      state.pc = null;
      state.micStream = null;
      state.initialGreetingSent = false;
      state.pendingAssistantReason = null;
      state.recentAssistantUtterances = [];
      state.lastAssistantAudioSignalAt = 0;
      state.lastMicEnabledState = null;
      state.realtimeDeltaEventCount = 0;
      state.lastAcceptedUserTurnAt = 0;
      state.lastRunawayCancelAt = 0;
      setTurnState(TURN_STATES.CALL_ENDED, 'cleanup');
      remoteAudioEl.onplaying = null;
      remoteAudioEl.onpause = null;
      remoteAudioEl.onended = null;
      remoteAudioEl.srcObject = null;
      pushDebugEvent('realtime.cleanup.done', null, { category: 'lifecycle' });
    }

    async function refreshLogs() {
      const res = await fetch('/api/calls?source=browser&limit=20');
      if (!res.ok) {
        throw new Error('Unable to load call logs');
      }
      const rows = await res.json();
      state.logRows = Array.isArray(rows) ? rows : [];

      if (state.selectedLogCallId && !findLogByCallId(state.selectedLogCallId)) {
        state.selectedLogCallId = null;
      }

      renderLogs(state.logRows);
      pushDebugEvent('calls.loaded', { count: state.logRows.length }, { category: 'lifecycle' });
    }

    async function startDemoCall() {
      if (state.phase !== PHASES.IDLE) {
        return;
      }

      const scenario = activeScenario();
      if (!scenario) {
        setStatus('Choose a scenario first', false);
        pushDebugEvent('call.start_blocked_no_scenario', null, { category: 'lifecycle', level: 'error' });
        return;
      }

      state.selectedLogCallId = null;
      state.pendingFinalization = null;
      state.transcriptTurns = [];
      state.lastTurnKey = null;
      state.initialGreetingSent = false;
      state.pendingAssistantReason = null;
      state.assistantTurnSeq = 0;
      state.lastAcceptedUserTurnAt = 0;
      state.lastRunawayCancelAt = 0;
      state.recentAssistantUtterances = [];
      state.lastAssistantAudioSignalAt = 0;
      state.realtimeDeltaEventCount = 0;
      setTurnState(TURN_STATES.AWAITING_INITIAL_GREETING, 'call_start_requested');
      renderStructuredExtraction(null);
      renderTranscript();
      pushDebugEvent(
        'call.start_requested',
        { scenario_id: scenario.id, agent_mode: scenario.agent_mode },
        { category: 'lifecycle' }
      );

      setPhase(PHASES.STARTING);
      setStatus('Creating realtime session...', false);

      try {
        const res = await fetch('/api/realtime/session', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            scenario_id: scenario.id,
            agent_mode: scenario.agent_mode
          })
        });
        pushDebugEvent('session.create.response', { ok: res.ok, status: res.status }, { category: 'lifecycle' });

        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || 'Session create failed');
        }

        const payload = await res.json();
        if (!payload.client_secret || !payload.call_id) {
          throw new Error('Realtime session payload missing client_secret/call_id');
        }

        state.callId = payload.call_id;
        state.callScenarioId = scenario.id;
        state.callAgentMode = scenario.agent_mode;
        state.startedAt = new Date().toISOString();
        pushDebugEvent(
          'session.create.success',
          {
            call_id: state.callId,
            scenario_id: state.callScenarioId,
            agent_mode: state.callAgentMode
          },
          { category: 'lifecycle', callId: state.callId }
        );

        setStatus('Connecting audio...', false);
        await openRealtimeConnection(payload.client_secret, scenario);

        setPhase(PHASES.LIVE);
        setStatus('Live call in progress (human is customer)', true);
        pushDebugEvent('call.live', { call_id: state.callId }, { category: 'lifecycle', callId: state.callId });
      } catch (error) {
        pushDebugEvent(
          'call.start_failed',
          { message: String(error?.message || error) },
          { category: 'lifecycle', level: 'error' }
        );
        await cleanupRealtime();
        state.callId = null;
        state.callScenarioId = null;
        state.callAgentMode = null;
        state.startedAt = null;
        setPhase(PHASES.IDLE);
        setStatus(error.message || 'Unable to start call', false);
      }
    }

    async function stopDemoCall() {
      if (state.phase !== PHASES.LIVE) {
        return;
      }

      pushDebugEvent('call.stop_requested', { call_id: state.callId }, { category: 'lifecycle' });
      if (!state.callId) {
        await cleanupRealtime();
        clearForNextCall();
        setPhase(PHASES.IDLE);
        setStatus('Ready for demo', false);
        return;
      }

      const finalizeSnapshot = {
        callId: state.callId,
        scenarioId: state.callScenarioId,
        agentMode: state.callAgentMode,
        startedAt: state.startedAt,
        stoppedAt: new Date().toISOString(),
        transcriptTurns: state.transcriptTurns.slice()
      };

      setPhase(PHASES.STARTING);
      setStatus('Stopping live call...', false);
      await cleanupRealtime();

      state.pendingFinalization = finalizeSnapshot;
      state.callId = null;
      state.callScenarioId = null;
      state.callAgentMode = null;
      state.startedAt = null;

      setPhase(PHASES.STOPPED_UNSAVED);
      setStatus('Call stopped. Click New Call to save and reset.', false);
      pushDebugEvent('call.stopped_unsaved', { call_id: finalizeSnapshot.callId }, { category: 'lifecycle' });
    }

    async function saveAndResetForNewCall() {
      if (state.phase === PHASES.STARTING || state.phase === PHASES.LIVE || state.phase === PHASES.SAVING) {
        return;
      }

      const pending = state.pendingFinalization;
      if (!pending) {
        clearForNextCall();
        setPhase(PHASES.IDLE);
        setStatus('Ready for demo', false);
        return;
      }

      if (!hasSubstantiveTranscript(pending.transcriptTurns)) {
        clearForNextCall();
        setPhase(PHASES.IDLE);
        setStatus('No transcript captured. Ready for next call.', false);
        return;
      }

      setPhase(PHASES.SAVING);
      setStatus('Saving structured log...', false);
      pushDebugEvent(
        'call.finalize_requested',
        {
          call_id: pending.callId,
          scenario_id: pending.scenarioId,
          transcript_turn_count: pending.transcriptTurns.length
        },
        { category: 'lifecycle', callId: pending.callId }
      );

      try {
        const res = await fetch('/api/calls/' + encodeURIComponent(pending.callId) + '/finalize', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            scenario_id: pending.scenarioId,
            agent_mode: pending.agentMode,
            started_at: pending.startedAt,
            ended_at: pending.stoppedAt || new Date().toISOString(),
            transcript_turns: pending.transcriptTurns
          })
        });
        pushDebugEvent(
          'call.finalize_response',
          { call_id: pending.callId, ok: res.ok, status: res.status },
          { category: 'lifecycle', callId: pending.callId }
        );

        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || 'Finalize failed');
        }

        await refreshLogs();
        clearForNextCall();
        setPhase(PHASES.IDLE);
        setStatus('Call saved. Ready for next call.', false);
        pushDebugEvent('call.finalize_success', { call_id: pending.callId }, { category: 'lifecycle', callId: pending.callId });
      } catch (error) {
        pushDebugEvent(
          'call.finalize_failed',
          { call_id: pending.callId, message: String(error?.message || error) },
          { category: 'lifecycle', level: 'error', callId: pending.callId }
        );
        setPhase(PHASES.STOPPED_UNSAVED);
        setStatus((error.message || 'Failed saving call') + '. Click New Call to retry.', false);
      }
    }

    startBtn.addEventListener('click', () => {
      startDemoCall();
    });

    stopBtn.addEventListener('click', () => {
      stopDemoCall();
    });

    newCallBtn.addEventListener('click', () => {
      saveAndResetForNewCall();
    });

    copyDebugBtn.addEventListener('click', async () => {
      const payload = {
        exported_at: new Date().toISOString(),
        events: state.debugEvents
      };
      const serialized = JSON.stringify(payload, null, 2);
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(serialized);
          pushDebugEvent('debug.copy_json.success', { event_count: state.debugEvents.length }, { category: 'debug' });
          setStatus('Debug JSON copied to clipboard', false);
          return;
        }
        throw new Error('Clipboard API unavailable');
      } catch (error) {
        pushDebugEvent(
          'debug.copy_json.failed',
          { message: String(error?.message || error) },
          { category: 'debug', level: 'error' }
        );
        setStatus('Could not copy debug JSON in this browser', false);
      }
    });

    window.addEventListener('beforeunload', () => {
      cleanupRealtime();
    });

    async function init() {
      setPhase(PHASES.STARTING);
      setStatus('Loading scenarios...', false);
      renderTranscript();
      renderStructuredExtraction(null);
      renderDebugEvents();
      pushDebugEvent('app.init.start', null, { category: 'lifecycle' });
      try {
        await loadScenarios();
        await refreshLogs();
        setPhase(PHASES.IDLE);
        setStatus('Ready for demo', false);
        pushDebugEvent('app.init.ready', null, { category: 'lifecycle' });
      } catch (error) {
        setPhase(PHASES.IDLE);
        setStatus(error.message || 'Failed to initialize', false);
        pushDebugEvent(
          'app.init.failed',
          { message: String(error?.message || error) },
          { category: 'lifecycle', level: 'error' }
        );
      }
    }

    init();
  </script>
</body>
</html>`;
}
