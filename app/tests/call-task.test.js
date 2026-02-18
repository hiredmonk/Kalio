import test from 'node:test';
import assert from 'node:assert/strict';

import { CallTask } from '../src/call-task.js';
import { createInputAudioFrame } from '../src/frames.js';
import { Pipeline } from '../src/pipeline.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class RecordingProcessor {
  constructor() {
    this.frames = [];
    this.setupCalls = 0;
    this.cleanupCalls = 0;
  }

  async setup() {
    this.setupCalls += 1;
  }

  async handle(frame) {
    this.frames.push(frame.type);
    return frame;
  }

  async cleanup() {
    this.cleanupCalls += 1;
  }
}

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

test('CallTask starts, pushes frames, and stops with lifecycle callbacks', async () => {
  const processor = new RecordingProcessor();
  const pipeline = new Pipeline([processor]);
  const lifecycle = [];

  const task = new CallTask({
    callId: 'call_1',
    pipeline,
    heartbeatMs: 0,
    idleTimeoutMs: 0,
    onStarted: async () => lifecycle.push('started'),
    onFinished: async ({ reason }) => lifecycle.push(`finished:${reason}`)
  });

  await task.start();
  await task.push(createInputAudioFrame({ audioBase64: 'QUJDREVGRw==' }));
  await task.stop('manual');

  assert.deepEqual(lifecycle, ['started', 'finished:manual']);
  assert.deepEqual(processor.frames, ['session.start', 'input.audio', 'session.stop']);
  assert.equal(processor.setupCalls, 1);
  assert.equal(processor.cleanupCalls, 1);
});

test('CallTask auto-stops on idle timeout when enabled', async () => {
  const processor = new RecordingProcessor();
  const pipeline = new Pipeline([processor]);
  const signals = [];

  const task = new CallTask({
    callId: 'call_2',
    pipeline,
    heartbeatMs: 0,
    idleTimeoutMs: 30,
    idleCheckMs: 10,
    cancelOnIdleTimeout: true,
    onIdleTimeout: async () => signals.push('idle'),
    onFinished: async ({ reason }) => signals.push(`finished:${reason}`)
  });

  await task.start();
  await sleep(90);

  assert.equal(task.stopped, true);
  assert.match(signals.join(','), /idle/);
  assert.match(signals.join(','), /finished:idle_timeout/);
  assert.deepEqual(processor.frames, ['session.start', 'session.stop']);
});

test('CallTask emits structured lifecycle logs', async () => {
  const processor = new RecordingProcessor();
  const pipeline = new Pipeline([processor]);
  const logger = createMockLogger();

  const task = new CallTask({
    callId: 'call_3',
    pipeline,
    logger,
    source: 'exotel',
    debugEnabled: true,
    heartbeatMs: 0,
    idleTimeoutMs: 0
  });

  await task.start();
  await task.push(createInputAudioFrame({ audioBase64: 'QUJDREVGRw==' }));
  await task.stop('manual');

  const stages = logger.entries.map((item) => item.payload?.stage).filter(Boolean);

  assert.match(stages.join(','), /task_start_requested/);
  assert.match(stages.join(','), /task_started/);
  assert.match(stages.join(','), /task_push_received/);
  assert.match(stages.join(','), /task_stop_requested/);
  assert.match(stages.join(','), /task_stopped/);
});
