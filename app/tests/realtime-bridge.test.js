import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import { RealtimeBridge } from '../src/realtime-bridge.js';

class FakeSocket extends EventEmitter {
  constructor() {
    super();
    this.sent = [];
    this.readyState = 1;
  }

  send(payload) {
    this.sent.push(payload);
  }

  close() {
    this.readyState = 3;
  }
}

function createMockLogger() {
  const entries = [];
  const push = (level, payload, message) => {
    entries.push({ level, payload: payload || {}, message: message || '' });
  };
  return {
    entries,
    info(payload, message) {
      push('info', payload, message);
    },
    warn(payload, message) {
      push('warn', payload, message);
    },
    error(payload, message) {
      push('error', payload, message);
    },
    debug(payload, message) {
      push('debug', payload, message);
    }
  };
}

function decodeTypes(fakeSocket) {
  return fakeSocket.sent.map((payload) => JSON.parse(String(payload || '{}')).type);
}

function createBridgeHarness() {
  const logger = createMockLogger();
  const bridge = new RealtimeBridge({
    callState: {
      callId: 'call_1',
      streamId: 'stream_1',
      transcriptLines: []
    },
    config: {
      openaiConfigured: true,
      openaiRealtimeModel: 'gpt-realtime-mini',
      openaiApiKey: 'test',
      openaiVoice: 'alloy',
      exotelAudioCodec: 'pcm16'
    },
    agentConfig: {
      business_name: 'Acme',
      agent_name: 'Asha'
    },
    logger,
    debugEnabled: true
  });

  const socket = new FakeSocket();
  bridge.openaiSocket = socket;
  bridge.open = true;
  bridge.registerOpenAiHandlers();
  return { bridge, socket, logger };
}

test('RealtimeBridge sends one cancel per active response and skips when inactive', () => {
  const { bridge, socket } = createBridgeHarness();

  bridge.pendingAssistantReason = 'manual_test';
  socket.emit('message', JSON.stringify({ type: 'response.created', response: { id: 'resp_1' } }));
  bridge.aiSpeaking = true;

  bridge.forwardCallerAudio('QUJD');
  bridge.forwardCallerAudio('REVG');
  socket.emit('message', JSON.stringify({ type: 'response.cancelled' }));
  bridge.forwardCallerAudio('R0hJ');

  const types = decodeTypes(socket);
  assert.equal(types.filter((type) => type === 'response.cancel').length, 1);
  assert.equal(types.filter((type) => type === 'input_audio_buffer.append').length, 3);
});

test('RealtimeBridge does not cancel when no active response exists', () => {
  const { bridge, socket } = createBridgeHarness();

  bridge.aiSpeaking = true;
  bridge.forwardCallerAudio('QUJD');

  const types = decodeTypes(socket);
  assert.equal(types.filter((type) => type === 'response.cancel').length, 0);
  assert.equal(types.filter((type) => type === 'input_audio_buffer.append').length, 1);
});

test('RealtimeBridge rejects short echo-like transcripts and duplicate user transcripts', () => {
  const { bridge, socket } = createBridgeHarness();

  bridge.pendingAssistantReason = 'manual_test';
  bridge.openaiSocket.emit('message', JSON.stringify({ type: 'response.created', response: { id: 'resp_2' } }));
  bridge.openaiSocket.emit(
    'message',
    JSON.stringify({
      type: 'response.audio_transcript.done',
      transcript: 'Namaste, aapka budget range kya hai?'
    })
  );
  bridge.openaiSocket.emit(
    'message',
    JSON.stringify({
      type: 'conversation.item.input_audio_transcription.completed',
      transcript: 'Namaste'
    })
  );
  bridge.openaiSocket.emit('message', JSON.stringify({ type: 'response.done' }));
  bridge.openaiSocket.emit(
    'message',
    JSON.stringify({
      type: 'conversation.item.input_audio_transcription.completed',
      transcript: 'Budget 80 lakh'
    })
  );
  bridge.openaiSocket.emit(
    'message',
    JSON.stringify({
      type: 'conversation.item.input_audio_transcription.completed',
      transcript: 'Budget 80 lakh'
    })
  );

  assert.deepEqual(bridge.callState.transcriptLines, ['Budget 80 lakh']);
  const types = decodeTypes(socket);
  assert.equal(types.filter((type) => type === 'response.create').length, 1);
});

test('RealtimeBridge reconciles cancel state when OpenAI reports no active response', () => {
  const { bridge } = createBridgeHarness();

  bridge.pendingAssistantReason = 'manual_test';
  bridge.openaiSocket.emit('message', JSON.stringify({ type: 'response.created', response: { id: 'resp_3' } }));
  bridge.aiSpeaking = true;
  bridge.forwardCallerAudio('QUJD');
  assert.equal(bridge.cancelInFlight, true);
  assert.equal(bridge.activeResponseId, 'resp_3');

  bridge.openaiSocket.emit(
    'message',
    JSON.stringify({
      type: 'error',
      error: { message: 'Cancellation failed: no active response found' }
    })
  );

  assert.equal(bridge.cancelInFlight, false);
  assert.equal(bridge.activeResponseId, null);
});

test('RealtimeBridge sends manual response.create after accepted transcript', () => {
  const { bridge, socket } = createBridgeHarness();

  bridge.openaiSocket.emit(
    'message',
    JSON.stringify({
      type: 'conversation.item.input_audio_transcription.completed',
      transcript: 'Mera budget 80 lakh hai'
    })
  );

  const types = decodeTypes(socket);
  assert.equal(types.filter((type) => type === 'response.create').length, 1);
});

test('RealtimeBridge queues manual response.create until active response finishes', () => {
  const { bridge, socket } = createBridgeHarness();

  bridge.pendingAssistantReason = 'initial_test';
  bridge.openaiSocket.emit('message', JSON.stringify({ type: 'response.created', response: { id: 'resp_5' } }));

  bridge.openaiSocket.emit(
    'message',
    JSON.stringify({
      type: 'conversation.item.input_audio_transcription.completed',
      transcript: 'Budget 90 lakh'
    })
  );

  let types = decodeTypes(socket);
  assert.equal(types.filter((type) => type === 'response.create').length, 0);

  bridge.openaiSocket.emit('message', JSON.stringify({ type: 'response.done' }));
  types = decodeTypes(socket);
  assert.equal(types.filter((type) => type === 'response.create').length, 1);
});
