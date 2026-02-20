import dotenv from 'dotenv';

dotenv.config({ path: process.env.ENV_FILE || '.env.local' });

function toBool(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }
  return String(value).toLowerCase() === 'true';
}

function toInt(value, defaultValue) {
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function isPlaceholder(value) {
  if (!value) {
    return true;
  }
  return String(value).trim().startsWith('<') && String(value).trim().endsWith('>');
}

const cfg = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: toInt(process.env.PORT, 3002),
  publicBaseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:3002',
  logLevel: process.env.LOG_LEVEL || '',
  callFlowDebug: toBool(process.env.CALL_FLOW_DEBUG, false),
  logDebugAreas: process.env.LOG_DEBUG_AREAS || '',
  logCallerPolicy: process.env.LOG_CALLER_POLICY || 'mask',
  logSampleAudioEventsEvery: toInt(process.env.LOG_SAMPLE_AUDIO_EVENTS_EVERY, 20),

  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiRealtimeModel: process.env.OPENAI_REALTIME_MODEL || 'gpt-realtime-mini',
  openaiLlmModel: process.env.OPENAI_LLM_MODEL || 'gpt-4o-mini',
  openaiSttModel: process.env.OPENAI_STT_MODEL || 'gpt-4o-mini-transcribe',
  openaiSttLanguage: process.env.OPENAI_STT_LANGUAGE || 'en',
  openaiVoice: process.env.OPENAI_VOICE || 'alloy',
  demoModelDefaultId: process.env.DEMO_MODEL_DEFAULT_ID || 'openai_realtime_mini',
  enableLivekitModel: toBool(process.env.ENABLE_LIVEKIT_MODEL, true),

  livekitUrl: process.env.LIVEKIT_URL || '',
  livekitApiKey: process.env.LIVEKIT_API_KEY || '',
  livekitApiSecret: process.env.LIVEKIT_API_SECRET || '',
  livekitTokenTtlSeconds: toInt(process.env.LIVEKIT_TOKEN_TTL_SECONDS, 900),
  livekitAgentName: process.env.LIVEKIT_AGENT_NAME || 'kallio_livekit_agent',
  livekitAgentDispatchUrl: process.env.LIVEKIT_AGENT_DISPATCH_URL || '',
  livekitAgentDispatchTokenTtlSeconds: toInt(process.env.LIVEKIT_AGENT_DISPATCH_TOKEN_TTL_SECONDS, 120),
  livekitAgentReadyTimeoutMs: toInt(process.env.LIVEKIT_AGENT_READY_TIMEOUT_MS, 25_000),
  livekitBrowserLocalSttEnabled: toBool(process.env.LIVEKIT_BROWSER_LOCAL_STT_ENABLED, false),
  livekitDisableBrowserLocalSttFallback: toBool(process.env.LIVEKIT_DISABLE_BROWSER_LOCAL_STT_FALLBACK, true),
  livekitDuplicateTranscriptCooldownMs: toInt(process.env.LIVEKIT_DUPLICATE_TRANSCRIPT_COOLDOWN_MS, 6_000),
  livekitSttProvider: String(process.env.LIVEKIT_STT_PROVIDER || 'sarvam')
    .trim()
    .toLowerCase() || 'sarvam',
  deepgramApiKey: process.env.DEEPGRAM_API_KEY || '',
  deepgramSttModel: process.env.DEEPGRAM_STT_MODEL || 'nova-3',
  deepgramSttLanguage: process.env.DEEPGRAM_STT_LANGUAGE || 'multi',
  sarvamApiKey: process.env.SARVAM_API_KEY || '',
  sarvamSttModel: process.env.SARVAM_STT_MODEL || 'saaras:v3',
  sarvamSttMode: process.env.SARVAM_STT_MODE || 'codemix',
  sarvamSttLanguage: process.env.SARVAM_STT_LANGUAGE || 'en-IN',

  sarvamTtsModel: process.env.SARVAM_TTS_MODEL || 'bulbul:v3',
  sarvamSpeaker: process.env.SARVAM_SPEAKER || 'shubh',
  sarvamTargetLanguageCode: process.env.SARVAM_TARGET_LANGUAGE_CODE || 'en-IN',

  exotelAudioCodec: process.env.EXOTEL_AUDIO_CODEC || 'mulaw',
  exotelSampleRate: toInt(process.env.EXOTEL_SAMPLE_RATE, 8000),
  exotelOutboundEvent: process.env.EXOTEL_OUTBOUND_EVENT || 'media',
  callHeartbeatMs: toInt(process.env.CALL_HEARTBEAT_MS, 10_000),
  callIdleTimeoutMs: toInt(process.env.CALL_IDLE_TIMEOUT_MS, 5 * 60_000),
  callIdleCheckMs: toInt(process.env.CALL_IDLE_CHECK_MS, 5_000),

  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',

  businessName: process.env.BUSINESS_NAME || 'Business',
  agentName: process.env.AGENT_NAME || 'Kallio Agent',
  languageMode: process.env.LANGUAGE_MODE || 'hinglish',
  escalationNumber: process.env.ESCALATION_NUMBER || '',
  businessHoursIst: process.env.BUSINESS_HOURS_IST || 'Mon-Sat 09:00-19:00',

  storeTranscript: toBool(process.env.STORE_TRANSCRIPT, false),
  enableRecording: toBool(process.env.ENABLE_RECORDING, false),
  piiMasking: toBool(process.env.PII_MASKING, false),
  logRetentionDays: toInt(process.env.LOG_RETENTION_DAYS, 30),

  adminAuthEnabled: toBool(process.env.ADMIN_AUTH_ENABLED, false),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || '',

  callbackTestNumber: process.env.CALLBACK_TEST_NUMBER || '9987034470'
};

cfg.openaiConfigured = !isPlaceholder(cfg.openaiApiKey);
cfg.supabaseConfigured = !isPlaceholder(cfg.supabaseUrl) && !isPlaceholder(cfg.supabaseServiceRoleKey);
cfg.livekitConfigured =
  !isPlaceholder(cfg.livekitUrl) && !isPlaceholder(cfg.livekitApiKey) && !isPlaceholder(cfg.livekitApiSecret);
cfg.sarvamConfigured = !isPlaceholder(cfg.sarvamTtsModel) && !isPlaceholder(cfg.sarvamSpeaker);
cfg.sarvamApiConfigured = !isPlaceholder(cfg.sarvamApiKey);
cfg.deepgramConfigured = !isPlaceholder(cfg.deepgramApiKey);

export const config = cfg;
export { isPlaceholder };
