function toFiniteInt(value, defaultValue) {
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

export function normalizeCallerPolicy(policy) {
  const normalized = String(policy || 'mask').trim().toLowerCase();
  if (normalized === 'raw' || normalized === 'none' || normalized === 'mask') {
    return normalized;
  }
  return 'mask';
}

export function maskCaller(value) {
  if (!value) {
    return null;
  }

  const text = String(value).trim();
  if (!text) {
    return null;
  }

  const digits = text.replace(/\D/g, '');
  if (!digits) {
    return '****';
  }

  if (digits.length <= 4) {
    return `****${digits}`;
  }

  return `${'*'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

export function sanitizeCaller(value, policy = 'mask') {
  const normalizedPolicy = normalizeCallerPolicy(policy);
  if (normalizedPolicy === 'none') {
    return null;
  }
  if (normalizedPolicy === 'raw') {
    return value ? String(value) : null;
  }
  return maskCaller(value);
}

export function buildCallContext({
  component,
  source = 'exotel',
  callId = null,
  streamId = null,
  fromNumber = null,
  callerPolicy = 'mask'
} = {}) {
  const context = {
    component: component || 'unknown',
    source
  };

  if (callId) {
    context.call_id = callId;
  }

  if (streamId) {
    context.stream_id = streamId;
  }

  const caller = sanitizeCaller(fromNumber, callerPolicy);
  if (caller !== null) {
    context.caller = caller;
  }

  return context;
}

export function shouldLogDebug(config, area = 'call_flow') {
  if (!config) {
    return false;
  }

  if (Boolean(config.callFlowDebug)) {
    return true;
  }

  const areas = String(config.logDebugAreas || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (areas.includes('*')) {
    return true;
  }

  return areas.includes(String(area || '').trim().toLowerCase());
}

export function createStageSampler(sampleEvery = 20) {
  const interval = Math.max(1, toFiniteInt(sampleEvery, 20));
  const counters = new Map();

  return (key = 'default') => {
    const bucket = String(key || 'default');
    const nextCount = (counters.get(bucket) || 0) + 1;
    counters.set(bucket, nextCount);
    return nextCount === 1 || nextCount % interval === 0;
  };
}

export function summarizeFrame(frame) {
  if (!frame || typeof frame !== 'object') {
    return {
      frame_type: 'unknown'
    };
  }

  const summary = {
    frame_type: frame.type || 'unknown'
  };

  if (frame.callId) {
    summary.call_id = frame.callId;
  }

  if (frame.streamId) {
    summary.stream_id = frame.streamId;
  }

  if (typeof frame.audioBase64 === 'string') {
    summary.has_audio = true;
    summary.audio_b64_chars = frame.audioBase64.length;
  }

  if (typeof frame.transcript === 'string') {
    summary.transcript_chars = frame.transcript.length;
  }

  if (frame.digit) {
    summary.dtmf_digit = String(frame.digit);
  }

  return summary;
}
