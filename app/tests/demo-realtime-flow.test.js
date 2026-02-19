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
  assert.match(html, /allowWorkerManagedUnpromptedResponse/);
  assert.match(html, /sendResponseCancel\('barge_in_user_transcript'\)/);
  assert.match(html, /activeResponseId/);
  assert.match(html, /response.cancel.skipped_no_active/);
  assert.match(html, /response.cancel.skipped_throttled/);
  assert.match(html, /user.turn_rejected/);
  assert.match(html, /setTurnState\(TURN_STATES\.ASSISTANT_RESPONDING, 'response_created'\)/);
  assert.match(html, /setTurnState\(TURN_STATES\.AWAITING_USER_SPEECH, 'response_done'\)/);
});

test('demo livekit flow gates greeting on readiness and stops with typed unavailability reason', () => {
  const html = renderDemoPage();

  assert.match(html, /topic: 'agent-control'/);
  assert.match(html, /topic && topic !== 'agent-events'/);
  assert.match(html, /worker_turn_control/);
  assert.match(html, /livekit\.turn_control\.mode/);
  assert.match(html, /if \(state\.livekitBrowserLocalSttEnabled\) \{/);
  assert.match(html, /livekit\.local_stt_disabled/);
  assert.match(html, /agent.state_changed/);
  assert.match(html, /LIVEKIT_AGENT_READY_TIMEOUT_MS_DEFAULT = 25000/);
  assert.match(html, /scheduleLivekitAgentReadyTimeout\(/);
  assert.match(html, /maybeSendInitialGreetingAfterLivekitReady/);
  assert.match(html, /livekit\.initial_greeting_waiting_for_agent/);
  assert.match(html, /livekit\.agent_ready_waiting/);
  assert.match(html, /config_invalid_sarvam_voice/);
  assert.match(html, /livekit\.worker_config_invalid/);
  assert.match(html, /livekit\.agent_unavailable/);
  assert.match(html, /failure_reason: 'worker_not_joined'/);
  assert.match(html, /stopDemoCall\(\s*'livekit_agent_unavailable_timeout'/);
  assert.match(html, /LIVEKIT_WORKER_TRANSCRIPT_WATCHDOG_MS = 12000/);
  assert.match(html, /LIVEKIT_WORKER_TRANSCRIPT_WATCHDOG_INITIAL_MS = 20000/);
  assert.match(html, /LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK_DEFAULT = true/);
  assert.match(html, /livekit\.worker_transcript_watchdog\.timeout/);
  assert.match(html, /worker_transcript_watchdog_initial_ms/);
  assert.match(html, /awaiting_elapsed_ms/);
  assert.match(html, /livekit\.local_stt_fallback_enabled/);
  assert.match(html, /livekit\.local_stt_fallback_blocked/);
  assert.match(html, /disable_browser_local_stt_fallback/);
  assert.match(html, /stt_provider/);
  assert.match(html, /startLocalSpeechRecognitionForLivekit\('worker_fallback:/);
  assert.match(html, /livekit\.mic_track\.published/);
  assert.match(html, /livekit\.uplink\.stats\.sample/);
  assert.match(html, /runtime_events: Array\.isArray\(pending\.runtimeEvents\) \? pending\.runtimeEvents : \[\]/);
  assert.match(html, /livekit\.stt\.transcript\.final/);
});
