import WebSocket from 'ws';
import { buildExotelAudioMessage } from './exotel.js';
import { buildSystemPrompt } from './prompt.js';

function resolveOpenAIAudioFormat(codec) {
  if (codec === 'mulaw' || codec === 'g711_ulaw') {
    return 'g711_ulaw';
  }
  return 'pcm16';
}

export class RealtimeBridge {
  constructor({ exotelSocket, callState, config, agentConfig, logger }) {
    this.exotelSocket = exotelSocket;
    this.callState = callState;
    this.config = config;
    this.agentConfig = agentConfig;
    this.logger = logger;

    this.openaiSocket = null;
    this.open = false;
    this.aiSpeaking = false;
  }

  async connect() {
    if (!this.config.openaiConfigured) {
      this.logger.warn('OPENAI_API_KEY is placeholder/missing; realtime bridge disabled for this call');
      return false;
    }

    const model = encodeURIComponent(this.config.openaiRealtimeModel);
    const url = `wss://api.openai.com/v1/realtime?model=${model}`;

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

    return true;
  }

  registerOpenAiHandlers() {
    this.openaiSocket.on('message', (payload) => {
      let message;
      try {
        message = JSON.parse(payload.toString());
      } catch {
        return;
      }

      if (message.type === 'response.audio.delta' && message.delta) {
        this.aiSpeaking = true;
        if (this.exotelSocket.readyState === WebSocket.OPEN) {
          this.exotelSocket.send(
            buildExotelAudioMessage({
              streamId: this.callState.streamId,
              audioBase64: message.delta,
              eventName: this.config.exotelOutboundEvent
            })
          );
        }
        return;
      }

      if (message.type === 'response.done') {
        this.aiSpeaking = false;
        return;
      }

      if (message.type === 'conversation.item.input_audio_transcription.completed') {
        if (message.transcript) {
          this.callState.transcriptLines.push(String(message.transcript));
        }
        return;
      }

      if (message.type === 'error') {
        this.logger.error({ openaiError: message.error }, 'OpenAI realtime error');
      }
    });

    this.openaiSocket.on('error', (error) => {
      this.logger.error({ err: error }, 'OpenAI socket failure');
    });

    this.openaiSocket.on('close', () => {
      this.open = false;
    });
  }

  forwardCallerAudio(audioBase64) {
    if (!this.open || !audioBase64) {
      return;
    }

    if (this.aiSpeaking) {
      try {
        this.openaiSocket.send(JSON.stringify({ type: 'response.cancel' }));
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
    } catch (error) {
      this.logger.error({ err: error }, 'Failed to push audio to OpenAI');
    }
  }

  close() {
    if (this.openaiSocket && this.openaiSocket.readyState === WebSocket.OPEN) {
      this.openaiSocket.close();
    }
    this.open = false;
  }
}
