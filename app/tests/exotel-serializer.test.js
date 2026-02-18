import test from 'node:test';
import assert from 'node:assert/strict';

import { ExotelSerializer } from '../src/serializers/exotel-serializer.js';

function createMockLogger() {
  const entries = [];

  function push(level, payload, message) {
    entries.push({
      level,
      payload: payload || {},
      message: message || ''
    });
  }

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

test('ExotelSerializer deserializes start event', async () => {
  const serializer = new ExotelSerializer();
  const frame = await serializer.deserialize(
    JSON.stringify({
      event: 'start',
      start: {
        call_id: 'call_123',
        from: '+919876543210',
        streamSid: 'stream_1'
      }
    })
  );

  assert.equal(frame.type, 'session.start');
  assert.equal(frame.callId, 'call_123');
  assert.equal(frame.fromNumber, '+919876543210');
  assert.equal(frame.streamId, 'stream_1');
});

test('ExotelSerializer deserializes media payload to input audio frame', async () => {
  const serializer = new ExotelSerializer();
  const frame = await serializer.deserialize(
    JSON.stringify({
      event: 'media',
      streamSid: 'stream_1',
      media: {
        payload: 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldY'
      }
    })
  );

  assert.equal(frame.type, 'input.audio');
  assert.equal(frame.streamId, 'stream_1');
  assert.equal(frame.audioBase64, 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldY');
});

test('ExotelSerializer deserializes dtmf and stop events', async () => {
  const serializer = new ExotelSerializer();
  const dtmf = await serializer.deserialize(
    JSON.stringify({
      event: 'dtmf',
      streamSid: 'stream_1',
      dtmf: { digit: '5' }
    })
  );
  const stop = await serializer.deserialize(
    JSON.stringify({
      event: 'stop',
      streamSid: 'stream_1',
      call_id: 'call_123'
    })
  );

  assert.equal(dtmf.type, 'input.dtmf');
  assert.equal(dtmf.digit, '5');
  assert.equal(stop.type, 'session.stop');
  assert.equal(stop.callId, 'call_123');
});

test('ExotelSerializer serializes output audio and interruption frames', async () => {
  const serializer = new ExotelSerializer({ outboundEventName: 'media' });
  const audioPayload = await serializer.serialize({
    type: 'output.audio',
    streamId: 'stream_1',
    audioBase64: 'QUJDREVGR0g='
  });
  const interruptionPayload = await serializer.serialize({
    type: 'interruption',
    streamId: 'stream_1'
  });

  assert.deepEqual(JSON.parse(audioPayload), {
    event: 'media',
    streamSid: 'stream_1',
    media: { payload: 'QUJDREVGR0g=' }
  });
  assert.deepEqual(JSON.parse(interruptionPayload), {
    event: 'clear',
    streamSid: 'stream_1'
  });
});

test('ExotelSerializer logs metadata without raw audio payload contents', async () => {
  const logger = createMockLogger();
  const serializer = new ExotelSerializer({
    outboundEventName: 'media',
    logger,
    debugEnabled: true,
    sampleAudioEvery: 1
  });

  await serializer.deserialize(
    JSON.stringify({
      event: 'media',
      streamSid: 'stream_1',
      media: {
        payload: 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldY'
      }
    })
  );

  await serializer.serialize({
    type: 'output.audio',
    streamId: 'stream_1',
    audioBase64: 'QUJDREVGR0g='
  });

  const debugEntries = logger.entries.filter((entry) => entry.level === 'debug');
  assert.ok(debugEntries.length > 0);
  const serialized = JSON.stringify(debugEntries.map((entry) => entry.payload));
  assert.match(serialized, /audio_b64_chars/);
  assert.doesNotMatch(serialized, /QUJDREVGR0hJSktMTU5PUFFSU1RVVldY/);
  assert.doesNotMatch(serialized, /QUJDREVGR0g=/);
});
