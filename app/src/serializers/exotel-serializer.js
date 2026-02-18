import { randomUUID } from 'node:crypto';

import {
  createDtmfFrame,
  createInputAudioFrame,
  createSessionStartFrame,
  createSessionStopFrame,
  createUnknownFrame
} from '../frames.js';
import { createStageSampler, sanitizeCaller } from '../logging.js';
import { BaseSerializer } from './base-serializer.js';

function maybeBase64(value) {
  if (!value || typeof value !== 'string') {
    return false;
  }
  return /^[A-Za-z0-9+/=]+$/.test(value) && value.length > 16;
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }
  return null;
}

export class ExotelSerializer extends BaseSerializer {
  constructor({
    outboundEventName = 'media',
    logger = null,
    debugEnabled = false,
    callerPolicy = 'mask',
    sampleAudioEvery = 20
  } = {}) {
    super();
    this.outboundEventName = outboundEventName;
    this.logger = logger;
    this.debugEnabled = Boolean(debugEnabled);
    this.callerPolicy = callerPolicy;
    this.shouldSample = createStageSampler(sampleAudioEvery);
  }

  async deserialize(raw) {
    let text = null;
    if (Buffer.isBuffer(raw)) {
      text = raw.toString('utf8');
    } else if (typeof raw === 'string') {
      text = raw;
    } else {
      this.logger?.warn?.(
        {
          component: 'serializer',
          stage: 'deserialize_unsupported_payload',
          payload_type: typeof raw
        },
        'Exotel serializer received unsupported payload'
      );
      return createUnknownFrame();
    }

    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      if (maybeBase64(text)) {
        if (this.debugEnabled && this.shouldSample('deserialize_base64_audio')) {
          this.logger?.debug?.(
            {
              component: 'serializer',
              stage: 'deserialize_base64_audio',
              frame_type: 'input.audio',
              audio_b64_chars: text.length
            },
            'Exotel serializer accepted raw base64 audio payload'
          );
        }
        return createInputAudioFrame({ audioBase64: text });
      }
      this.logger?.warn?.(
        {
          component: 'serializer',
          stage: 'deserialize_invalid_json',
          text_chars: text.length
        },
        'Exotel serializer received invalid JSON payload'
      );
      return createUnknownFrame({ raw: text });
    }

    const event = String(msg.event || msg.type || '').toLowerCase();
    const callId = firstString(
      msg?.start?.call_id,
      msg?.start?.callId,
      msg?.call_id,
      msg?.callId,
      msg?.streamSid,
      msg?.stream_sid,
      msg?.session_id,
      msg?.sid
    );

    const fromNumber = firstString(
      msg?.start?.from,
      msg?.start?.caller,
      msg?.from,
      msg?.caller,
      msg?.caller_id
    );

    const streamId = firstString(
      msg?.streamSid,
      msg?.stream_sid,
      msg?.start?.streamSid,
      msg?.start?.stream_sid
    );

    const payload = firstString(
      msg?.media?.payload,
      msg?.audio?.payload,
      msg?.payload,
      msg?.chunk,
      msg?.data
    );

    if (event === 'start' || event === 'connected') {
      this.logger?.info?.(
        {
          component: 'serializer',
          stage: 'deserialize_session_start',
          frame_type: 'session.start',
          call_id: callId || null,
          stream_id: streamId || null,
          caller: sanitizeCaller(fromNumber, this.callerPolicy)
        },
        'Exotel session start payload parsed'
      );
      return createSessionStartFrame({
        callId: callId || randomUUID(),
        fromNumber,
        streamId,
        raw: msg
      });
    }

    if (event === 'stop' || event === 'disconnect' || event === 'closed') {
      this.logger?.info?.(
        {
          component: 'serializer',
          stage: 'deserialize_session_stop',
          frame_type: 'session.stop',
          call_id: callId || null,
          stream_id: streamId || null
        },
        'Exotel session stop payload parsed'
      );
      return createSessionStopFrame({
        callId,
        streamId,
        raw: msg
      });
    }

    if (event === 'dtmf') {
      this.logger?.info?.(
        {
          component: 'serializer',
          stage: 'deserialize_dtmf',
          frame_type: 'input.dtmf',
          call_id: callId || null,
          stream_id: streamId || null,
          dtmf_digit: firstString(msg?.dtmf?.digit, msg?.digit)
        },
        'Exotel DTMF payload parsed'
      );
      return createDtmfFrame({
        callId,
        streamId,
        digit: firstString(msg?.dtmf?.digit, msg?.digit),
        raw: msg
      });
    }

    if (payload && maybeBase64(payload)) {
      if (this.debugEnabled && this.shouldSample('deserialize_audio')) {
        this.logger?.debug?.(
          {
            component: 'serializer',
            stage: 'deserialize_audio',
            frame_type: 'input.audio',
            call_id: callId || null,
            stream_id: streamId || null,
            audio_b64_chars: payload.length
          },
          'Exotel media payload parsed as audio'
        );
      }
      return createInputAudioFrame({
        callId,
        streamId,
        audioBase64: payload,
        raw: msg
      });
    }

    this.logger?.warn?.(
      {
        component: 'serializer',
        stage: 'deserialize_unknown_event',
        event: event || 'unknown',
        call_id: callId || null,
        stream_id: streamId || null
      },
      'Exotel serializer could not map payload to a known frame'
    );

    return createUnknownFrame({ callId, streamId, raw: msg });
  }

  async serialize(frame) {
    if (!frame || typeof frame !== 'object') {
      return null;
    }

    if (frame.type === 'output.audio' && frame.audioBase64) {
      const body = {
        event: this.outboundEventName,
        media: { payload: frame.audioBase64 }
      };

      if (frame.streamId) {
        body.streamSid = frame.streamId;
      }

      if (this.debugEnabled && this.shouldSample('serialize_audio')) {
        this.logger?.debug?.(
          {
            component: 'serializer',
            stage: 'serialize_audio',
            frame_type: frame.type,
            call_id: frame.callId || null,
            stream_id: frame.streamId || null,
            audio_b64_chars: frame.audioBase64.length
          },
          'Exotel serializer generated outbound audio payload'
        );
      }

      return JSON.stringify(body);
    }

    if (frame.type === 'interruption') {
      const body = {
        event: 'clear'
      };

      if (frame.streamId) {
        body.streamSid = frame.streamId;
      }

      this.logger?.info?.(
        {
          component: 'serializer',
          stage: 'serialize_interruption',
          frame_type: frame.type,
          call_id: frame.callId || null,
          stream_id: frame.streamId || null
        },
        'Exotel serializer generated interruption payload'
      );

      return JSON.stringify(body);
    }

    if (frame.type === 'transport.message' && frame.message) {
      if (this.debugEnabled) {
        this.logger?.debug?.(
          {
            component: 'serializer',
            stage: 'serialize_transport_message',
            frame_type: frame.type
          },
          'Exotel serializer generated transport message payload'
        );
      }
      return JSON.stringify(frame.message);
    }

    return null;
  }
}
