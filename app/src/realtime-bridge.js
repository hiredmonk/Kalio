import WebSocket from 'ws';
import { createStageSampler } from './logging.js';
import { buildSystemPrompt } from './prompt.js';

function resolveOpenAIAudioFormat(codec) {
  if (codec === 'mulaw' || codec === 'g711_ulaw') {
    return 'g711_ulaw';
  }
  return 'pcm16';
}

export class RealtimeBridge {
  constructor({
    callState,
    config,
    agentConfig,
    logger,
    debugEnabled = false,
    sampleAudioEvery = 20,
    onAudioDelta = null,
    onTranscript = null
  }) {
    this.callState = callState;
    this.config = config;
    this.agentConfig = agentConfig;
    this.logger = logger;
    this.debugEnabled = Boolean(debugEnabled);
    this.onAudioDelta = onAudioDelta;
    this.onTranscript = onTranscript;
    this.shouldSample = createStageSampler(sampleAudioEvery);

    this.openaiSocket = null;
    this.open = false;
    this.aiSpeaking = false;
  }

  async connect() {
    if (!this.config.openaiConfigured) {
      this.logger.warn(
        {
          component: 'realtime_bridge',
          stage: 'openai_config_missing',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null
        },
        'OPENAI_API_KEY is placeholder/missing; realtime bridge disabled for this call'
      );
      return false;
    }

    const model = encodeURIComponent(this.config.openaiRealtimeModel);
    const url = `wss://api.openai.com/v1/realtime?model=${model}`;

    this.logger.info(
      {
        component: 'realtime_bridge',
        stage: 'openai_socket_connect_started',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null,
        model: this.config.openaiRealtimeModel
      },
      'OpenAI realtime socket connect started'
    );

    this.openaiSocket = new WebSocket(url, {
      headers: {
        Authorization: `Bearer ${this.config.openaiApiKey}`,
        'OpenAI-Beta': 'realtime=v1'
      }
    });

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timed out connecting to OpenAI Realtime')); 
      }, 8000);

      this.openaiSocket.once('open', () => {
        clearTimeout(timeout);
        resolve();
      });

      this.openaiSocket.once('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    this.open = true;
    this.registerOpenAiHandlers();

    this.logger.info(
      {
        component: 'realtime_bridge',
        stage: 'openai_socket_connected',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null
      },
      'OpenAI realtime socket connected'
    );

    const instructions = buildSystemPrompt(this.agentConfig);
    const audioFormat = resolveOpenAIAudioFormat(this.config.exotelAudioCodec);

    this.openaiSocket.send(
      JSON.stringify({
        type: 'session.update',
        session: {
          instructions,
          voice: this.config.openaiVoice,
          input_audio_format: audioFormat,
          output_audio_format: audioFormat,
          turn_detection: {
            type: 'server_vad'
          },
          input_audio_transcription: {
            model: 'gpt-4o-mini-transcribe'
          }
        }
      })
    );

    this.logger.info(
      {
        component: 'realtime_bridge',
        stage: 'openai_session_update_sent',
        call_id: this.callState.callId,
        stream_id: this.callState.streamId || null,
        audio_format: audioFormat,
        voice: this.config.openaiVoice
      },
      'OpenAI realtime session update sent'
    );

    return true;
  }

  registerOpenAiHandlers() {
    this.openaiSocket.on('message', (payload) => {
      let message;
      try {
        message = JSON.parse(payload.toString());
      } catch {
        if (this.debugEnabled) {
          this.logger?.debug?.(
            {
              component: 'realtime_bridge',
              stage: 'openai_message_parse_failed',
              call_id: this.callState.callId,
              stream_id: this.callState.streamId || null,
              payload_chars: Buffer.isBuffer(payload) ? payload.length : String(payload || '').length
            },
            'OpenAI realtime payload parse failed'
          );
        }
        return;
      }

      if (message.type === 'response.audio.delta' && message.delta) {
        this.aiSpeaking = true;
        if (this.debugEnabled && this.shouldSample('openai_response_audio_delta')) {
          this.logger?.debug?.(
            {
              component: 'realtime_bridge',
              stage: 'openai_response_audio_delta',
              call_id: this.callState.callId,
              stream_id: this.callState.streamId || null,
              audio_b64_chars: String(message.delta).length
            },
            'OpenAI realtime response audio delta received'
          );
        }
        if (typeof this.onAudioDelta === 'function') {
          void Promise.resolve(this.onAudioDelta(message.delta)).catch((error) => {
            this.logger.warn({ err: error }, 'Failed forwarding assistant audio delta');
          });
        }
        return;
      }

      if (message.type === 'response.done') {
        this.aiSpeaking = false;
        if (this.debugEnabled) {
          this.logger?.debug?.(
            {
              component: 'realtime_bridge',
              stage: 'openai_response_done',
              call_id: this.callState.callId,
              stream_id: this.callState.streamId || null
            },
            'OpenAI realtime response completed'
          );
        }
        return;
      }

      if (message.type === 'conversation.item.input_audio_transcription.completed') {
        if (message.transcript) {
          const transcript = String(message.transcript);
          if (typeof this.onTranscript === 'function') {
            this.onTranscript(transcript);
          } else {
            this.callState.transcriptLines.push(transcript);
          }
          if (this.debugEnabled) {
            this.logger?.debug?.(
              {
                component: 'realtime_bridge',
                stage: 'openai_input_transcription_completed',
                call_id: this.callState.callId,
                stream_id: this.callState.streamId || null,
                transcript_chars: transcript.length
              },
              'OpenAI realtime transcription received'
            );
          }
        }
        return;
      }

      if (message.type === 'error') {
        this.logger.error(
          {
            component: 'realtime_bridge',
            stage: 'openai_realtime_error',
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null,
            openaiError: message.error
          },
          'OpenAI realtime error'
        );
      }
    });

    this.openaiSocket.on('error', (error) => {
      this.logger.error(
        {
          err: error,
          component: 'realtime_bridge',
          stage: 'openai_socket_failure',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null
        },
        'OpenAI socket failure'
      );
    });

    this.openaiSocket.on('close', (code, reasonBuffer) => {
      this.open = false;
      this.logger.info(
        {
          component: 'realtime_bridge',
          stage: 'openai_socket_closed',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null,
          close_code: code || null,
          close_reason: reasonBuffer ? reasonBuffer.toString() : ''
        },
        'OpenAI realtime socket closed'
      );
    });
  }

  forwardCallerAudio(audioBase64) {
    if (!this.open || !audioBase64) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'realtime_bridge',
            stage: 'openai_input_audio_skipped',
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null,
            is_open: this.open
          },
          'Skipped pushing caller audio to OpenAI'
        );
      }
      return;
    }

    if (this.aiSpeaking) {
      try {
        this.openaiSocket.send(JSON.stringify({ type: 'response.cancel' }));
        if (this.debugEnabled) {
          this.logger?.debug?.(
            {
              component: 'realtime_bridge',
              stage: 'openai_response_cancel_sent',
              call_id: this.callState.callId,
              stream_id: this.callState.streamId || null
            },
            'Sent OpenAI response.cancel due to user barge-in'
          );
        }
      } catch {
        // Keep call alive even if cancel fails.
      }
      this.aiSpeaking = false;
    }

    try {
      this.openaiSocket.send(
        JSON.stringify({
          type: 'input_audio_buffer.append',
          audio: audioBase64
        })
      );
      if (this.debugEnabled && this.shouldSample('openai_input_audio_append')) {
        this.logger?.debug?.(
          {
            component: 'realtime_bridge',
            stage: 'openai_input_audio_appended',
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null,
            audio_b64_chars: String(audioBase64).length
          },
          'Pushed caller audio to OpenAI'
        );
      }
    } catch (error) {
      this.logger.error(
        {
          err: error,
          component: 'realtime_bridge',
          stage: 'openai_input_audio_append_failed',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null
        },
        'Failed to push audio to OpenAI'
      );
    }
  }

  close() {
    if (this.openaiSocket && this.openaiSocket.readyState === WebSocket.OPEN) {
      this.openaiSocket.close();
    }
    this.open = false;
    if (this.debugEnabled) {
      this.logger?.debug?.(
        {
          component: 'realtime_bridge',
          stage: 'openai_socket_close_requested',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null
        },
        'OpenAI realtime socket close requested'
      );
    }
  }
}
