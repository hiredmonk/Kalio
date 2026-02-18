export const FrameDirection = Object.freeze({
  DOWNSTREAM: 'downstream',
  UPSTREAM: 'upstream'
});

function makeFrame(type, payload = {}) {
  return {
    type,
    ...payload
  };
}

export function createSessionStartFrame(payload = {}) {
  return makeFrame('session.start', payload);
}

export function createSessionStopFrame(payload = {}) {
  return makeFrame('session.stop', payload);
}

export function createInputAudioFrame(payload = {}) {
  return makeFrame('input.audio', payload);
}

export function createOutputAudioFrame(payload = {}) {
  return makeFrame('output.audio', payload);
}

export function createInterruptionFrame(payload = {}) {
  return makeFrame('interruption', payload);
}

export function createTranscriptFrame(payload = {}) {
  return makeFrame('input.transcript', payload);
}

export function createDtmfFrame(payload = {}) {
  return makeFrame('input.dtmf', payload);
}

export function createUnknownFrame(payload = {}) {
  return makeFrame('unknown', payload);
}
