export const VOICE_MODEL_IDS = Object.freeze({
  OPENAI_REALTIME_MINI: 'openai_realtime_mini',
  LIVEKIT_SARVAM_BULBUL_V3: 'livekit_sarvam_bulbul_v3'
});

const MODEL_CATALOG = Object.freeze([
  Object.freeze({
    id: VOICE_MODEL_IDS.OPENAI_REALTIME_MINI,
    label: 'OpenAI GPT Realtime Mini',
    provider: 'openai',
    runtime_transport: 'web_webrtc',
    connection_type: 'openai_webrtc',
    openai_model: 'gpt-realtime-mini'
  }),
  Object.freeze({
    id: VOICE_MODEL_IDS.LIVEKIT_SARVAM_BULBUL_V3,
    label: 'LiveKit + Sarvam bulbul:v3',
    provider: 'livekit',
    runtime_transport: 'web_webrtc',
    connection_type: 'livekit_webrtc',
    tts_model: 'bulbul:v3',
    sarvam_tts_options: Object.freeze([
      Object.freeze({
        model: 'bulbul:v3',
        label: 'Bulbul v3',
        voices: Object.freeze([
          Object.freeze({ id: 'shubh', label: 'Male' }),
          Object.freeze({ id: 'ritu', label: 'Female' })
        ])
      }),
      Object.freeze({
        model: 'bulbul:v2',
        label: 'Bulbul v2',
        voices: Object.freeze([
          Object.freeze({ id: 'abhilash', label: 'Male' }),
          Object.freeze({ id: 'anushka', label: 'Female' })
        ])
      })
    ])
  })
]);

function cloneModel(model) {
  return {
    ...model
  };
}

export function listVoiceModels() {
  return MODEL_CATALOG.map(cloneModel);
}

export function getVoiceModelById(modelId) {
  const target = String(modelId || '').trim();
  if (!target) {
    return null;
  }
  const model = MODEL_CATALOG.find((item) => item.id === target);
  return model ? cloneModel(model) : null;
}

