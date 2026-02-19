import WebSocket from 'ws';
import { createStageSampler } from './logging.js';
import { buildSystemPrompt } from './prompt.js';

const BARGE_IN_CANCEL_COOLDOWN_MS = 500;
const DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS = 2500;
const ASSISTANT_ECHO_WINDOW_MS = 2200;
const SHORT_TRANSCRIPT_MAX_CHARS = 8;
const SHORT_TRANSCRIPT_MAX_TOKENS = 1;
const TRANSCRIPT_SIMILARITY_BLOCK_THRESHOLD = 0.82;
const GREETING_ONLY_TOKENS = new Set([
  'hi',
  'hello',
  'hey',
  'namaste',
  'namaskar',
  'नमस्ते',
  'नमस्कार'
]);

function resolveOpenAIAudioFormat(codec) {
  if (codec === 'mulaw' || codec === 'g711_ulaw') {
    return 'g711_ulaw';
  }
  return 'pcm16';
}

function normalizeTranscriptForHeuristics(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeTranscript(value) {
  const normalized = normalizeTranscriptForHeuristics(value);
  if (!normalized) {
    return [];
  }
  return normalized.split(' ').filter(Boolean);
}

function tokenJaccardSimilarity(aText, bText) {
  const aTokens = new Set(tokenizeTranscript(aText));
  const bTokens = new Set(tokenizeTranscript(bText));
  if (!aTokens.size || !bTokens.size) {
    return 0;
  }
  let overlap = 0;
  for (const token of aTokens) {
    if (bTokens.has(token)) {
      overlap += 1;
    }
  }
  const union = aTokens.size + bTokens.size - overlap;
  if (!union) {
    return 0;
  }
  return overlap / union;
}

function isShortGreetingTranscript(normalizedTranscript) {
  const normalized = normalizeTranscriptForHeuristics(normalizedTranscript);
  if (!normalized) {
    return false;
  }
  const tokens = normalized.split(' ').filter(Boolean);
  if (!tokens.length || tokens.length > 3) {
    return false;
  }
  if (normalized.length > SHORT_TRANSCRIPT_MAX_CHARS && tokens.length > SHORT_TRANSCRIPT_MAX_TOKENS) {
    return false;
  }
  return tokens.every((token) => GREETING_ONLY_TOKENS.has(token));
}

function extractResponseId(event) {
  if (!event || typeof event !== 'object') {
    return null;
  }
  if (typeof event.response_id === 'string' && event.response_id.trim()) {
    return event.response_id.trim();
  }
  if (event.response && typeof event.response.id === 'string' && event.response.id.trim()) {
    return event.response.id.trim();
  }
  if (event.item && typeof event.item.response_id === 'string' && event.item.response_id.trim()) {
    return event.item.response_id.trim();
  }
  return null;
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
    this.responseSeq = 0;
    this.activeResponseId = null;
    this.activeResponseStartedAtMs = null;
    this.cancelInFlight = false;
    this.lastCancelAtMs = 0;
    this.lastAssistantTranscriptNormalized = '';
    this.lastAssistantTranscriptAtMs = 0;
    this.lastAcceptedUserTranscriptNormalized = '';
    this.lastAcceptedUserTranscriptAtMs = 0;
    this.pendingAssistantReason = null;
    this.queuedAssistantResponseReason = null;
  }

  markResponseActive(event, reason) {
    const eventResponseId = extractResponseId(event);
    if (eventResponseId) {
      this.activeResponseId = eventResponseId;
    } else if (!this.activeResponseId) {
      this.responseSeq += 1;
      this.activeResponseId = `bridge_response_${this.responseSeq}`;
    }
    this.activeResponseStartedAtMs = Date.now();
    this.cancelInFlight = false;
    if (this.debugEnabled) {
      this.logger?.debug?.(
        {
          component: 'realtime_bridge',
          stage: 'openai_response_active',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null,
          response_id: this.activeResponseId,
          reason: reason || null
        },
        'Marked OpenAI response as active'
      );
    }
  }

  clearActiveResponse(reason) {
    const responseId = this.activeResponseId;
    this.activeResponseId = null;
    this.activeResponseStartedAtMs = null;
    this.cancelInFlight = false;
    this.aiSpeaking = false;
    if (this.debugEnabled) {
      this.logger?.debug?.(
        {
          component: 'realtime_bridge',
          stage: 'openai_response_inactive',
          call_id: this.callState.callId,
          stream_id: this.callState.streamId || null,
          response_id: responseId,
          reason: reason || null
        },
        'Marked OpenAI response as inactive'
      );
    }
  }

  rememberAssistantTranscript(text) {
    const normalized = normalizeTranscriptForHeuristics(text);
    if (!normalized) {
      return;
    }
    this.lastAssistantTranscriptNormalized = normalized;
    this.lastAssistantTranscriptAtMs = Date.now();
  }

  shouldAcceptUserTranscript(transcript) {
    const normalized = normalizeTranscriptForHeuristics(transcript);
    if (!normalized) {
      return { accepted: false, reason: 'empty_transcript', normalized };
    }

    const now = Date.now();
    const isAssistantActive = Boolean(this.activeResponseId) || this.aiSpeaking;
    if (isAssistantActive) {
      if (isShortGreetingTranscript(normalized)) {
        return { accepted: false, reason: 'short_greeting_during_assistant', normalized };
      }
      const assistantWindowOpen =
        this.lastAssistantTranscriptAtMs > 0 &&
        now - this.lastAssistantTranscriptAtMs <= ASSISTANT_ECHO_WINDOW_MS;
      if (assistantWindowOpen) {
        const similarity = tokenJaccardSimilarity(normalized, this.lastAssistantTranscriptNormalized);
        if (similarity >= TRANSCRIPT_SIMILARITY_BLOCK_THRESHOLD) {
          return { accepted: false, reason: 'likely_assistant_echo', normalized };
        }
      }
    }

    const duplicateRecentlyAccepted =
      this.lastAcceptedUserTranscriptNormalized &&
      this.lastAcceptedUserTranscriptNormalized === normalized &&
      now - this.lastAcceptedUserTranscriptAtMs <= DUPLICATE_USER_TRANSCRIPT_COOLDOWN_MS;
    if (duplicateRecentlyAccepted) {
      return { accepted: false, reason: 'duplicate_user_transcript', normalized };
    }

    return { accepted: true, reason: 'accepted', normalized };
  }

  shouldSendCancelForBargeIn() {
    if (!this.activeResponseId) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'realtime_bridge',
            stage: 'openai_response_cancel_skipped_no_active',
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null
          },
          'Skipped response.cancel because no active response exists'
        );
      }
      return false;
    }

    if (this.cancelInFlight) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'realtime_bridge',
            stage: 'openai_response_cancel_skipped_in_flight',
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null,
            response_id: this.activeResponseId
          },
          'Skipped response.cancel because a cancel is already in flight'
        );
      }
      return false;
    }

    const now = Date.now();
    if (this.lastCancelAtMs && now - this.lastCancelAtMs < BARGE_IN_CANCEL_COOLDOWN_MS) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'realtime_bridge',
            stage: 'openai_response_cancel_skipped_throttled',
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null,
            response_id: this.activeResponseId,
            cooldown_ms: BARGE_IN_CANCEL_COOLDOWN_MS
          },
          'Skipped response.cancel due to cooldown window'
        );
      }
      return false;
    }

    return true;
  }

  sendResponseCancel(source = 'unknown') {
    if (!this.shouldSendCancelForBargeIn()) {
      return false;
    }

    try {
      this.openaiSocket.send(JSON.stringify({ type: 'response.cancel' }));
      this.cancelInFlight = true;
      this.lastCancelAtMs = Date.now();
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'realtime_bridge',
            stage: 'openai_response_cancel_sent',
            source,
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null,
            response_id: this.activeResponseId
          },
          'Sent OpenAI response.cancel'
        );
      }
      return true;
    } catch {
      return false;
    }
  }

  queueOrSendAssistantResponse(reason, source = 'unknown') {
    const safeReason = String(reason || 'after_user_transcript');
    if (this.activeResponseId || this.cancelInFlight) {
      if (!this.queuedAssistantResponseReason) {
        this.queuedAssistantResponseReason = safeReason;
      }
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'realtime_bridge',
            stage: 'openai_response_create_queued',
            source,
            reason: safeReason,
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null,
            active_response_id: this.activeResponseId
          },
          'Queued OpenAI response.create until active response clears'
        );
      }
      return false;
    }

    if (!this.open || !this.openaiSocket || this.openaiSocket.readyState !== WebSocket.OPEN) {
      return false;
    }

    try {
      this.openaiSocket.send(
        JSON.stringify({
          type: 'response.create',
          response: {}
        })
      );
      this.pendingAssistantReason = safeReason;
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'realtime_bridge',
            stage: 'openai_response_create_sent',
            source,
            reason: safeReason,
            call_id: this.callState.callId,
            stream_id: this.callState.streamId || null
          },
          'Sent manual OpenAI response.create'
        );
      }
      return true;
    } catch {
      return false;
    }
  }

  maybeDispatchQueuedAssistantResponse(source = 'unknown') {
    if (!this.queuedAssistantResponseReason) {
      return false;
    }
    if (this.activeResponseId || this.cancelInFlight) {
      return false;
    }

    const reason = this.queuedAssistantResponseReason;
    this.queuedAssistantResponseReason = null;
    return this.queueOrSendAssistantResponse(reason, source);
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
            type: 'server_vad',
            create_response: false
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
        voice: this.config.openaiVoice,
        create_response: false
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
        if (!this.activeResponseId) {
          this.markResponseActive(message, 'audio_delta');
        }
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

      if (message.type === 'response.created') {
        const hasPendingReason = Boolean(this.pendingAssistantReason);
        this.markResponseActive(message, 'response_created');
        if (!hasPendingReason) {
          this.logger.warn(
            {
              component: 'realtime_bridge',
              stage: 'openai_unexpected_response_created',
              call_id: this.callState.callId,
              stream_id: this.callState.streamId || null,
              response_id: this.activeResponseId
            },
            'Unexpected OpenAI response.created without local response.create'
          );
          this.sendResponseCancel('unexpected_response_created');
        }
        this.pendingAssistantReason = null;
        return;
      }

      if (message.type === 'response.cancelled' || message.type === 'response.failed') {
        this.pendingAssistantReason = null;
        this.clearActiveResponse(message.type);
        this.maybeDispatchQueuedAssistantResponse(message.type);
        return;
      }

      if (message.type === 'response.done') {
        this.pendingAssistantReason = null;
        this.clearActiveResponse('response_done');
        this.maybeDispatchQueuedAssistantResponse('response_done');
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

      if (
        (message.type === 'response.audio_transcript.done' || message.type === 'response.output_audio_transcript.done') &&
        typeof message.transcript === 'string' &&
        message.transcript.trim()
      ) {
        this.rememberAssistantTranscript(message.transcript);
        return;
      }

      if (message.type === 'response.text.done' && typeof message.text === 'string' && message.text.trim()) {
        this.rememberAssistantTranscript(message.text);
        return;
      }

      if (message.type === 'conversation.item.input_audio_transcription.completed') {
        if (message.transcript) {
          const transcript = String(message.transcript).trim();
          if (!transcript) {
            return;
          }
          const acceptance = this.shouldAcceptUserTranscript(transcript);
          if (!acceptance.accepted) {
            if (this.debugEnabled) {
              this.logger?.debug?.(
                {
                  component: 'realtime_bridge',
                  stage: 'openai_input_transcription_rejected',
                  call_id: this.callState.callId,
                  stream_id: this.callState.streamId || null,
                  reason: acceptance.reason,
                  transcript_chars: transcript.length
                },
                'Rejected likely-echo or duplicate user transcript'
              );
            }
            return;
          }

          this.lastAcceptedUserTranscriptNormalized = acceptance.normalized;
          this.lastAcceptedUserTranscriptAtMs = Date.now();
          if (typeof this.onTranscript === 'function') {
            this.onTranscript(transcript);
          } else {
            this.callState.transcriptLines.push(transcript);
          }
          this.queueOrSendAssistantResponse('after_user_transcript', 'transcription_completed');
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
        const errorMessage = String(message.error?.message || '').toLowerCase();
        if (errorMessage.includes('no active response found')) {
          this.clearActiveResponse('cancel_failed_no_active');
          this.maybeDispatchQueuedAssistantResponse('cancel_failed_no_active');
        }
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
      this.pendingAssistantReason = null;
      this.queuedAssistantResponseReason = null;
      this.clearActiveResponse('socket_closed');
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
      this.sendResponseCancel('barge_in_audio');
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
    this.pendingAssistantReason = null;
    this.queuedAssistantResponseReason = null;
    this.clearActiveResponse('socket_close_requested');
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
