import { createSessionStartFrame, createSessionStopFrame, FrameDirection } from './frames.js';
import { summarizeFrame } from './logging.js';

const NOOP_ASYNC = async () => {};

export class CallTask {
  constructor({
    callId,
    pipeline,
    logger = null,
    source = 'exotel',
    debugEnabled = false,
    heartbeatMs = 10_000,
    idleTimeoutMs = 5 * 60_000,
    idleCheckMs = 5_000,
    cancelOnIdleTimeout = true,
    onStarted = NOOP_ASYNC,
    onFinished = NOOP_ASYNC,
    onHeartbeat = NOOP_ASYNC,
    onIdleTimeout = NOOP_ASYNC,
    onError = NOOP_ASYNC
  }) {
    if (!pipeline) {
      throw new Error('CallTask requires a pipeline');
    }

    this.callId = callId;
    this.pipeline = pipeline;
    this.logger = logger;
    this.source = source;
    this.debugEnabled = Boolean(debugEnabled);
    this.heartbeatMs = heartbeatMs;
    this.idleTimeoutMs = idleTimeoutMs;
    this.idleCheckMs = idleCheckMs;
    this.cancelOnIdleTimeout = cancelOnIdleTimeout;

    this.onStarted = onStarted;
    this.onFinished = onFinished;
    this.onHeartbeat = onHeartbeat;
    this.onIdleTimeout = onIdleTimeout;
    this.onError = onError;

    this.started = false;
    this.stopped = false;
    this.lastActivityTs = Date.now();
    this.heartbeatTimer = null;
    this.idleTimer = null;
  }

  touch() {
    this.lastActivityTs = Date.now();
  }

  async start(startFrame = null) {
    if (this.started) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'task',
            stage: 'task_start_skipped',
            source: this.source,
            call_id: this.callId
          },
          'Call task start skipped (already started)'
        );
      }
      return;
    }

    this.started = true;
    this.stopped = false;
    this.touch();

    const initialFrame = startFrame || createSessionStartFrame({ callId: this.callId });

    try {
      this.logger?.info?.(
        {
          component: 'task',
          stage: 'task_start_requested',
          source: this.source,
          call_id: this.callId,
          ...summarizeFrame(initialFrame)
        },
        'Call task start requested'
      );
      await this.pipeline.setup(this.#context());
      await this.pipeline.push(initialFrame, FrameDirection.DOWNSTREAM, this.#context());
      this.#startTimers();
      await this.onStarted({ callId: this.callId, frame: initialFrame });

      this.logger?.info?.(
        {
          component: 'task',
          stage: 'task_started',
          source: this.source,
          call_id: this.callId
        },
        'Call task started'
      );
    } catch (error) {
      await this.#handleError(error);
      throw error;
    }
  }

  async push(frame, direction = FrameDirection.DOWNSTREAM) {
    if (!this.started || this.stopped) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'task',
            stage: 'task_push_ignored',
            source: this.source,
            call_id: this.callId,
            direction,
            started: this.started,
            stopped: this.stopped,
            ...summarizeFrame(frame)
          },
          'Call task push ignored'
        );
      }
      return null;
    }

    this.touch();
    try {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'task',
            stage: 'task_push_received',
            source: this.source,
            call_id: this.callId,
            direction,
            ...summarizeFrame(frame)
          },
          'Call task received frame'
        );
      }
      return await this.pipeline.push(frame, direction, this.#context());
    } catch (error) {
      await this.#handleError(error);
      return null;
    }
  }

  async stop(reason = 'normal') {
    if (!this.started || this.stopped) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'task',
            stage: 'task_stop_skipped',
            source: this.source,
            call_id: this.callId,
            reason
          },
          'Call task stop skipped'
        );
      }
      return;
    }

    this.stopped = true;
    this.#clearTimers();

    const stopFrame = createSessionStopFrame({ callId: this.callId, reason });

    this.logger?.info?.(
      {
        component: 'task',
        stage: 'task_stop_requested',
        source: this.source,
        call_id: this.callId,
        reason
      },
      'Call task stop requested'
    );

    try {
      await this.pipeline.push(stopFrame, FrameDirection.DOWNSTREAM, this.#context());
    } catch (error) {
      await this.#handleError(error);
    }

    try {
      await this.pipeline.cleanup(this.#context());
    } catch (error) {
      await this.#handleError(error);
    }

    await this.onFinished({ callId: this.callId, reason });

    this.logger?.info?.(
      {
        component: 'task',
        stage: 'task_stopped',
        source: this.source,
        call_id: this.callId,
        reason
      },
      'Call task stopped'
    );
  }

  #context() {
    return {
      callId: this.callId,
      source: this.source,
      task: this,
      logger: this.logger
    };
  }

  #startTimers() {
    if (this.heartbeatMs > 0) {
      this.heartbeatTimer = setInterval(() => {
        if (this.debugEnabled) {
          this.logger?.debug?.(
            {
              component: 'task',
              stage: 'task_heartbeat_tick',
              source: this.source,
              call_id: this.callId
            },
            'Call task heartbeat tick'
          );
        }
        void this.onHeartbeat({ callId: this.callId, at: new Date().toISOString() });
      }, this.heartbeatMs);
      this.heartbeatTimer.unref?.();
    }

    if (this.idleTimeoutMs > 0 && this.idleCheckMs > 0) {
      this.idleTimer = setInterval(() => {
        void this.#checkIdle();
      }, this.idleCheckMs);
      this.idleTimer.unref?.();
    }
  }

  #clearTimers() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.idleTimer) {
      clearInterval(this.idleTimer);
      this.idleTimer = null;
    }
  }

  async #checkIdle() {
    if (this.stopped) {
      return;
    }

    const idleMs = Date.now() - this.lastActivityTs;
    if (idleMs < this.idleTimeoutMs) {
      return;
    }

    await this.onIdleTimeout({
      callId: this.callId,
      idleMs
    });

    this.logger?.warn?.(
      {
        component: 'task',
        stage: 'task_idle_timeout',
        source: this.source,
        call_id: this.callId,
        idle_ms: idleMs
      },
      'Call task idle timeout reached'
    );

    if (this.cancelOnIdleTimeout) {
      await this.stop('idle_timeout');
    }
  }

  async #handleError(error) {
    this.logger?.error?.(
      {
        err: error,
        component: 'task',
        stage: 'task_runtime_error',
        source: this.source,
        call_id: this.callId
      },
      'CallTask runtime error'
    );
    await this.onError({ callId: this.callId, error });
  }
}
