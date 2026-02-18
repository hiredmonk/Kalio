import { FrameDirection } from './frames.js';
import { summarizeFrame } from './logging.js';

export class Pipeline {
  constructor(processors = [], { logger = null, debugEnabled = false } = {}) {
    this.processors = Array.isArray(processors) ? processors : [];
    this.logger = logger;
    this.debugEnabled = Boolean(debugEnabled);
    this.ready = false;
  }

  async setup(context = {}) {
    if (this.ready) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'pipeline',
            stage: 'pipeline_setup_skipped',
            call_id: context.callId,
            source: context.source || 'unknown'
          },
          'Pipeline setup skipped (already ready)'
        );
      }
      return;
    }

    this.logger?.info?.(
      {
        component: 'pipeline',
        stage: 'pipeline_setup_started',
        call_id: context.callId,
        source: context.source || 'unknown',
        processor_count: this.processors.length
      },
      'Pipeline setup started'
    );

    for (const processor of this.processors) {
      if (typeof processor?.setup === 'function') {
        await processor.setup(context);
      }
    }
    this.ready = true;

    this.logger?.info?.(
      {
        component: 'pipeline',
        stage: 'pipeline_setup_completed',
        call_id: context.callId,
        source: context.source || 'unknown',
        processor_count: this.processors.length
      },
      'Pipeline setup completed'
    );
  }

  async cleanup(context = {}) {
    this.logger?.info?.(
      {
        component: 'pipeline',
        stage: 'pipeline_cleanup_started',
        call_id: context.callId,
        source: context.source || 'unknown',
        processor_count: this.processors.length
      },
      'Pipeline cleanup started'
    );

    const processors = [...this.processors].reverse();
    for (const processor of processors) {
      if (typeof processor?.cleanup === 'function') {
        await processor.cleanup(context);
      }
    }
    this.ready = false;

    this.logger?.info?.(
      {
        component: 'pipeline',
        stage: 'pipeline_cleanup_completed',
        call_id: context.callId,
        source: context.source || 'unknown'
      },
      'Pipeline cleanup completed'
    );
  }

  async push(frame, direction = FrameDirection.DOWNSTREAM, context = {}) {
    const chain =
      direction === FrameDirection.UPSTREAM ? [...this.processors].reverse() : this.processors;
    let current = frame;

    if (this.debugEnabled) {
      this.logger?.debug?.(
        {
          component: 'pipeline',
          stage: 'pipeline_push_received',
          call_id: context.callId,
          source: context.source || 'unknown',
          direction,
          ...summarizeFrame(frame)
        },
        'Pipeline frame push received'
      );
    }

    for (const processor of chain) {
      if (current === null) {
        if (this.debugEnabled) {
          this.logger?.debug?.(
            {
              component: 'pipeline',
              stage: 'pipeline_push_stopped',
              call_id: context.callId,
              source: context.source || 'unknown',
              direction
            },
            'Pipeline frame chain stopped (null frame)'
          );
        }
        break;
      }
      if (typeof processor?.handle !== 'function') {
        if (this.debugEnabled) {
          this.logger?.debug?.(
            {
              component: 'pipeline',
              stage: 'pipeline_processor_skipped',
              call_id: context.callId,
              source: context.source || 'unknown',
              direction
            },
            'Pipeline processor skipped (no handle function)'
          );
        }
        continue;
      }
      current = await processor.handle(current, { ...context, direction });
    }

    if (this.debugEnabled) {
      this.logger?.debug?.(
        {
          component: 'pipeline',
          stage: 'pipeline_push_completed',
          call_id: context.callId,
          source: context.source || 'unknown',
          direction,
          ...summarizeFrame(current)
        },
        'Pipeline frame push completed'
      );
    }

    return current;
  }
}
