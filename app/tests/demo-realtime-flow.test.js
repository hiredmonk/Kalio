import test from 'node:test';
import assert from 'node:assert/strict';

import { renderDemoPage } from '../src/demo-page.js';

test('demo realtime flow keeps server_vad but disables VAD auto-response', () => {
  const html = renderDemoPage();

  assert.match(html, /turn_detection: \{ type: 'server_vad', create_response: false \}/);
  assert.match(html, /conversation\.item\.input_audio_transcription\.completed/);
  assert.match(html, /requestAssistantResponse\('after_user_transcript'\)/);
});

test('demo realtime flow keeps one-shot greeting with manual post-user create', () => {
  const html = renderDemoPage();

  assert.match(html, /requestAssistantResponse\('initial_greeting'\)/);
  assert.match(html, /requestAssistantResponse\('after_user_transcript'\)/);
  assert.match(html, /assistant.unexpected_response_created/);
  assert.match(html, /sendResponseCancel\('barge_in_user_transcript'\)/);
  assert.match(html, /activeResponseId/);
  assert.match(html, /response.cancel.skipped_no_active/);
  assert.match(html, /response.cancel.skipped_throttled/);
  assert.match(html, /user.turn_rejected/);
  assert.match(html, /setTurnState\(TURN_STATES\.ASSISTANT_RESPONDING, 'response_created'\)/);
  assert.match(html, /setTurnState\(TURN_STATES\.AWAITING_USER_SPEECH, 'response_done'\)/);
});

test('demo livekit flow waits for agent readiness and fails fast when unavailable', () => {
  const html = renderDemoPage();

  assert.match(html, /topic: 'agent-control'/);
  assert.match(html, /topic && topic !== 'agent-events'/);
  assert.match(html, /scheduleLivekitAgentReadyTimeout\(/);
  assert.match(html, /livekit\.agent_ready_waiting/);
  assert.match(html, /livekit\.agent_unavailable/);
  assert.match(html, /stopDemoCall\('livekit_agent_unavailable_timeout'/);
});
