import test from 'node:test';
import assert from 'node:assert/strict';

import { renderDemoPage } from '../src/demo-page.js';

function extractInlineScript(html) {
  const match = String(html || '').match(/<script>([\s\S]*?)<\/script>/i);
  if (!match) {
    throw new Error('Inline script not found in demo page HTML');
  }
  return match[1];
}

function flushPromises(ticks = 10) {
  let chain = Promise.resolve();
  for (let index = 0; index < ticks; index += 1) {
    chain = chain.then(() => new Promise((resolve) => setImmediate(resolve)));
  }
  return chain;
}

function createJsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body);
    }
  };
}

class MockClassList {
  constructor() {
    this.values = new Set();
  }

  add(value) {
    this.values.add(String(value));
  }

  remove(value) {
    this.values.delete(String(value));
  }
}

class MockScenarioButton {
  constructor(scenarioId) {
    this.scenarioId = scenarioId;
    this.listeners = new Map();
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type).push(handler);
  }

  getAttribute(name) {
    if (name === 'data-scenario-id') {
      return this.scenarioId;
    }
    return null;
  }
}

class MockElement {
  constructor(id) {
    this.id = id;
    this.innerHTML = '';
    this.textContent = '';
    this.disabled = false;
    this.value = '';
    this.listeners = new Map();
    this.classList = new MockClassList();
    this.style = {};
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.srcObject = null;
    this.onplaying = null;
    this.onpause = null;
    this.onended = null;
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type).push(handler);
  }

  querySelectorAll(selector) {
    if (this.id === 'scenario-grid' && selector === '.scenario-btn') {
      const buttons = [];
      const buttonRegex = /class="scenario-btn[^"]*" data-scenario-id="([^"]+)"/g;
      let match = buttonRegex.exec(this.innerHTML);
      while (match) {
        buttons.push(new MockScenarioButton(match[1]));
        match = buttonRegex.exec(this.innerHTML);
      }
      return buttons;
    }

    if (this.id === 'logs' && selector === '.log-row[data-call-id]') {
      return [];
    }

    return [];
  }

  click() {
    const handlers = this.listeners.get('click') || [];
    for (const handler of handlers) {
      handler({ target: this });
    }
  }
}

function createDomEnvironment() {
  const ids = [
    'transcript',
    'model-select',
    'model-note',
    'scenario-grid',
    'status-text',
    'live-dot',
    'summary-grid',
    'logs',
    'start-btn',
    'stop-btn',
    'new-call-btn',
    'scenario-hint',
    'remote-audio',
    'copy-debug-btn',
    'debug-events',
    'sarvam-voice-picker',
    'sarvam-model-select',
    'sarvam-voice-select'
  ];

  const elements = new Map(ids.map((id) => [id, new MockElement(id)]));
  const windowListeners = new Map();

  const document = {
    getElementById(id) {
      if (!elements.has(id)) {
        throw new Error('Missing element for id "' + id + '"');
      }
      return elements.get(id);
    }
  };

  const window = {
    addEventListener(type, handler) {
      if (!windowListeners.has(type)) {
        windowListeners.set(type, []);
      }
      windowListeners.get(type).push(handler);
    }
  };

  const navigator = {
    mediaDevices: {
      async getUserMedia() {
        return {
          getTracks() {
            return [];
          },
          getAudioTracks() {
            return [];
          }
        };
      }
    }
  };

  return {
    elements,
    document,
    window,
    navigator
  };
}

test('renderDemoPage emits syntactically valid inline script', () => {
  const html = renderDemoPage();
  const script = extractInlineScript(html);

  assert.doesNotThrow(() => {
    // eslint-disable-next-line no-new-func
    new Function(script);
  });
});

test('renderDemoPage runtime renders 4 scenarios and Start triggers session creation', async () => {
  const html = renderDemoPage();
  const script = extractInlineScript(html);
  const env = createDomEnvironment();
  const fetchCalls = [];

  const scenariosPayload = [
    {
      id: 'flat_outbound',
      label: 'Flat Outbound',
      property_type: 'flat',
      agent_mode: 'outbound_caller',
      direction: 'outbound',
      goal: 'Qualify buyer and book callback.'
    },
    {
      id: 'flat_inbound',
      label: 'Flat Inbound',
      property_type: 'flat',
      agent_mode: 'inbound_receiver',
      direction: 'inbound',
      goal: 'Capture requirements and suggest best-fit flat.'
    },
    {
      id: 'plot_outbound',
      label: 'Plot Outbound',
      property_type: 'plot',
      agent_mode: 'outbound_caller',
      direction: 'outbound',
      goal: 'Confirm plot interest and callback slot.'
    },
    {
      id: 'plot_inbound',
      label: 'Plot Inbound',
      property_type: 'plot',
      agent_mode: 'inbound_receiver',
      direction: 'inbound',
      goal: 'Answer FAQs and move lead to site visit.'
    }
  ];
  const modelsPayload = [
    {
      id: 'openai_realtime_mini',
      label: 'OpenAI GPT Realtime Mini',
      provider: 'openai',
      runtime_transport: 'web_webrtc',
      connection_type: 'openai_webrtc',
      is_default: true,
      available: true,
      unavailable_reason: null
    }
  ];

  const fetch = async (url, options = {}) => {
    fetchCalls.push({
      url: String(url),
      options
    });

    if (url === '/api/scenarios') {
      return createJsonResponse(scenariosPayload, 200);
    }

    if (url === '/api/models') {
      return createJsonResponse(modelsPayload, 200);
    }

    if (url === '/api/calls?source=browser&limit=20') {
      return createJsonResponse([], 200);
    }

    if (url === '/api/voice/session') {
      return createJsonResponse('Session create failed', 500);
    }

    throw new Error('Unexpected fetch call to ' + url);
  };

  class MockRTCPeerConnection {}

  // eslint-disable-next-line no-new-func
  const runInlineScript = new Function(
    'document',
    'window',
    'navigator',
    'fetch',
    'RTCPeerConnection',
    script
  );

  runInlineScript(env.document, env.window, env.navigator, fetch, MockRTCPeerConnection);
  await flushPromises(20);

  const scenarioGridHtml = env.elements.get('scenario-grid').innerHTML;
  const visibleScenarioButtons = (scenarioGridHtml.match(/class="scenario-btn/g) || []).length;
  assert.equal(visibleScenarioButtons, 4);

  const debugEventsHtml = env.elements.get('debug-events').innerHTML;
  assert.match(debugEventsHtml, /app\.init\.ready|app\.init\.start|phase\.changed/);

  const startBtn = env.elements.get('start-btn');
  startBtn.click();
  await flushPromises(20);

  assert.ok(
    fetchCalls.some((call) => call.url === '/api/voice/session' && call.options?.method === 'POST'),
    'Expected Start Voice Demo click to call /api/voice/session with POST'
  );
  const sessionCall = fetchCalls.find((call) => call.url === '/api/voice/session');
  assert.ok(sessionCall, 'Expected session call payload');
  const sessionBody = JSON.parse(String(sessionCall.options?.body || '{}'));
  assert.equal(sessionBody.model_id, 'openai_realtime_mini');

  const statusText = env.elements.get('status-text').textContent;
  assert.match(statusText, /Session create failed|Unable to start call/);
});
