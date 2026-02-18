import WebSocket from 'ws';

import { createOutputAudioFrame, createTranscriptFrame } from '../frames.js';
import { createStageSampler, summarizeFrame } from '../logging.js';
import { RealtimeBridge } from '../realtime-bridge.js';

export class RealtimeBridgeProcessor {
  constructor({
    socket,
    serializer,
    callState,
    config,
    agentConfig,
    logger,
    onTranscriptFrame = null,
    debugEnabled = false,
    sampleAudioEvery = 20
  }) {
    this.socket = socket;
    this.serializer = serializer;
    this.callState = callState;
    this.config = config;
    this.agentConfig = agentConfig;
    this.logger = logger;
    this.onTranscriptFrame = onTranscriptFrame;
    this.debugEnabled = Boolean(debugEnabled);
    this.connected = false;
    this.shouldSample = createStageSampler(sampleAudioEvery);

    this.bridge = new RealtimeBridge({
      callState,
      config,
      agentConfig,
      logger,
      debugEnabled: this.debugEnabled,
      sampleAudioEvery,
      onAudioDelta: async (audioBase64) => {
        await this.#forwardAssistantAudio(audioBase64);
      },
      onTranscript: (transcript) => {
        this.#forwardTranscript(transcript);
      }
    });

    this.callState.bridge = this.bridge;
  }

  async setup() {
    this.logger?.info?.(
      {
        component: 'bridge_processor',
        stage: 'processor_setup_started',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null
      },
      'Realtime bridge processor setup started'
    );
    await this.#ensureConnected();
    this.logger?.info?.(
      {
        component: 'bridge_processor',
        stage: 'processor_setup_completed',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null,
        connected: this.connected
      },
      'Realtime bridge processor setup completed'
    );
  }

  async cleanup() {
    this.logger?.info?.(
      {
        component: 'bridge_processor',
        stage: 'processor_cleanup_started',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null
      },
      'Realtime bridge processor cleanup started'
    );
    this.bridge.close();
    this.connected = false;
    this.logger?.info?.(
      {
        component: 'bridge_processor',
        stage: 'processor_cleanup_completed',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null
      },
      'Realtime bridge processor cleanup completed'
    );
  }

  async handle(frame) {
    if (!frame || typeof frame !== 'object') {
      return frame;
    }

    if (this.debugEnabled && frame.type !== 'input.audio') {
      this.logger?.debug?.(
        {
          component: 'bridge_processor',
          stage: 'processor_handle_frame',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null,
          ...summarizeFrame(frame)
        },
        'Realtime bridge processor handling frame'
      );
    }

    if (frame.type === 'session.start') {
      await this.#ensureConnected();
      this.logger?.info?.(
        {
          component: 'bridge_processor',
          stage: 'session_start_handled',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null,
          connected: this.connected
        },
        'Realtime bridge processor handled session start'
      );
      return frame;
    }

    if (frame.type === 'input.audio') {
      if (frame.streamId && !this.callState.streamId) {
        this.callState.streamId = frame.streamId;
      }
      if (frame.callId && this.callState.callId !== frame.callId) {
        this.callState.callId = frame.callId;
      }

      await this.#ensureConnected();
      this.bridge.forwardCallerAudio(frame.audioBase64);

      if (this.debugEnabled && this.shouldSample('processor_input_audio')) {
        this.logger?.debug?.(
          {
            component: 'bridge_processor',
            stage: 'input_audio_forwarded',
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null,
            audio_b64_chars: typeof frame.audioBase64 === 'string' ? frame.audioBase64.length : 0
          },
          'Realtime bridge processor forwarded caller audio'
        );
      }
      return frame;
    }

    if (frame.type === 'session.stop') {
      this.bridge.close();
      this.connected = false;
      this.logger?.info?.(
        {
          component: 'bridge_processor',
          stage: 'session_stop_handled',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null
        },
        'Realtime bridge processor handled session stop'
      );
      return frame;
    }

    return frame;
  }

  async #ensureConnected() {
    if (this.connected) {
      return true;
    }
    this.logger?.info?.(
      {
        component: 'bridge_processor',
        stage: 'openai_bridge_connect_started',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null
      },
      'Realtime bridge processor connecting to OpenAI bridge'
    );
    const connected = await this.bridge.connect();
    this.connected = Boolean(connected);
    this.logger?.info?.(
      {
        component: 'bridge_processor',
        stage: 'openai_bridge_connect_result',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null,
        connected: this.connected
      },
      'Realtime bridge processor OpenAI bridge connection result'
    );
    return this.connected;
  }

  async #forwardAssistantAudio(audioBase64) {
    if (!audioBase64) {
      return;
    }

    const payload = await this.serializer.serialize(
      createOutputAudioFrame({
        callId: this.callState.callId,
        streamId: this.callState.streamId,
        audioBase64
      })
    );

    if (!payload) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'bridge_processor',
            stage: 'assistant_audio_payload_skipped',
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null
          },
          'Realtime bridge processor skipped assistant audio payload'
        );
      }
      return;
    }

    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(payload);
      if (this.debugEnabled && this.shouldSample('processor_output_audio')) {
        this.logger?.debug?.(
          {
            component: 'bridge_processor',
            stage: 'assistant_audio_emitted',
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null,
            audio_b64_chars: typeof audioBase64 === 'string' ? audioBase64.length : 0
          },
          'Realtime bridge processor emitted assistant audio to socket'
        );
      }
      return;
    }

    this.logger?.warn?.(
      {
        component: 'bridge_processor',
        stage: 'assistant_audio_socket_not_open',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null,
        socket_ready_state: this.socket.readyState
      },
      'Realtime bridge processor could not emit assistant audio (socket not open)'
    );
  }

  #forwardTranscript(transcript) {
    if (!transcript) {
      return;
    }

    const text = String(transcript);
    this.callState.transcriptLines.push(text);
    if (typeof this.onTranscriptFrame === 'function') {
      this.onTranscriptFrame(
        createTranscriptFrame({
          callId: this.callState.callId,
          streamId: this.callState.streamId,
          transcript: text
        })
      );
    }

    if (this.debugEnabled) {
      this.logger?.debug?.(
        {
          component: 'bridge_processor',
          stage: 'input_transcript_observed',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null,
          transcript_chars: text.length
        },
        'Realtime bridge processor observed input transcript'
      );
    }
  }
}
