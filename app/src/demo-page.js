export function renderDemoPage(options = {}) {
  const livekitDisableBrowserLocalSttFallback =
    options && Object.prototype.hasOwnProperty.call(options, 'livekitDisableBrowserLocalSttFallback')
      ? Boolean(options.livekitDisableBrowserLocalSttFallback)
      : true;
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

    .model-picker {
      margin-bottom: 12px;
    }

    .model-picker select {
      width: 100%;
      border: 1px solid #c8b79c;
      border-radius: 10px;
      padding: 10px;
      font: inherit;
      background: #fffaf0;
      color: var(--ink);
    }

    .model-note {
      margin-top: 6px;
      font-size: 12px;
      color: var(--ink-soft);
      line-height: 1.3;
      min-height: 30px;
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
        Browser voice demo with selectable runtime (OpenAI Realtime Mini or LiveKit + Sarvam bulbul:v3). The human always speaks as the customer, the AI only speaks as the agent.
      </p>
    </section>

    <main class="grid">
      <section class="card">
        <h2>Scenario Control</h2>
        <div class="model-picker">
          <p class="mini-label">Call Runtime</p>
          <select id="model-select"></select>
          <div id="model-note" class="model-note"></div>
        </div>
        <div id="sarvam-voice-picker" style="display:none">
          <p class="mini-label">TTS Model</p>
          <select id="sarvam-model-select"></select>
          <p class="mini-label">Voice</p>
          <select id="sarvam-voice-select"></select>
        </div>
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
    const BARGE_IN_CANCEL_COOLDOWN_MS = 500;
    const DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS = 2500;
    const LIVEKIT_DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS = 6000;
    const LIVEKIT_WORKER_TRANSCRIPT_WATCHDOG_MS = 12000;
    const LIVEKIT_WORKER_TRANSCRIPT_WATCHDOG_INITIAL_MS = 20000;
    const LIVEKIT_UPLINK_STATS_SAMPLE_MS = 1500;
    const LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK_DEFAULT = ${livekitDisableBrowserLocalSttFallback ? 'true' : 'false'};
    const ASSISTANT_ECHO_WINDOW_MS = 2200;
    const SHORT_TRANSCRIPT_MAX_CHARS = 8;
    const SHORT_TRANSCRIPT_MAX_TOKENS = 1;
    const TRANSCRIPT_SIMILARITY_BLOCK_THRESHOLD = 0.82;
    const LIVEKIT_AGENT_READY_TIMEOUT_MS_DEFAULT = 25000;
    const GREETING_ONLY_TOKENS = new Set([
      'hi',
      'hello',
      'hey',
      'namaste',
      'namaskar',
      'नमस्ते',
      'नमस्कार'
    ]);
    const LIVEKIT_RUNTIME_EVENT_EXACT = new Set([
      'livekit.stt.pipeline.ready',
      'livekit.stt.input_activity',
      'livekit.stt.no_transcript_watchdog.started',
      'livekit.stt.no_transcript_watchdog.cleared',
      'livekit.worker_transcript_watchdog.started',
      'livekit.worker_transcript_watchdog.timeout',
      'livekit.worker_transcript_watchdog.cleared',
      'livekit.uplink.stats.sample',
      'livekit.local_stt_fallback_enabled',
      'livekit.local_stt_fallback_blocked',
      'session.update.acknowledged'
    ]);
    const LIVEKIT_RUNTIME_EVENT_PREFIXES = ['livekit.stt.transcript.'];

    const state = {
      models: [],
      selectedModelId: null,
      scenarios: [],
      selectedScenarioId: null,
      transcriptTurns: [],
      callId: null,
      callScenarioId: null,
      callAgentMode: null,
      callModelId: null,
      callModelProvider: null,
      callRuntimeTransport: null,
      startedAt: null,
      pendingFinalization: null,
      phase: PHASES.IDLE,
      pc: null,
      dc: null,
      controlChannel: null,
      micStream: null,
      livekitRoom: null,
      speechRecognizer: null,
      livekitWorkerOwnsTurns: false,
      livekitBrowserLocalSttEnabled: false,
      livekitDisableBrowserLocalSttFallback: LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK_DEFAULT,
      livekitSttProvider: null,
      livekitDuplicateTranscriptCooldownMs: LIVEKIT_DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS,
      livekitWorkerTranscriptWatchdogTimer: null,
      livekitWorkerTranscriptWatchdogSeq: 0,
      livekitWorkerTranscriptWatchdogWindowId: null,
      livekitWorkerTranscriptWatchdogSource: null,
      livekitWorkerTranscriptWatchdogStartedAtMs: 0,
      livekitWorkerTranscriptLastAtMs: 0,
      livekitWorkerTranscriptLastEventType: null,
      livekitAwaitingUserSpeechSinceMs: 0,
      livekitUplinkStatsSamplerTimer: null,
      livekitUplinkStatsSamplerInFlight: false,
      livekitMicTrackCleanup: null,
      livekitLocalSttFallbackActive: false,
      livekitLocalSttFallbackReason: null,
      lastTurnKey: null,
      initialGreetingSent: false,
      turnState: TURN_STATES.CALL_ENDED,
      pendingAssistantReason: null,
      assistantTurnSeq: 0,
      responseSeq: 0,
      activeResponseId: null,
      activeResponseStartedAtMs: null,
      cancelInFlight: false,
      lastCancelAtMs: 0,
      lastAssistantTranscriptNormalized: '',
      lastAssistantTranscriptAtMs: 0,
      lastAcceptedUserTranscriptNormalized: '',
      lastAcceptedUserTranscriptAtMs: 0,
      queuedAssistantResponseReason: null,
      livekitAgentReadyTimer: null,
      livekitAgentReadyReceived: false,
      livekitExpectedRoomName: null,
      livekitFailureReason: null,
      realtimeDeltaEventCount: 0,
      debugEvents: [],
      debugSeq: 0,
      logRows: [],
      selectedLogCallId: null,
      sarvamTtsModel: 'bulbul:v3',
      sarvamVoiceGender: 'Male'
    };

    const transcriptEl = document.getElementById('transcript');
    const scenarioGridEl = document.getElementById('scenario-grid');
    const modelSelectEl = document.getElementById('model-select');
    const modelNoteEl = document.getElementById('model-note');
    const sarvamVoicePickerEl = document.getElementById('sarvam-voice-picker');
    const sarvamModelSelectEl = document.getElementById('sarvam-model-select');
    const sarvamVoiceSelectEl = document.getElementById('sarvam-voice-select');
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

    function isPersistableLivekitRuntimeEvent(entry) {
      if (!entry || !entry.type) {
        return false;
      }
      if (LIVEKIT_RUNTIME_EVENT_EXACT.has(entry.type)) {
        return true;
      }
      return LIVEKIT_RUNTIME_EVENT_PREFIXES.some((prefix) => String(entry.type).startsWith(prefix));
    }

    function collectLivekitRuntimeEventsForCall(callId) {
      if (!callId) {
        return [];
      }
      return state.debugEvents
        .filter((entry) => entry && entry.call_id === callId && isPersistableLivekitRuntimeEvent(entry))
        .slice(-800);
    }

    function clearLivekitAgentReadyTimer(resetReadyState = false) {
      if (state.livekitAgentReadyTimer) {
        clearTimeout(state.livekitAgentReadyTimer);
      }
      state.livekitAgentReadyTimer = null;
      if (resetReadyState) {
        state.livekitAgentReadyReceived = false;
        state.livekitExpectedRoomName = null;
      }
    }

    function clearLivekitWorkerTranscriptWatchdog(reason = null) {
      const windowId = state.livekitWorkerTranscriptWatchdogWindowId;
      const source = state.livekitWorkerTranscriptWatchdogSource;
      const activeForMs = state.livekitWorkerTranscriptWatchdogStartedAtMs > 0
        ? Date.now() - state.livekitWorkerTranscriptWatchdogStartedAtMs
        : null;
      if (state.livekitWorkerTranscriptWatchdogTimer) {
        clearTimeout(state.livekitWorkerTranscriptWatchdogTimer);
        state.livekitWorkerTranscriptWatchdogTimer = null;
        if (reason) {
          pushDebugEvent(
            'livekit.worker_transcript_watchdog.cleared',
            {
              reason,
              window_id: windowId,
              source: source || null,
              active_for_ms: activeForMs
            },
            { category: 'realtime' }
          );
        }
      }
      clearLivekitUplinkStatsSampler(reason ? 'watchdog_cleared:' + reason : null);
      state.livekitWorkerTranscriptWatchdogWindowId = null;
      state.livekitWorkerTranscriptWatchdogSource = null;
      state.livekitWorkerTranscriptWatchdogStartedAtMs = 0;
    }

    function shouldUseLivekitWorkerTranscriptWatchdog() {
      return (
        state.phase === PHASES.LIVE &&
        isLivekitWorkerTurnManaged() &&
        !state.livekitBrowserLocalSttEnabled
      );
    }

    function livekitWorkerTranscriptWatchdogTimeoutMs() {
      if (state.assistantTurnSeq <= 1) {
        return LIVEKIT_WORKER_TRANSCRIPT_WATCHDOG_INITIAL_MS;
      }
      return LIVEKIT_WORKER_TRANSCRIPT_WATCHDOG_MS;
    }

    function shouldSampleLivekitUplinkStats() {
      return (
        shouldUseLivekitWorkerTranscriptWatchdog() &&
        state.turnState === TURN_STATES.AWAITING_USER_SPEECH &&
        state.callModelProvider === 'livekit'
      );
    }

    function resolveLivekitPublisherPeerConnection() {
      const room = state.livekitRoom;
      if (!room || typeof room !== 'object') {
        return null;
      }
      const candidates = [
        room.engine?.pcManager?.publisher,
        room.engine?.pcManager?.publisher?.pc,
        room.engine?.pcManager?.publisher?.peerConnection,
        room.engine?._pcManager?.publisher,
        room.engine?.publisher?.pc,
        room.engine?.publisher?.peerConnection,
        room.pcManager?.publisher,
        room.pcManager?.publisher?.pc,
        room.pcManager?.publisher?.peerConnection
      ];
      for (const candidate of candidates) {
        if (candidate && typeof candidate.getStats === 'function') {
          return candidate;
        }
        if (candidate?.pc && typeof candidate.pc.getStats === 'function') {
          return candidate.pc;
        }
      }
      return null;
    }

    async function sampleLivekitUplinkStats(source = 'watchdog') {
      if (state.livekitUplinkStatsSamplerInFlight) {
        return;
      }
      if (!shouldSampleLivekitUplinkStats()) {
        return;
      }
      state.livekitUplinkStatsSamplerInFlight = true;
      try {
        const pc = resolveLivekitPublisherPeerConnection();
        if (!pc) {
          pushDebugEvent(
            'livekit.uplink.stats.unavailable',
            { source, reason: 'publisher_peer_connection_missing' },
            { category: 'realtime', level: 'warn' }
          );
          return;
        }
        const stats = await pc.getStats();
        let outboundAudio = null;
        let remoteInboundAudio = null;
        for (const report of stats.values()) {
          if (!report || typeof report !== 'object') {
            continue;
          }
          if (
            report.type === 'outbound-rtp' &&
            !report.isRemote &&
            (report.kind === 'audio' || report.mediaType === 'audio')
          ) {
            outboundAudio = report;
            continue;
          }
          if (
            report.type === 'remote-inbound-rtp' &&
            (report.kind === 'audio' || report.mediaType === 'audio')
          ) {
            remoteInboundAudio = report;
          }
        }
        pushDebugEvent(
          'livekit.uplink.stats.sample',
          {
            source,
            window_id: state.livekitWorkerTranscriptWatchdogWindowId || null,
            bytes_sent: outboundAudio?.bytesSent ?? null,
            packets_sent: outboundAudio?.packetsSent ?? null,
            retransmitted_packets_sent: outboundAudio?.retransmittedPacketsSent ?? null,
            round_trip_time: remoteInboundAudio?.roundTripTime ?? null,
            jitter: remoteInboundAudio?.jitter ?? null,
            timestamp: outboundAudio?.timestamp ?? null
          },
          { category: 'realtime' }
        );
      } catch (error) {
        pushDebugEvent(
          'livekit.uplink.stats.sample_failed',
          {
            source,
            message: String(error?.message || error)
          },
          { category: 'realtime', level: 'warn' }
        );
      } finally {
        state.livekitUplinkStatsSamplerInFlight = false;
      }
    }

    function ensureLivekitUplinkStatsSampler(source = 'watchdog') {
      if (!shouldSampleLivekitUplinkStats()) {
        clearLivekitUplinkStatsSampler(null);
        return;
      }
      if (state.livekitUplinkStatsSamplerTimer) {
        return;
      }
      pushDebugEvent(
        'livekit.uplink.stats.sampler_started',
        {
          source,
          interval_ms: LIVEKIT_UPLINK_STATS_SAMPLE_MS,
          window_id: state.livekitWorkerTranscriptWatchdogWindowId || null
        },
        { category: 'realtime' }
      );
      state.livekitUplinkStatsSamplerTimer = setInterval(() => {
        void sampleLivekitUplinkStats('interval');
      }, LIVEKIT_UPLINK_STATS_SAMPLE_MS);
      void sampleLivekitUplinkStats(source);
    }

    function clearLivekitUplinkStatsSampler(reason = null) {
      if (state.livekitUplinkStatsSamplerTimer) {
        clearInterval(state.livekitUplinkStatsSamplerTimer);
        state.livekitUplinkStatsSamplerTimer = null;
        if (reason) {
          pushDebugEvent(
            'livekit.uplink.stats.sampler_cleared',
            {
              reason,
              window_id: state.livekitWorkerTranscriptWatchdogWindowId || null
            },
            { category: 'realtime' }
          );
        }
      }
      state.livekitUplinkStatsSamplerInFlight = false;
    }

    function maybeStartLivekitLocalSttFallback(reason) {
      if (state.callModelProvider !== 'livekit') {
        return false;
      }
      if (state.livekitDisableBrowserLocalSttFallback) {
        pushDebugEvent(
          'livekit.local_stt_fallback_blocked',
          { reason: String(reason || 'worker_transcript_timeout') },
          { category: 'realtime', level: 'warn' }
        );
        return false;
      }
      if (state.speechRecognizer) {
        return false;
      }
      const fallbackReason = String(reason || 'worker_transcript_timeout');
      pushDebugEvent(
        'livekit.local_stt_fallback_enabled',
        { reason: fallbackReason },
        { category: 'realtime', level: 'warn' }
      );
      const started = startLocalSpeechRecognitionForLivekit('worker_fallback:' + fallbackReason);
      if (!started) {
        state.livekitLocalSttFallbackActive = false;
        state.livekitLocalSttFallbackReason = null;
        return false;
      }
      state.livekitLocalSttFallbackActive = true;
      state.livekitLocalSttFallbackReason = fallbackReason;
      return true;
    }

    function scheduleLivekitWorkerTranscriptWatchdog(source = 'unknown') {
      if (!shouldUseLivekitWorkerTranscriptWatchdog()) {
        return false;
      }
      clearLivekitWorkerTranscriptWatchdog(null);
      const timeoutMs = livekitWorkerTranscriptWatchdogTimeoutMs();
      state.livekitWorkerTranscriptWatchdogSeq += 1;
      const windowId = 'watchdog_' + state.livekitWorkerTranscriptWatchdogSeq;
      state.livekitWorkerTranscriptWatchdogWindowId = windowId;
      state.livekitWorkerTranscriptWatchdogSource = source;
      state.livekitWorkerTranscriptWatchdogStartedAtMs = Date.now();
      pushDebugEvent(
        'livekit.worker_transcript_watchdog.started',
        {
          source,
          timeout_ms: timeoutMs,
          window_id: windowId,
          turn_seq: state.assistantTurnSeq,
          awaiting_since_ms: state.livekitAwaitingUserSpeechSinceMs > 0
            ? Date.now() - state.livekitAwaitingUserSpeechSinceMs
            : null,
          last_worker_event_type: state.livekitWorkerTranscriptLastEventType || null
        },
        { category: 'realtime' }
      );
      ensureLivekitUplinkStatsSampler('watchdog_start');
      state.livekitWorkerTranscriptWatchdogTimer = setTimeout(() => {
        state.livekitWorkerTranscriptWatchdogTimer = null;
        if (!shouldUseLivekitWorkerTranscriptWatchdog()) {
          return;
        }
        if (state.turnState !== TURN_STATES.AWAITING_USER_SPEECH) {
          return;
        }
        if (state.livekitWorkerTranscriptWatchdogWindowId !== windowId) {
          return;
        }
        const elapsedSinceWorkerTranscriptMs = state.livekitWorkerTranscriptLastAtMs > 0
          ? Date.now() - state.livekitWorkerTranscriptLastAtMs
          : null;
        const awaitingElapsedMs = state.livekitAwaitingUserSpeechSinceMs > 0
          ? Date.now() - state.livekitAwaitingUserSpeechSinceMs
          : null;
        pushDebugEvent(
          'livekit.worker_transcript_watchdog.timeout',
          {
            source,
            timeout_ms: timeoutMs,
            window_id: windowId,
            awaiting_elapsed_ms: awaitingElapsedMs,
            elapsed_since_worker_transcript_ms: elapsedSinceWorkerTranscriptMs,
            last_worker_event_type: state.livekitWorkerTranscriptLastEventType || null
          },
          { category: 'realtime', level: 'warn' }
        );
        maybeStartLivekitLocalSttFallback('worker_transcript_timeout');
      }, timeoutMs);
      return true;
    }

    function noteWorkerTranscriptObserved(source = 'unknown', eventType = null) {
      state.livekitWorkerTranscriptLastAtMs = Date.now();
      state.livekitWorkerTranscriptLastEventType = String(eventType || source || 'unknown');
      if (state.livekitLocalSttFallbackActive && state.speechRecognizer) {
        pushDebugEvent(
          'livekit.local_stt_fallback_recovered',
          {
            source,
            reason: state.livekitLocalSttFallbackReason || 'worker_transcript_resumed'
          },
          { category: 'realtime' }
        );
        stopLocalSpeechRecognition();
        state.livekitLocalSttFallbackActive = false;
        state.livekitLocalSttFallbackReason = null;
      }
      if (state.turnState === TURN_STATES.AWAITING_USER_SPEECH) {
        scheduleLivekitWorkerTranscriptWatchdog('worker_transcript_observed:' + source);
      }
    }

    function classifyLivekitFailureReason(reason) {
      const normalized = String(reason || '').trim().toLowerCase();
      if (!normalized) {
        return null;
      }
      if (normalized === 'livekit_agent_unavailable_timeout') {
        return 'worker_not_joined';
      }
      if (normalized === 'livekit_disconnected') {
        return 'connection_disconnected';
      }
      if (normalized === 'livekit_worker_config_invalid') {
        return 'config_invalid_sarvam_voice';
      }
      if (normalized.includes('dispatch')) {
        return 'dispatch_failed';
      }
      return null;
    }

    function maybeSendInitialGreetingAfterLivekitReady(source = 'unknown') {
      if (state.callModelProvider !== 'livekit') {
        return false;
      }
      if (!state.livekitAgentReadyReceived || state.initialGreetingSent) {
        return false;
      }
      if (!state.controlChannel || state.controlChannel.readyState !== 'open') {
        pushDebugEvent(
          'livekit.initial_greeting_waiting_control_channel',
          { source },
          { category: 'turns' }
        );
        return false;
      }

      state.initialGreetingSent = true;
      setTurnState(TURN_STATES.AWAITING_INITIAL_GREETING, 'livekit_agent_ready');
      pushDebugEvent(
        'livekit.initial_greeting_dispatch',
        { source },
        { category: 'turns' }
      );
      return requestAssistantResponse('initial_greeting');
    }

    function markLivekitAgentReady(signal, details = null) {
      if (state.callModelProvider !== 'livekit') {
        return;
      }
      if (!state.livekitAgentReadyReceived) {
        state.livekitAgentReadyReceived = true;
        clearLivekitAgentReadyTimer(false);
        pushDebugEvent(
          'livekit.agent_ready',
          {
            signal: signal || 'unknown',
            room_name: state.livekitExpectedRoomName || null,
            details: details || null
          },
          { category: 'realtime' }
        );
      }
      maybeSendInitialGreetingAfterLivekitReady('agent_ready:' + String(signal || 'unknown'));
    }

    function scheduleLivekitAgentReadyTimeout(timeoutMs, roomName) {
      clearLivekitAgentReadyTimer(false);
      if (state.livekitAgentReadyReceived) {
        return;
      }
      const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0
        ? Math.max(1000, Math.floor(timeoutMs))
        : LIVEKIT_AGENT_READY_TIMEOUT_MS_DEFAULT;
      state.livekitExpectedRoomName = roomName || null;
      pushDebugEvent(
        'livekit.agent_ready_waiting',
        { timeout_ms: safeTimeoutMs, room_name: state.livekitExpectedRoomName },
        { category: 'realtime' }
      );
      state.livekitAgentReadyTimer = setTimeout(() => {
        state.livekitAgentReadyTimer = null;
        if (state.phase !== PHASES.LIVE || state.callModelProvider !== 'livekit' || state.livekitAgentReadyReceived) {
          return;
        }
        pushDebugEvent(
          'livekit.agent_unavailable',
          {
            timeout_ms: safeTimeoutMs,
            room_name: state.livekitExpectedRoomName,
            failure_reason: 'worker_not_joined'
          },
          { category: 'realtime', level: 'error' }
        );
        setStatus('LiveKit agent unavailable. Call stopped before assistant joined.', false);
        Promise.resolve(
          stopDemoCall(
            'livekit_agent_unavailable_timeout',
            'LiveKit agent unavailable. Click New Call to save and reset.',
            'worker_not_joined'
          )
        ).catch((error) => {
          pushDebugEvent(
            'livekit.agent_unavailable_stop_failed',
            { message: String(error?.message || error) },
            { category: 'realtime', level: 'error' }
          );
        });
      }, safeTimeoutMs);
    }

    function setTurnState(nextState, reason) {
      const current = state.turnState;
      if (!nextState || current === nextState) {
        return;
      }
      state.turnState = nextState;
      if (nextState === TURN_STATES.AWAITING_USER_SPEECH) {
        state.livekitAwaitingUserSpeechSinceMs = Date.now();
        scheduleLivekitWorkerTranscriptWatchdog('turn_state:' + String(reason || 'unknown'));
      } else {
        state.livekitAwaitingUserSpeechSinceMs = 0;
        clearLivekitWorkerTranscriptWatchdog('turn_state_exit:' + String(nextState));
      }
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

    function hasAssistantRoleplayMarker(text) {
      const value = String(text || '').toLowerCase();
      if (!value) {
        return false;
      }
      return /\\b(customer|caller|user)\\s*[:\\-]/i.test(value);
    }

    function normalizeTranscriptForHeuristics(value) {
      return String(value || '')
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[^\\p{L}\\p{N}\\s]/gu, ' ')
        .replace(/\\s+/g, ' ')
        .trim();
    }

    function tokenizeTranscript(value) {
      const normalized = normalizeTranscriptForHeuristics(value);
      if (!normalized) {
        return [];
      }
      return normalized.split(' ').filter(Boolean);
    }

    function isShortGreetingTranscript(normalizedTranscript) {
      const normalized = normalizeTranscriptForHeuristics(normalizedTranscript);
      if (!normalized) {
        return false;
      }
      const tokens = normalized.split(' ').filter(Boolean);
      if (!tokens.length || tokens.length > 3) {
        return false;
      }
      if (normalized.length > SHORT_TRANSCRIPT_MAX_CHARS && tokens.length > SHORT_TRANSCRIPT_MAX_TOKENS) {
        return false;
      }
      return tokens.every((token) => GREETING_ONLY_TOKENS.has(token));
    }

    function tokenJaccardSimilarity(aText, bText) {
      const aTokens = new Set(tokenizeTranscript(aText));
      const bTokens = new Set(tokenizeTranscript(bText));
      if (!aTokens.size || !bTokens.size) {
        return 0;
      }
      let overlap = 0;
      for (const token of aTokens) {
        if (bTokens.has(token)) {
          overlap += 1;
        }
      }
      const union = aTokens.size + bTokens.size - overlap;
      if (!union) {
        return 0;
      }
      return overlap / union;
    }

    function extractResponseId(event) {
      if (!event || typeof event !== 'object') {
        return null;
      }
      if (typeof event.response_id === 'string' && event.response_id.trim()) {
        return event.response_id.trim();
      }
      if (event.response && typeof event.response.id === 'string' && event.response.id.trim()) {
        return event.response.id.trim();
      }
      if (event.item && typeof event.item.response_id === 'string' && event.item.response_id.trim()) {
        return event.item.response_id.trim();
      }
      return null;
    }

    function markResponseActive(event, reason) {
      const eventResponseId = extractResponseId(event);
      if (eventResponseId) {
        state.activeResponseId = eventResponseId;
      } else if (!state.activeResponseId) {
        state.responseSeq += 1;
        state.activeResponseId = 'local_response_' + state.responseSeq;
      }
      state.activeResponseStartedAtMs = Date.now();
      state.cancelInFlight = false;
      if (reason) {
        pushDebugEvent(
          'response.active',
          { response_id: state.activeResponseId, reason },
          { category: 'turns' }
        );
      }
    }

    function clearActiveResponse(reason) {
      if (!state.activeResponseId && !state.cancelInFlight) {
        return;
      }
      const responseId = state.activeResponseId;
      state.activeResponseId = null;
      state.activeResponseStartedAtMs = null;
      state.cancelInFlight = false;
      if (reason) {
        pushDebugEvent(
          'response.inactive',
          { response_id: responseId, reason },
          { category: 'turns' }
        );
      }
    }

    function rememberAssistantTranscript(text) {
      const normalized = normalizeTranscriptForHeuristics(text);
      if (!normalized) {
        return;
      }
      state.lastAssistantTranscriptNormalized = normalized;
      state.lastAssistantTranscriptAtMs = Date.now();
    }

    function isLivekitWorkerTurnManaged() {
      return state.callModelProvider === 'livekit' && state.livekitWorkerOwnsTurns;
    }

    function effectiveDuplicateTranscriptCooldownMs() {
      if (state.callModelProvider !== 'livekit') {
        return DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS;
      }
      const configured = Number.parseInt(String(state.livekitDuplicateTranscriptCooldownMs || ''), 10);
      if (Number.isFinite(configured) && configured > 0) {
        return configured;
      }
      return LIVEKIT_DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS;
    }

    function shouldAcceptUserTranscript(transcript) {
      const normalized = normalizeTranscriptForHeuristics(transcript);
      if (!normalized) {
        return { accepted: false, reason: 'empty_transcript', normalized };
      }

      const now = Date.now();
      const isAssistantActive = state.turnState === TURN_STATES.ASSISTANT_RESPONDING || Boolean(state.activeResponseId);
      if (isAssistantActive) {
        if (isShortGreetingTranscript(normalized)) {
          return { accepted: false, reason: 'short_greeting_during_assistant', normalized };
        }
        const assistantWindowOpen =
          state.lastAssistantTranscriptAtMs > 0 &&
          now - state.lastAssistantTranscriptAtMs <= ASSISTANT_ECHO_WINDOW_MS;
        if (assistantWindowOpen) {
          const similarity = tokenJaccardSimilarity(normalized, state.lastAssistantTranscriptNormalized);
          if (similarity >= TRANSCRIPT_SIMILARITY_BLOCK_THRESHOLD) {
            return { accepted: false, reason: 'likely_assistant_echo', normalized };
          }
        }
      }

      const duplicateRecentlyAccepted =
        state.lastAcceptedUserTranscriptNormalized &&
        state.lastAcceptedUserTranscriptNormalized === normalized &&
        now - state.lastAcceptedUserTranscriptAtMs <= effectiveDuplicateTranscriptCooldownMs();
      if (duplicateRecentlyAccepted) {
        return { accepted: false, reason: 'duplicate_user_transcript', normalized };
      }

      return { accepted: true, reason: 'accepted', normalized };
    }

    function requestAssistantResponse(reason) {
      if (!state.controlChannel || state.controlChannel.readyState !== 'open') {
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
        state.controlChannel.send(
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
        clearActiveResponse('response_create_failed');
        setTurnState(TURN_STATES.AWAITING_USER_SPEECH, 'response_create_failed');
        return false;
      }
    }

    function queueAssistantResponse(reason, source = 'unknown') {
      const safeReason = String(reason || 'after_user_transcript');
      if (state.queuedAssistantResponseReason) {
        pushDebugEvent(
          'response.create.already_queued',
          {
            queued_reason: state.queuedAssistantResponseReason,
            source
          },
          { category: 'turns' }
        );
        return false;
      }

      state.queuedAssistantResponseReason = safeReason;
      pushDebugEvent(
        'response.create.queued',
        {
          reason: safeReason,
          source,
          active_response_id: state.activeResponseId
        },
        { category: 'turns' }
      );
      return true;
    }

    function maybeDispatchQueuedAssistantResponse(source = 'unknown') {
      if (!state.queuedAssistantResponseReason) {
        return false;
      }

      if (state.activeResponseId || state.cancelInFlight || state.turnState === TURN_STATES.ASSISTANT_RESPONDING) {
        return false;
      }

      const reason = state.queuedAssistantResponseReason;
      state.queuedAssistantResponseReason = null;
      pushDebugEvent(
        'response.create.dequeued',
        { reason, source },
        { category: 'turns' }
      );
      return requestAssistantResponse(reason);
    }

    function activeModel() {
      return state.models.find((item) => item.id === state.selectedModelId) || null;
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

    function renderModels() {
      if (!modelSelectEl) {
        return;
      }

      const locked = isScenarioLocked();
      if (!Array.isArray(state.models) || !state.models.length) {
        modelSelectEl.disabled = true;
        modelSelectEl.innerHTML = '<option value="">No models available</option>';
        if (modelNoteEl) {
          modelNoteEl.textContent = 'No call runtime available.';
        }
        return;
      }

      const current = activeModel();
      modelSelectEl.disabled = locked;
      modelSelectEl.innerHTML = state.models
        .map((model) => {
          const selectedAttr = model.id === state.selectedModelId ? ' selected' : '';
          const disabledAttr = model.available ? '' : ' disabled';
          const suffix = model.available ? '' : ' (Unavailable)';
          return '<option value="' + escapeHtml(model.id) + '"' + selectedAttr + disabledAttr + '>' +
            escapeHtml(model.label + suffix) +
            '</option>';
        })
        .join('');

      if (modelNoteEl) {
        if (!current) {
          modelNoteEl.textContent = 'Select a call runtime.';
        } else if (current.available) {
          modelNoteEl.textContent = current.provider + ' • ' + current.runtime_transport + ' • ' + current.connection_type;
        } else {
          modelNoteEl.textContent = current.unavailable_reason || 'Selected model is unavailable.';
        }
      }

      const ttsOptions = current && Array.isArray(current.sarvam_tts_options) ? current.sarvam_tts_options : null;
      if (sarvamVoicePickerEl) {
        sarvamVoicePickerEl.style.display = ttsOptions ? '' : 'none';
      }
      if (ttsOptions && sarvamModelSelectEl && sarvamVoiceSelectEl) {
        sarvamModelSelectEl.disabled = locked;
        sarvamModelSelectEl.innerHTML = ttsOptions
          .map((opt) => {
            const sel = opt.model === state.sarvamTtsModel ? ' selected' : '';
            return '<option value="' + escapeHtml(opt.model) + '"' + sel + '>' + escapeHtml(opt.label) + '</option>';
          })
          .join('');

        const selectedTtsOption = ttsOptions.find((o) => o.model === state.sarvamTtsModel) || ttsOptions[0];
        const voices = selectedTtsOption ? selectedTtsOption.voices : [];
        sarvamVoiceSelectEl.disabled = locked;
        sarvamVoiceSelectEl.innerHTML = voices
          .map((v) => {
            const sel = v.label === state.sarvamVoiceGender ? ' selected' : '';
            return '<option value="' + escapeHtml(v.label) + '"' + sel + '>' + escapeHtml(v.label) + '</option>';
          })
          .join('');
      }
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
      const model = activeModel();
      const hasViewState =
        Boolean(state.selectedLogCallId) ||
        Boolean(state.pendingFinalization) ||
        state.transcriptTurns.length > 0;

      startBtn.disabled = !(state.phase === PHASES.IDLE && Boolean(scenario) && Boolean(model?.available));
      stopBtn.disabled = state.phase !== PHASES.LIVE;
      newCallBtn.disabled = !(
        state.phase === PHASES.STOPPED_UNSAVED ||
        (state.phase === PHASES.IDLE && hasViewState)
      );
      renderModels();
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
      const model = activeModel();
      if (scenario) {
        const modelLabel = model ? model.label : 'No model selected';
        scenarioHintEl.textContent = 'Selected: ' + scenario.label + ' • Model: ' + modelLabel + ' • Goal: ' + scenario.goal + ' • Human speaks as customer.';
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
            '<span class="pill">' + escapeHtml(row.model_id || 'model') + '</span>' +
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
      clearLivekitAgentReadyTimer(true);
      clearLivekitWorkerTranscriptWatchdog('reset_for_new_call');
      clearLivekitUplinkStatsSampler('reset_for_new_call');
      if (typeof state.livekitMicTrackCleanup === 'function') {
        state.livekitMicTrackCleanup();
      }
      state.livekitMicTrackCleanup = null;
      state.callId = null;
      state.callScenarioId = null;
      state.callAgentMode = null;
      state.callModelId = null;
      state.callModelProvider = null;
      state.callRuntimeTransport = null;
      state.startedAt = null;
      state.pendingFinalization = null;
      state.transcriptTurns = [];
      state.lastTurnKey = null;
      state.selectedLogCallId = null;
      state.initialGreetingSent = false;
      state.pendingAssistantReason = null;
      state.assistantTurnSeq = 0;
      state.responseSeq = 0;
      state.activeResponseId = null;
      state.activeResponseStartedAtMs = null;
      state.cancelInFlight = false;
      state.lastCancelAtMs = 0;
      state.lastAssistantTranscriptNormalized = '';
      state.lastAssistantTranscriptAtMs = 0;
      state.lastAcceptedUserTranscriptNormalized = '';
      state.lastAcceptedUserTranscriptAtMs = 0;
      state.queuedAssistantResponseReason = null;
      state.livekitWorkerOwnsTurns = false;
      state.livekitBrowserLocalSttEnabled = false;
      state.livekitDisableBrowserLocalSttFallback = LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK_DEFAULT;
      state.livekitSttProvider = null;
      state.livekitDuplicateTranscriptCooldownMs = LIVEKIT_DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS;
      state.livekitWorkerTranscriptWatchdogSeq = 0;
      state.livekitWorkerTranscriptWatchdogWindowId = null;
      state.livekitWorkerTranscriptWatchdogSource = null;
      state.livekitWorkerTranscriptWatchdogStartedAtMs = 0;
      state.livekitWorkerTranscriptLastAtMs = 0;
      state.livekitWorkerTranscriptLastEventType = null;
      state.livekitAwaitingUserSpeechSinceMs = 0;
      state.livekitUplinkStatsSamplerTimer = null;
      state.livekitUplinkStatsSamplerInFlight = false;
      state.livekitLocalSttFallbackActive = false;
      state.livekitLocalSttFallbackReason = null;
      state.livekitAgentReadyReceived = false;
      state.livekitExpectedRoomName = null;
      state.livekitFailureReason = null;
      setTurnState(TURN_STATES.CALL_ENDED, 'reset_for_new_call');
      renderStructuredExtraction(null);
      renderTranscript();
      renderLogs(state.logRows);
      renderControls();
      pushDebugEvent('call.reset_for_new_call', null, { category: 'lifecycle' });
    }

    function chooseDefaultModel(models) {
      if (!Array.isArray(models) || !models.length) {
        return null;
      }
      const preferred = models.find((model) => model.is_default && model.available);
      if (preferred) {
        return preferred.id;
      }
      const firstAvailable = models.find((model) => model.available);
      if (firstAvailable) {
        return firstAvailable.id;
      }
      return models[0].id;
    }

    async function loadModels() {
      const res = await fetch('/api/models');
      if (!res.ok) {
        throw new Error('Unable to load models');
      }
      const data = await res.json();
      state.models = Array.isArray(data) ? data : [];
      if (!state.models.length) {
        state.selectedModelId = null;
      } else if (!state.selectedModelId || !state.models.some((item) => item.id === state.selectedModelId)) {
        state.selectedModelId = chooseDefaultModel(state.models);
      }
      renderModels();
      renderControls();
      pushDebugEvent(
        'models.loaded',
        {
          count: state.models.length,
          selected_model_id: state.selectedModelId
        },
        { category: 'lifecycle' }
      );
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

    function sendResponseCancel(source = 'unknown') {
      if (!state.controlChannel || state.controlChannel.readyState !== 'open') {
        return false;
      }

      if (!state.activeResponseId) {
        pushDebugEvent(
          'response.cancel.skipped_no_active',
          {
            source,
            turn_state: state.turnState
          },
          { category: 'turns' }
        );
        return false;
      }

      if (state.cancelInFlight) {
        pushDebugEvent(
          'response.cancel.skipped_in_flight',
          {
            source,
            response_id: state.activeResponseId
          },
          { category: 'turns' }
        );
        return false;
      }

      const now = Date.now();
      if (state.lastCancelAtMs && now - state.lastCancelAtMs < BARGE_IN_CANCEL_COOLDOWN_MS) {
        pushDebugEvent(
          'response.cancel.skipped_throttled',
          {
            source,
            response_id: state.activeResponseId,
            cooldown_ms: BARGE_IN_CANCEL_COOLDOWN_MS
          },
          { category: 'turns' }
        );
        return false;
      }

      try {
        state.controlChannel.send(JSON.stringify({ type: 'response.cancel' }));
        state.cancelInFlight = true;
        state.lastCancelAtMs = now;
        pushDebugEvent(
          'response.cancel.sent',
          { source, response_id: state.activeResponseId },
          { category: 'turns' }
        );
        return true;
      } catch (error) {
        pushDebugEvent(
          'response.cancel.failed',
          {
            source,
            message: String(error?.message || error)
          },
          { category: 'turns', level: 'error' }
        );
        return false;
      }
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
      if (event.type === 'user.state_changed' || event.type === 'agent.state_changed') {
        details.old_state = event.old_state || null;
        details.new_state = event.new_state || null;
      }
      if (event.type.startsWith('livekit.stt.transcript')) {
        details.is_final = Boolean(event.is_final);
        details.transcript_chars = Number.isFinite(event.transcript_chars) ? event.transcript_chars : null;
        details.language = event.language || null;
        details.provider = event.provider || null;
      }
      if (typeof event.provider === 'string' && event.provider.trim()) {
        details.provider = event.provider.trim();
      }
      if (typeof event.window_id === 'string' && event.window_id.trim()) {
        details.window_id = event.window_id.trim();
      }
      if (typeof event.source === 'string' && event.source.trim()) {
        details.source = event.source.trim();
      }
      if (typeof event.transcript === 'string' && event.transcript.trim()) {
        details.transcript_preview = event.transcript.trim().slice(0, 120);
      }
      if (event.error?.message) {
        details.error_message = String(event.error.message);
      }
      if (event.error?.reason_code) {
        details.error_reason_code = String(event.error.reason_code);
      }
      if (event.warning?.message) {
        details.warning_message = String(event.warning.message);
      }
      if (event.warning?.reason_code) {
        details.warning_reason_code = String(event.warning.reason_code);
      }

      const level = event.type === 'error' || event.type === 'response.failed'
        ? 'error'
        : (event.type === 'warning' ? 'warn' : 'info');
      pushDebugEvent('realtime.event', details, { category: 'realtime', level });
    }

    function consumeRealtimeEvent(event) {
      if (!event || !event.type) {
        return;
      }
      if (event._provider === 'livekit' && event.type !== 'error') {
        markLivekitAgentReady('event:' + event.type, { from: event._from || null, topic: event._topic || null });
      }
      maybeLogRealtimeEvent(event);

      if (event.type === 'session.updated') {
        if (state.callModelProvider === 'livekit') {
          const workerTurnControl = String(event?.session?.worker_turn_control || '').trim();
          if (workerTurnControl) {
            state.livekitWorkerOwnsTurns = workerTurnControl === 'worker';
          }
        }
        pushDebugEvent(
          'session.update.acknowledged',
          {
            turn_state: state.turnState,
            worker_turn_control: state.callModelProvider === 'livekit' ? state.livekitWorkerOwnsTurns : null
          },
          { category: 'realtime' }
        );
        return;
      }

      if (event.type === 'error') {
        const errorMessage = String(event.error?.message || '');
        const errorReasonCode = String(event.error?.reason_code || '').trim().toLowerCase();
        if (state.callModelProvider === 'livekit' && errorReasonCode === 'config_invalid_sarvam_voice') {
          state.livekitFailureReason = 'config_invalid_sarvam_voice';
          pushDebugEvent(
            'livekit.worker_config_invalid',
            {
              error_message: errorMessage.slice(0, 220),
              reason_code: errorReasonCode
            },
            { category: 'realtime', level: 'error' }
          );
          setStatus('LiveKit worker config invalid (Sarvam speaker/model mismatch).', false);
          Promise.resolve(
            stopDemoCall(
              'livekit_worker_config_invalid',
              'LiveKit worker config invalid. Click New Call to save and reset.',
              'config_invalid_sarvam_voice'
            )
          ).catch((error) => {
            pushDebugEvent(
              'livekit.worker_config_invalid_stop_failed',
              { message: String(error?.message || error) },
              { category: 'realtime', level: 'error' }
            );
          });
          return;
        }
        if (errorMessage.toLowerCase().includes('no active response found')) {
          clearActiveResponse('cancel_failed_no_active');
          maybeDispatchQueuedAssistantResponse('cancel_failed_no_active');
          pushDebugEvent(
            'response.cancel.reconciled',
            { error_message: errorMessage.slice(0, 200) },
            { category: 'turns', level: 'warn' }
          );
        }
        if (errorMessage.toLowerCase().includes('session')) {
          pushDebugEvent(
            'realtime.config_error',
            { error_message: errorMessage.slice(0, 200) },
            { category: 'realtime', level: 'error' }
          );
        }
        return;
      }

      if (event.type === 'agent.state_changed') {
        const nextState = String(event.new_state || '').trim().toLowerCase();
        if (nextState === 'speaking') {
          setTurnState(TURN_STATES.ASSISTANT_RESPONDING, 'agent_state_speaking');
        } else if (nextState === 'listening' || nextState === 'idle') {
          setTurnState(TURN_STATES.AWAITING_USER_SPEECH, 'agent_state_' + nextState);
        }
        return;
      }

      if (event.type === 'user.state_changed') {
        const nextState = String(event.new_state || '').trim().toLowerCase();
        if (isLivekitWorkerTurnManaged() && state.turnState === TURN_STATES.AWAITING_USER_SPEECH) {
          scheduleLivekitWorkerTranscriptWatchdog('user_state:' + (nextState || 'unknown'));
        }
        return;
      }

      if (event.type === 'response.created') {
        const hasPendingReason = Boolean(state.pendingAssistantReason);
        const allowWorkerManagedUnpromptedResponse =
          isLivekitWorkerTurnManaged() && String(event._provider || '') === 'livekit';
        markResponseActive(event, 'response_created');
        if (!hasPendingReason && !allowWorkerManagedUnpromptedResponse) {
          pushDebugEvent(
            'assistant.unexpected_response_created',
            { response_id: state.activeResponseId },
            { category: 'turns', level: 'warn' }
          );
          sendResponseCancel('unexpected_response_created');
          return;
        }
        if (!hasPendingReason && allowWorkerManagedUnpromptedResponse) {
          state.pendingAssistantReason = 'worker_auto_after_transcript';
        }
        setTurnState(TURN_STATES.ASSISTANT_RESPONDING, 'response_created');
        return;
      }

      if (event.type === 'response.audio.delta' || event.type === 'response.output_audio.delta') {
        if (!state.activeResponseId) {
          markResponseActive(event, 'audio_delta');
        }
        if (state.turnState !== TURN_STATES.ASSISTANT_RESPONDING) {
          setTurnState(TURN_STATES.ASSISTANT_RESPONDING, 'audio_delta');
        }
        return;
      }

      if (event.type === 'response.audio.done' || event.type === 'response.output_audio.done') {
        return;
      }

      if (event.type === 'response.cancelled' || event.type === 'response.failed') {
        state.pendingAssistantReason = null;
        clearActiveResponse(event.type);
        setTurnState(TURN_STATES.AWAITING_USER_SPEECH, event.type);
        maybeDispatchQueuedAssistantResponse(event.type);
        return;
      }

      if (event.type === 'conversation.item.input_audio_transcription.partial' && event.transcript) {
        if (isLivekitWorkerTurnManaged() || String(event.provider || '').trim() === 'livekit_worker_stt') {
          noteWorkerTranscriptObserved(
            'conversation.item.input_audio_transcription.partial',
            event.type
          );
        }
        return;
      }

      if (event.type === 'conversation.item.input_audio_transcription.completed' && event.transcript) {
        const transcript = String(event.transcript || '').trim();
        if (!transcript) {
          return;
        }

        if (isLivekitWorkerTurnManaged() || String(event.provider || '').trim() === 'livekit_worker_stt') {
          noteWorkerTranscriptObserved(
            'conversation.item.input_audio_transcription.completed',
            event.type
          );
        }

        const acceptance = shouldAcceptUserTranscript(transcript);
        if (!acceptance.accepted) {
          pushDebugEvent(
            'user.turn_rejected',
            {
              reason: acceptance.reason,
              transcript_preview: transcript.slice(0, 120)
            },
            { category: 'turns', level: 'warn' }
          );
          return;
        }

        if (!isLivekitWorkerTurnManaged()) {
          if (state.turnState === TURN_STATES.ASSISTANT_RESPONDING || state.activeResponseId || state.cancelInFlight) {
            sendResponseCancel('barge_in_user_transcript');
            queueAssistantResponse('after_user_transcript', 'barge_in_user_transcript');
          } else {
            requestAssistantResponse('after_user_transcript');
          }
        }

        state.lastAcceptedUserTranscriptNormalized = acceptance.normalized;
        state.lastAcceptedUserTranscriptAtMs = Date.now();
        addTurn('user', transcript);
        if (!isLivekitWorkerTurnManaged()) {
          setTurnState(TURN_STATES.AWAITING_USER_SPEECH, 'user_transcript_completed');
        }
        pushDebugEvent(
          'user.turn_accepted',
          {
            transcript_preview: transcript.slice(0, 120),
            provider: isLivekitWorkerTurnManaged() ? 'livekit_worker_stt' : 'realtime_input_audio'
          },
          { category: 'turns' }
        );
        return;
      }

      if (event.type === 'livekit.stt.transcript.partial' || event.type === 'livekit.stt.transcript.final') {
        if (String(event.type || '').endsWith('.partial') || String(event.type || '').endsWith('.final')) {
          noteWorkerTranscriptObserved(event.type, event.type);
        }
        return;
      }

      if ((event.type === 'response.audio_transcript.done' || event.type === 'response.output_audio_transcript.done') && event.transcript) {
        rememberAssistantTranscript(event.transcript);
        if (hasAssistantRoleplayMarker(event.transcript)) {
          pushDebugEvent(
            'assistant.roleplay_marker_detected',
            { transcript_preview: String(event.transcript).slice(0, 100) },
            { category: 'turns', level: 'warn' }
          );
        }
        addTurn('assistant', event.transcript);
        return;
      }

      if (event.type === 'response.text.done' && event.text) {
        rememberAssistantTranscript(event.text);
        if (hasAssistantRoleplayMarker(event.text)) {
          pushDebugEvent(
            'assistant.roleplay_marker_detected',
            { text_preview: String(event.text).slice(0, 100) },
            { category: 'turns', level: 'warn' }
          );
        }
        addTurn('assistant', event.text);
        return;
      }

      if (event.type === 'response.output_item.done' && event.item) {
        const lines = collectAssistantTextFromContent(event.item.content);
        for (const line of lines) {
          rememberAssistantTranscript(line);
          if (hasAssistantRoleplayMarker(line)) {
            pushDebugEvent(
              'assistant.roleplay_marker_detected',
              { line_preview: String(line).slice(0, 100) },
              { category: 'turns', level: 'warn' }
            );
          }
          addTurn('assistant', line);
        }
        return;
      }

      if (event.type === 'response.done') {
        state.pendingAssistantReason = null;
        clearActiveResponse('response_done');
        setTurnState(TURN_STATES.AWAITING_USER_SPEECH, 'response_done');
        maybeDispatchQueuedAssistantResponse('response_done');
        if (event.response && Array.isArray(event.response.output)) {
          for (const outputItem of event.response.output) {
            const lines = collectAssistantTextFromContent(outputItem.content);
            for (const line of lines) {
              rememberAssistantTranscript(line);
              if (hasAssistantRoleplayMarker(line)) {
                pushDebugEvent(
                  'assistant.roleplay_marker_detected',
                  { line_preview: String(line).slice(0, 100) },
                  { category: 'turns', level: 'warn' }
                );
              }
              addTurn('assistant', line);
            }
          }
        }
      }
    }

    function sendRealtimeSessionUpdate() {
      if (!state.controlChannel || state.controlChannel.readyState !== 'open') {
        return false;
      }

      try {
        state.controlChannel.send(
          JSON.stringify({
            type: 'session.update',
            session: {
                type: 'realtime',
                audio: {
                  input: {
                    turn_detection: { type: 'server_vad', create_response: false },
                    transcription: { model: 'gpt-4o-mini-transcribe' }
                  }
                }
            }
          })
        );
        pushDebugEvent(
          'session.update.sent',
          {
            turn_detection: 'server_vad',
            create_response: false,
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

    function stopLocalSpeechRecognition() {
      if (!state.speechRecognizer) {
        state.livekitLocalSttFallbackActive = false;
        state.livekitLocalSttFallbackReason = null;
        return;
      }
      try {
        state.speechRecognizer.onresult = null;
        state.speechRecognizer.onerror = null;
        state.speechRecognizer.onend = null;
        state.speechRecognizer.stop();
      } catch {}
      state.speechRecognizer = null;
      state.livekitLocalSttFallbackActive = false;
      state.livekitLocalSttFallbackReason = null;
    }

    function attachRemoteAudioDebugHandlers(provider) {
      remoteAudioEl.onplaying = () => {
        pushDebugEvent(
          'remote_audio.playing',
          { provider: provider || null },
          { category: 'realtime' }
        );
      };
      remoteAudioEl.onpause = () => {
        pushDebugEvent(
          'remote_audio.pause',
          { provider: provider || null },
          { category: 'realtime' }
        );
      };
      remoteAudioEl.onended = () => {
        pushDebugEvent(
          'remote_audio.ended',
          { provider: provider || null },
          { category: 'realtime' }
        );
      };
    }

    function describeMicTrack(track, source = 'unknown') {
      if (!track) {
        return { source, available: false };
      }
      let settings = null;
      if (typeof track.getSettings === 'function') {
        try {
          settings = track.getSettings();
        } catch {}
      }
      return {
        source,
        track_id: track.id || null,
        label: track.label || null,
        enabled: typeof track.enabled === 'boolean' ? track.enabled : null,
        muted: typeof track.muted === 'boolean' ? track.muted : null,
        ready_state: track.readyState || null,
        settings: settings || null
      };
    }

    function attachLivekitMicTrackDebugHandlers(track) {
      if (!track || typeof track.addEventListener !== 'function') {
        return () => {};
      }
      const emit = (source) => {
        pushDebugEvent(
          'livekit.mic_track.state_changed',
          describeMicTrack(track, source),
          { category: 'realtime' }
        );
      };
      const onMute = () => emit('mute');
      const onUnmute = () => emit('unmute');
      const onEnded = () => emit('ended');
      track.addEventListener('mute', onMute);
      track.addEventListener('unmute', onUnmute);
      track.addEventListener('ended', onEnded);
      emit('attached');
      return () => {
        try {
          track.removeEventListener('mute', onMute);
          track.removeEventListener('unmute', onUnmute);
          track.removeEventListener('ended', onEnded);
        } catch {}
      };
    }

    function startLocalSpeechRecognitionForLivekit(source = 'manual') {
      stopLocalSpeechRecognition();

      const SpeechRecognitionCtor =
        (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null;
      if (!SpeechRecognitionCtor) {
        pushDebugEvent(
          'livekit.local_stt_unavailable',
          { source },
          { category: 'realtime' }
        );
        return false;
      }

      const recognizer = new SpeechRecognitionCtor();
      recognizer.continuous = true;
      recognizer.interimResults = false;
      recognizer.maxAlternatives = 1;
      recognizer.lang = 'en-IN';

      recognizer.onresult = (event) => {
        if (!event || !event.results) {
          return;
        }
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          if (!result || !result.isFinal || !result[0]) {
            continue;
          }
          const transcript = String(result[0].transcript || '').trim();
          if (!transcript) {
            continue;
          }

          const acceptance = shouldAcceptUserTranscript(transcript);
          if (!acceptance.accepted) {
            pushDebugEvent(
              'user.turn_rejected',
              {
                reason: acceptance.reason,
                transcript_preview: transcript.slice(0, 120),
                provider: 'livekit_local_stt'
              },
              { category: 'turns', level: 'warn' }
            );
            continue;
          }

          if (state.turnState === TURN_STATES.ASSISTANT_RESPONDING || state.activeResponseId || state.cancelInFlight) {
            sendResponseCancel('barge_in_user_transcript_local_stt');
            queueAssistantResponse('after_user_transcript', 'local_stt_barge_in');
          } else {
            requestAssistantResponse('after_user_transcript');
          }

          state.lastAcceptedUserTranscriptNormalized = acceptance.normalized;
          state.lastAcceptedUserTranscriptAtMs = Date.now();
          addTurn('user', transcript);
          setTurnState(TURN_STATES.AWAITING_USER_SPEECH, 'user_transcript_completed_local_stt');
          pushDebugEvent(
            'user.turn_accepted',
            { transcript_preview: transcript.slice(0, 120), provider: 'livekit_local_stt' },
            { category: 'turns' }
          );
        }
      };

      recognizer.onerror = (event) => {
        pushDebugEvent(
          'livekit.local_stt_error',
          { error: String(event?.error || event?.message || 'unknown') },
          { category: 'realtime', level: 'warn' }
        );
      };

      recognizer.onend = () => {
        if (state.phase === PHASES.LIVE && state.callModelProvider === 'livekit') {
          try {
            recognizer.start();
          } catch {}
        }
      };

      try {
        recognizer.start();
        state.speechRecognizer = recognizer;
        pushDebugEvent(
          'livekit.local_stt_started',
          { source },
          { category: 'realtime' }
        );
        return true;
      } catch (error) {
        pushDebugEvent(
          'livekit.local_stt_start_failed',
          { source, message: String(error?.message || error) },
          { category: 'realtime', level: 'warn' }
        );
        return false;
      }
    }

    function createLivekitControlChannel(room) {
      return {
        readyState: 'open',
        send(payload) {
          const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
          const encoded = new TextEncoder().encode(serialized);
          Promise.resolve(
            room.localParticipant.publishData(encoded, {
              reliable: true,
              topic: 'agent-control'
            })
          ).catch((error) => {
            pushDebugEvent(
              'livekit.control_publish_failed',
              { message: String(error?.message || error) },
              { category: 'realtime', level: 'error' }
            );
          });
        },
        close() {}
      };
    }

    async function openOpenAiConnection(clientSecret, scenario) {
      if (!clientSecret) {
        throw new Error('OpenAI client secret missing');
      }
      pushDebugEvent(
        'realtime.connect.start',
        {
          provider: 'openai',
          scenario_id: scenario?.id || null,
          scenario_label: scenario?.label || null,
          model_id: state.callModelId || null
        },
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
      attachRemoteAudioDebugHandlers('openai');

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
      state.controlChannel = dc;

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

    async function openLivekitConnection(connectionPayload, scenario) {
      if (!connectionPayload?.url || !connectionPayload?.token) {
        throw new Error('LiveKit session payload missing url/token');
      }

      pushDebugEvent(
        'livekit.connect.start',
        {
          scenario_id: scenario?.id || null,
          scenario_label: scenario?.label || null,
          room_name: connectionPayload.room_name || null,
          model_id: state.callModelId || null
        },
        { category: 'lifecycle' }
      );

      const livekitModule = await import('https://cdn.jsdelivr.net/npm/livekit-client@2.15.2/+esm');
      const Room = livekitModule.Room;
      const RoomEvent = livekitModule.RoomEvent;
      const Track = livekitModule.Track;
      if (!Room || !RoomEvent) {
        throw new Error('LiveKit client module failed to load');
      }

      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      pushDebugEvent('livekit.connect.mic_granted', null, { category: 'lifecycle' });

      const room = new Room({
        adaptiveStream: true,
        dynacast: true
      });

      state.livekitRoom = room;
      state.micStream = micStream;
      state.pc = null;
      state.dc = null;
      state.livekitWorkerOwnsTurns = String(connectionPayload?.worker_turn_control || '').trim() === 'worker';
      state.livekitBrowserLocalSttEnabled = Boolean(connectionPayload?.browser_local_stt_enabled);
      state.livekitDisableBrowserLocalSttFallback = connectionPayload?.disable_browser_local_stt_fallback !== undefined
        ? Boolean(connectionPayload.disable_browser_local_stt_fallback)
        : LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK_DEFAULT;
      state.livekitDuplicateTranscriptCooldownMs = Number.parseInt(
        String(connectionPayload?.duplicate_transcript_cooldown_ms || LIVEKIT_DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS),
        10
      );
      state.livekitSttProvider = String(connectionPayload?.stt_provider || '').trim() || null;
      attachRemoteAudioDebugHandlers('livekit');
      pushDebugEvent(
        'livekit.turn_control.mode',
        {
          worker_turn_control: state.livekitWorkerOwnsTurns,
          browser_local_stt_enabled: state.livekitBrowserLocalSttEnabled,
          disable_browser_local_stt_fallback: state.livekitDisableBrowserLocalSttFallback,
          duplicate_transcript_cooldown_ms: effectiveDuplicateTranscriptCooldownMs(),
          stt_provider: state.livekitSttProvider,
          worker_transcript_watchdog_ms: LIVEKIT_WORKER_TRANSCRIPT_WATCHDOG_MS,
          worker_transcript_watchdog_initial_ms: LIVEKIT_WORKER_TRANSCRIPT_WATCHDOG_INITIAL_MS
        },
        { category: 'realtime' }
      );

      room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        if (!track || track.kind !== 'audio') {
          return;
        }
        markLivekitAgentReady('track_subscribed', {
          participant: participant?.identity || null,
          track_source: publication?.source || null
        });
        try {
          const mediaStream = new MediaStream([track.mediaStreamTrack]);
          remoteAudioEl.srcObject = mediaStream;
          if (typeof remoteAudioEl.play === 'function') {
            remoteAudioEl.play().catch(() => {});
          }
          pushDebugEvent(
            'remote_audio.track_received',
            {
              provider: 'livekit',
              participant: participant?.identity || null,
              track_source: publication?.source || null
            },
            { category: 'realtime' }
          );
        } catch (error) {
          pushDebugEvent(
            'remote_audio.track_failed',
            { message: String(error?.message || error) },
            { category: 'realtime', level: 'error' }
          );
        }
      });

      room.on(RoomEvent.ParticipantConnected, (participant) => {
        const participantIdentity = participant?.identity || null;
        const localIdentity = room.localParticipant?.identity || null;
        const isRemote = participantIdentity && participantIdentity !== localIdentity;
        pushDebugEvent(
          'livekit.participant_connected',
          {
            participant: participantIdentity,
            is_remote: Boolean(isRemote)
          },
          { category: 'realtime' }
        );
        if (isRemote) {
          markLivekitAgentReady('participant_connected', { participant: participantIdentity });
        }
      });

      room.on(RoomEvent.ConnectionStateChanged, (connectionState) => {
        pushDebugEvent(
          'peer.connection_state',
          { provider: 'livekit', connection_state: connectionState },
          { category: 'realtime', level: connectionState === 'failed' ? 'error' : 'info' }
        );
        if (connectionState === 'disconnected' || connectionState === 'failed') {
          setStatus('Connection ' + connectionState, false);
        }
      });

      room.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (topic && topic !== 'agent-events') {
          return;
        }
        let text = '';
        try {
          text = new TextDecoder().decode(payload);
        } catch {
          text = '';
        }
        if (!text) {
          return;
        }
        const parsed = parseRealtimeEvent(text);
        if (!parsed || !parsed.type) {
          return;
        }
        parsed._provider = 'livekit';
        parsed._from = participant?.identity || null;
        parsed._topic = topic || 'agent-events';
        consumeRealtimeEvent(parsed);
      });

      room.on(RoomEvent.Disconnected, () => {
        pushDebugEvent('livekit.disconnected', null, { category: 'realtime' });
        setTurnState(TURN_STATES.CALL_ENDED, 'livekit_disconnected');
      });

      await room.connect(connectionPayload.url, connectionPayload.token);

      const localAudioTrack = micStream.getAudioTracks()[0];
      if (!localAudioTrack) {
        throw new Error('Microphone track unavailable');
      }
      if (typeof state.livekitMicTrackCleanup === 'function') {
        state.livekitMicTrackCleanup();
      }
      state.livekitMicTrackCleanup = attachLivekitMicTrackDebugHandlers(localAudioTrack);
      await room.localParticipant.publishTrack(localAudioTrack, {
        source: Track?.Source?.Microphone ?? 'microphone',
      });
      pushDebugEvent(
        'livekit.mic_track.published',
        describeMicTrack(localAudioTrack, 'publish_track'),
        { category: 'realtime' }
      );

      state.controlChannel = createLivekitControlChannel(room);
      maybeSendInitialGreetingAfterLivekitReady('control_channel_ready');
      if (state.livekitBrowserLocalSttEnabled) {
        startLocalSpeechRecognitionForLivekit('config_enabled');
      } else {
        pushDebugEvent('livekit.local_stt_disabled', null, { category: 'realtime' });
      }
      sendRealtimeSessionUpdate();
      pushDebugEvent(
        'livekit.connect.success',
        {
          room_name: connectionPayload.room_name || null,
          participant_identity: connectionPayload.participant_identity || null,
          dispatch_status: connectionPayload.dispatch_status || null,
          dispatch_id: connectionPayload.dispatch_id || null
        },
        { category: 'lifecycle' }
      );

      addTurn('system', 'LiveKit channel connected for ' + scenario.label + '.');
      scheduleLivekitAgentReadyTimeout(connectionPayload.agent_ready_timeout_ms, connectionPayload.room_name || null);
      if (!state.initialGreetingSent) {
        setTurnState(TURN_STATES.AWAITING_INITIAL_GREETING, 'livekit_connected_waiting_agent');
        pushDebugEvent('livekit.initial_greeting_waiting_for_agent', null, { category: 'turns' });
      }
    }

    async function openSelectedConnection(sessionPayload, scenario) {
      const connectionType = sessionPayload?.connection?.type || null;
      if (connectionType === 'openai_webrtc') {
        return openOpenAiConnection(
          sessionPayload.connection.payload?.client_secret || sessionPayload.client_secret,
          scenario
        );
      }
      if (connectionType === 'livekit_webrtc') {
        return openLivekitConnection(sessionPayload.connection.payload, scenario);
      }
      if (sessionPayload?.client_secret) {
        return openOpenAiConnection(sessionPayload.client_secret, scenario);
      }
      throw new Error('Unknown connection type from session API');
    }

    async function cleanupRealtime() {
      pushDebugEvent('realtime.cleanup.start', null, { category: 'lifecycle' });
      clearLivekitAgentReadyTimer(true);
      clearLivekitWorkerTranscriptWatchdog('cleanup');
      clearLivekitUplinkStatsSampler('cleanup');
      stopLocalSpeechRecognition();
      if (typeof state.livekitMicTrackCleanup === 'function') {
        state.livekitMicTrackCleanup();
      }
      state.livekitMicTrackCleanup = null;
      if (state.controlChannel && state.controlChannel !== state.dc) {
        try {
          state.controlChannel.close();
        } catch {}
      }
      if (state.dc) {
        try {
          state.dc.close();
        } catch {}
      }
      if (state.livekitRoom) {
        try {
          await state.livekitRoom.disconnect();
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
      state.dc = null;
      state.controlChannel = null;
      state.pc = null;
      state.micStream = null;
      state.livekitRoom = null;
      state.initialGreetingSent = false;
      state.pendingAssistantReason = null;
      state.responseSeq = 0;
      state.activeResponseId = null;
      state.activeResponseStartedAtMs = null;
      state.cancelInFlight = false;
      state.lastCancelAtMs = 0;
      state.lastAssistantTranscriptNormalized = '';
      state.lastAssistantTranscriptAtMs = 0;
      state.lastAcceptedUserTranscriptNormalized = '';
      state.lastAcceptedUserTranscriptAtMs = 0;
      state.queuedAssistantResponseReason = null;
      state.livekitWorkerOwnsTurns = false;
      state.livekitBrowserLocalSttEnabled = false;
      state.livekitDisableBrowserLocalSttFallback = LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK_DEFAULT;
      state.livekitSttProvider = null;
      state.livekitDuplicateTranscriptCooldownMs = LIVEKIT_DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS;
      state.livekitWorkerTranscriptWatchdogSeq = 0;
      state.livekitWorkerTranscriptWatchdogWindowId = null;
      state.livekitWorkerTranscriptWatchdogSource = null;
      state.livekitWorkerTranscriptWatchdogStartedAtMs = 0;
      state.livekitWorkerTranscriptLastAtMs = 0;
      state.livekitWorkerTranscriptLastEventType = null;
      state.livekitAwaitingUserSpeechSinceMs = 0;
      state.livekitUplinkStatsSamplerTimer = null;
      state.livekitUplinkStatsSamplerInFlight = false;
      state.livekitLocalSttFallbackActive = false;
      state.livekitLocalSttFallbackReason = null;
      state.livekitAgentReadyReceived = false;
      state.livekitExpectedRoomName = null;
      state.livekitFailureReason = null;
      state.realtimeDeltaEventCount = 0;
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
      const model = activeModel();
      if (!model || !model.available) {
        setStatus('Choose an available model first', false);
        pushDebugEvent('call.start_blocked_no_model', null, { category: 'lifecycle', level: 'error' });
        return;
      }

      state.selectedLogCallId = null;
      state.pendingFinalization = null;
      state.transcriptTurns = [];
      state.lastTurnKey = null;
      state.callId = null;
      state.callScenarioId = null;
      state.callAgentMode = null;
      state.callModelId = null;
      state.callModelProvider = null;
      state.callRuntimeTransport = null;
      state.startedAt = null;
      state.initialGreetingSent = false;
      state.pendingAssistantReason = null;
      state.assistantTurnSeq = 0;
      state.responseSeq = 0;
      state.activeResponseId = null;
      state.activeResponseStartedAtMs = null;
      state.cancelInFlight = false;
      state.lastCancelAtMs = 0;
      state.lastAssistantTranscriptNormalized = '';
      state.lastAssistantTranscriptAtMs = 0;
      state.lastAcceptedUserTranscriptNormalized = '';
      state.lastAcceptedUserTranscriptAtMs = 0;
      state.queuedAssistantResponseReason = null;
      state.livekitWorkerOwnsTurns = false;
      state.livekitBrowserLocalSttEnabled = false;
      state.livekitDisableBrowserLocalSttFallback = LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK_DEFAULT;
      state.livekitSttProvider = null;
      state.livekitDuplicateTranscriptCooldownMs = LIVEKIT_DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS;
      state.livekitWorkerTranscriptWatchdogSeq = 0;
      state.livekitWorkerTranscriptWatchdogWindowId = null;
      state.livekitWorkerTranscriptWatchdogSource = null;
      state.livekitWorkerTranscriptWatchdogStartedAtMs = 0;
      state.livekitWorkerTranscriptLastAtMs = 0;
      state.livekitWorkerTranscriptLastEventType = null;
      state.livekitAwaitingUserSpeechSinceMs = 0;
      clearLivekitUplinkStatsSampler('call_start_requested');
      if (typeof state.livekitMicTrackCleanup === 'function') {
        state.livekitMicTrackCleanup();
      }
      state.livekitMicTrackCleanup = null;
      state.livekitLocalSttFallbackActive = false;
      state.livekitLocalSttFallbackReason = null;
      clearLivekitAgentReadyTimer(true);
      clearLivekitWorkerTranscriptWatchdog('call_start_requested');
      state.livekitAgentReadyReceived = false;
      state.livekitExpectedRoomName = null;
      state.livekitFailureReason = null;
      state.realtimeDeltaEventCount = 0;
      setTurnState(TURN_STATES.AWAITING_INITIAL_GREETING, 'call_start_requested');
      renderStructuredExtraction(null);
      renderTranscript();
      pushDebugEvent(
        'call.start_requested',
        { scenario_id: scenario.id, agent_mode: scenario.agent_mode, model_id: model.id },
        { category: 'lifecycle' }
      );

      setPhase(PHASES.STARTING);
      setStatus('Creating voice session...', false);

      try {
        const sessionBody = {
          scenario_id: scenario.id,
          agent_mode: scenario.agent_mode,
          model_id: model.id
        };
        if (model.id === 'livekit_sarvam_bulbul_v3' && Array.isArray(model.sarvam_tts_options)) {
          const ttsOpt = model.sarvam_tts_options.find((o) => o.model === state.sarvamTtsModel) || model.sarvam_tts_options[0];
          const voice = ttsOpt && Array.isArray(ttsOpt.voices)
            ? (ttsOpt.voices.find((v) => v.label === state.sarvamVoiceGender) || ttsOpt.voices[0])
            : null;
          sessionBody.sarvam_tts_model = ttsOpt ? ttsOpt.model : state.sarvamTtsModel;
          sessionBody.sarvam_speaker = voice ? voice.id : null;
        }
        const res = await fetch('/api/voice/session', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(sessionBody)
        });
        pushDebugEvent('session.create.response', { ok: res.ok, status: res.status }, { category: 'lifecycle' });

        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || 'Session create failed');
        }

        const payload = await res.json();
        if (!payload.call_id || !payload.connection?.type) {
          throw new Error('Voice session payload missing call_id/connection');
        }

        state.callId = payload.call_id;
        state.callScenarioId = scenario.id;
        state.callAgentMode = scenario.agent_mode;
        state.callModelId = payload.model_id || model.id;
        state.callModelProvider = payload.model_provider || model.provider || null;
        state.callRuntimeTransport = payload.runtime_transport || model.runtime_transport || null;
        state.startedAt = new Date().toISOString();
        pushDebugEvent(
          'session.create.success',
          {
            call_id: state.callId,
            scenario_id: state.callScenarioId,
            agent_mode: state.callAgentMode,
            model_id: state.callModelId,
            connection_type: payload.connection.type
          },
          { category: 'lifecycle', callId: state.callId }
        );

        setStatus('Connecting audio...', false);
        await openSelectedConnection(payload, scenario);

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
        state.callModelId = null;
        state.callModelProvider = null;
        state.callRuntimeTransport = null;
        state.startedAt = null;
        setPhase(PHASES.IDLE);
        setStatus(error.message || 'Unable to start call', false);
      }
    }

    async function stopDemoCall(
      reason = 'user_stop',
      finalStatusText = 'Call stopped. Click New Call to save and reset.',
      failureReasonOverride = null
    ) {
      if (state.phase !== PHASES.LIVE && state.phase !== PHASES.STARTING) {
        return;
      }

      const livekitFailureReason = failureReasonOverride || classifyLivekitFailureReason(reason);
      state.livekitFailureReason = livekitFailureReason || null;
      pushDebugEvent(
        'call.stop_requested',
        {
          call_id: state.callId,
          reason,
          livekit_failure_reason: state.livekitFailureReason
        },
        { category: 'lifecycle' }
      );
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
        modelId: state.callModelId,
        modelProvider: state.callModelProvider,
        runtimeTransport: state.callRuntimeTransport,
        startedAt: state.startedAt,
        stoppedAt: new Date().toISOString(),
        transcriptTurns: state.transcriptTurns.slice(),
        runtimeEvents: collectLivekitRuntimeEventsForCall(state.callId),
        stopReason: reason,
        livekitFailureReason: state.livekitFailureReason
      };
      const finalizeRuntimeEventCount = Array.isArray(finalizeSnapshot.runtimeEvents) ? finalizeSnapshot.runtimeEvents.length : 0;

      setPhase(PHASES.STARTING);
      setStatus('Stopping live call...', false);
      await cleanupRealtime();

      state.pendingFinalization = finalizeSnapshot;
      state.callId = null;
      state.callScenarioId = null;
      state.callAgentMode = null;
      state.callModelId = null;
      state.callModelProvider = null;
      state.callRuntimeTransport = null;
      state.startedAt = null;

      setPhase(PHASES.STOPPED_UNSAVED);
      setStatus(finalStatusText, false);
      pushDebugEvent(
        'call.stopped_unsaved',
        {
          call_id: finalizeSnapshot.callId,
          reason,
          livekit_failure_reason: finalizeSnapshot.livekitFailureReason || null,
          runtime_event_count: finalizeRuntimeEventCount
        },
        { category: 'lifecycle' }
      );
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

      const hasTranscript = hasSubstantiveTranscript(pending.transcriptTurns);
      const hasRuntimeEvidence = Array.isArray(pending.runtimeEvents) && pending.runtimeEvents.length > 0;
      if (!hasTranscript && !hasRuntimeEvidence) {
        clearForNextCall();
        setPhase(PHASES.IDLE);
        setStatus('No transcript captured. Ready for next call.', false);
        return;
      }

      setPhase(PHASES.SAVING);
      setStatus(hasTranscript ? 'Saving structured log...' : 'Saving runtime diagnostics...', false);
      pushDebugEvent(
        'call.finalize_requested',
        {
          call_id: pending.callId,
          scenario_id: pending.scenarioId,
          model_id: pending.modelId || null,
          transcript_turn_count: pending.transcriptTurns.length,
          runtime_event_count: Array.isArray(pending.runtimeEvents) ? pending.runtimeEvents.length : 0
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
            model_id: pending.modelId,
            model_provider: pending.modelProvider,
            runtime_transport: pending.runtimeTransport,
            started_at: pending.startedAt,
            ended_at: pending.stoppedAt || new Date().toISOString(),
            transcript_turns: pending.transcriptTurns,
            runtime_events: Array.isArray(pending.runtimeEvents) ? pending.runtimeEvents : [],
            stop_reason: pending.stopReason || null,
            livekit_failure_reason: pending.livekitFailureReason || null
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

    modelSelectEl.addEventListener('change', () => {
      if (isScenarioLocked()) {
        return;
      }
      const nextValue = String(modelSelectEl.value || '').trim();
      if (!nextValue) {
        return;
      }
      state.selectedModelId = nextValue;
      renderModels();
      renderScenarios();
      renderControls();
      pushDebugEvent('model.selected', { model_id: state.selectedModelId }, { category: 'lifecycle' });
    });

    if (sarvamModelSelectEl) {
      sarvamModelSelectEl.addEventListener('change', () => {
        if (isScenarioLocked()) {
          return;
        }
        const nextModel = String(sarvamModelSelectEl.value || '').trim();
        if (!nextModel) {
          return;
        }
        state.sarvamTtsModel = nextModel;
        state.sarvamVoiceGender = 'Male';
        renderModels();
      });
    }

    if (sarvamVoiceSelectEl) {
      sarvamVoiceSelectEl.addEventListener('change', () => {
        if (isScenarioLocked()) {
          return;
        }
        const nextGender = String(sarvamVoiceSelectEl.value || '').trim();
        if (!nextGender) {
          return;
        }
        state.sarvamVoiceGender = nextGender;
      });
    }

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
      setStatus('Loading models and scenarios...', false);
      renderTranscript();
      renderStructuredExtraction(null);
      renderDebugEvents();
      pushDebugEvent('app.init.start', null, { category: 'lifecycle' });
      try {
        await loadModels();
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
