import test from 'node:test';
import assert from 'node:assert/strict';

import { renderDemoPage } from '../src/demo-page.js';

test('demo realtime flow keeps server_vad as the only user-turn driver', () => {
  const html = renderDemoPage();

  assert.match(html, /turn_detection: \{ type: 'server_vad' \}/);
  assert.match(html, /conversation\.item\.input_audio_transcription\.completed/);
  assert.doesNotMatch(html, /requestAssistantResponse\('after_user_transcript'\)/);
});

test('demo realtime flow keeps one-shot greeting and guarded barge-in cancel', () => {
  const html = renderDemoPage();

  assert.match(html, /requestAssistantResponse\('initial_greeting'\)/);
  assert.match(html, /sendResponseCancel\('barge_in_user_transcript'\)/);
  assert.match(html, /activeResponseId/);
  assert.match(html, /response.cancel.skipped_no_active/);
  assert.match(html, /response.cancel.skipped_throttled/);
  assert.match(html, /user.turn_rejected/);
  assert.match(html, /setTurnState\(TURN_STATES\.ASSISTANT_RESPONDING, 'response_created'\)/);
  assert.match(html, /setTurnState\(TURN_STATES\.AWAITING_USER_SPEECH, 'response_done'\)/);
});
