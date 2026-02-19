const MODEL_SPEAKER_COMPATIBILITY = Object.freeze({
  'bulbul:v2': Object.freeze(
    new Set([
      'anushka',
      'manisha',
      'vidya',
      'arya',
      'abhilash',
      'karun',
      'hitesh'
    ])
  ),
  'bulbul:v3': Object.freeze(
    new Set([
      'shubh',
      'ritu',
      'rahul',
      'pooja',
      'simran',
      'kavya',
      'amit',
      'ratan',
      'rohan',
      'dev',
      'ishita',
      'shreya',
      'manan',
      'sumit',
      'priya',
      'aditya',
      'kabir',
      'neha',
      'varun',
      'roopa',
      'aayan',
      'ashutosh',
      'advait',
      'amelia',
      'sophia'
    ])
  )
});

export function normalizeSarvamModel(model) {
  const normalized = String(model || '').trim().toLowerCase();
  if (normalized === 'bulbul:v3-beta') {
    return 'bulbul:v3';
  }
  return normalized;
}

export function getCompatibleSarvamSpeakers(model) {
  const normalizedModel = normalizeSarvamModel(model);
  const compatibleSet = MODEL_SPEAKER_COMPATIBILITY[normalizedModel];
  return compatibleSet ? Array.from(compatibleSet) : null;
}

export function validateSarvamSpeakerForModel(model, speaker) {
  const normalizedModel = normalizeSarvamModel(model);
  const normalizedSpeaker = String(speaker || '').trim().toLowerCase();
  const compatibleSpeakers = getCompatibleSarvamSpeakers(normalizedModel);

  if (!compatibleSpeakers) {
    return {
      compatible: true,
      reason: null
    };
  }

  if (compatibleSpeakers.includes(normalizedSpeaker)) {
    return {
      compatible: true,
      reason: null
    };
  }

  return {
    compatible: false,
    reason:
      `SARVAM_SPEAKER "${speaker}" is not compatible with ${normalizedModel}. ` +
      `Use one of: ${compatibleSpeakers.join(', ')}`
  };
}

