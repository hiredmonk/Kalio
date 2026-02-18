import { randomUUID } from 'node:crypto';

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

export function parseExotelMessage(raw) {
  let text = null;
  if (Buffer.isBuffer(raw)) {
    text = raw.toString('utf8');
  } else if (typeof raw === 'string') {
    text = raw;
  } else {
    return { kind: 'unknown' };
  }

  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    if (maybeBase64(text)) {
      return { kind: 'audio', audioBase64: text };
    }
    return { kind: 'unknown', raw: text };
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
    return {
      kind: 'start',
      callId: callId || randomUUID(),
      fromNumber,
      streamId,
      raw: msg
    };
  }

  if (event === 'stop' || event === 'disconnect' || event === 'closed') {
    return {
      kind: 'stop',
      callId,
      streamId,
      raw: msg
    };
  }

  if (payload && maybeBase64(payload)) {
    return {
      kind: 'audio',
      callId,
      streamId,
      audioBase64: payload,
      raw: msg
    };
  }

  return { kind: 'unknown', callId, streamId, raw: msg };
}

export function buildExotelAudioMessage({ streamId, audioBase64, eventName = 'media' }) {
  const body = {
    event: eventName,
    media: { payload: audioBase64 }
  };

  if (streamId) {
    body.streamSid = streamId;
  }

  return JSON.stringify(body);
}
