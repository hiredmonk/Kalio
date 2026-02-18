import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildCallContext,
  createStageSampler,
  maskCaller,
  sanitizeCaller,
  shouldLogDebug,
  summarizeFrame
} from '../src/logging.js';

test('maskCaller and sanitizeCaller enforce caller policy', () => {
  assert.equal(maskCaller('+91 9876543210'), '********3210');
  assert.equal(sanitizeCaller('+91 9876543210', 'mask'), '********3210');
  assert.equal(sanitizeCaller('+91 9876543210', 'raw'), '+91 9876543210');
  assert.equal(sanitizeCaller('+91 9876543210', 'none'), null);
  assert.equal(sanitizeCaller('', 'mask'), null);
});

test('buildCallContext includes masked caller by default', () => {
  const context = buildCallContext({
    component: 'server',
    source: 'exotel',
    callId: 'call_1',
    streamId: 'stream_1',
    fromNumber: '+91 9876543210',
    callerPolicy: 'mask'
  });

  assert.deepEqual(context, {
    component: 'server',
    source: 'exotel',
    call_id: 'call_1',
    stream_id: 'stream_1',
    caller: '********3210'
  });
});

test('shouldLogDebug supports callFlowDebug flag and debug areas', () => {
  assert.equal(shouldLogDebug({ callFlowDebug: true }, 'call_flow'), true);
  assert.equal(shouldLogDebug({ callFlowDebug: false, logDebugAreas: 'call_flow' }, 'call_flow'), true);
  assert.equal(shouldLogDebug({ callFlowDebug: false, logDebugAreas: 'pipeline' }, 'call_flow'), false);
  assert.equal(shouldLogDebug({ callFlowDebug: false, logDebugAreas: '*' }, 'call_flow'), true);
});

test('createStageSampler samples first and every Nth event', () => {
  const shouldSample = createStageSampler(3);
  assert.equal(shouldSample('audio'), true);
  assert.equal(shouldSample('audio'), false);
  assert.equal(shouldSample('audio'), true);
  assert.equal(shouldSample('audio'), false);
  assert.equal(shouldSample('audio'), false);
  assert.equal(shouldSample('audio'), true);
});

test('summarizeFrame returns metadata without raw payloads', () => {
  const frame = {
    type: 'input.audio',
    callId: 'call_1',
    streamId: 'stream_1',
    audioBase64: 'QUJDREVGRw==',
    transcript: 'hello',
    digit: '5'
  };

  const summary = summarizeFrame(frame);
  assert.equal(summary.frame_type, 'input.audio');
  assert.equal(summary.call_id, 'call_1');
  assert.equal(summary.stream_id, 'stream_1');
  assert.equal(summary.has_audio, true);
  assert.equal(summary.audio_b64_chars, 12);
  assert.equal(summary.transcript_chars, 5);
  assert.equal(summary.dtmf_digit, '5');
  assert.equal('audioBase64' in summary, false);
  assert.equal('transcript' in summary, false);
});
