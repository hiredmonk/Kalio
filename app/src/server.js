import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import formBody from '@fastify/formbody';
import websocketPlugin from '@fastify/websocket';

import { config } from './config.js';
import { createLivekitAccessToken, createLivekitServerApiToken } from './livekit-token.js';
import { getVoiceModelById, listVoiceModels, VOICE_MODEL_IDS } from './models.js';
import { validateSarvamSpeakerForModel } from './sarvam-compat.js';
import { ensureAdminAuth } from './auth.js';
import { renderAdminPage } from './admin-page.js';
import { renderDemoPage } from './demo-page.js';
import {
  getAgentConfig,
  upsertAgentConfig,
  createCallRecord,
  finalizeCallRecord,
  insertLivekitRuntimeEvents,
  getCallRecordByExternalId,
  listRecentCalls,
  deleteOldCalls
} from './db.js';
import { buildKnowledgeBrief, getKnowledgeGraphSnapshot, getScenarioById, listDemoScenarios } from './demo-knowledge.js';
import { createSessionStartFrame } from './frames.js';
import { buildCallContext, createStageSampler, sanitizeCaller, shouldLogDebug, summarizeFrame } from './logging.js';
import { Pipeline } from './pipeline.js';
import { buildCallSummary, buildDemoSystemPrompt, inferOutcomeFromTranscript } from './prompt.js';
import { RealtimeBridgeProcessor } from './processors/realtime-bridge-processor.js';
import { ExotelSerializer } from './serializers/exotel-serializer.js';
import { buildStructuredLeadLog, buildStructuredSummary, flattenTranscriptTurns } from './structured-log.js';
import { CallTask } from './call-task.js';

const fastify = Fastify({
  logger: config.logLevel ? { level: config.logLevel } : true
});

await fastify.register(formBody);
await fastify.register(websocketPlugin);

const activeSockets = new Set();
const callFlowDebugEnabled = shouldLogDebug(config, 'call_flow');

function nowIso() {
  return new Date().toISOString();
}

function createCallState() {
  return {
    callId: randomUUID(),
    streamId: null,
    fromNumber: null,
    startedAtIso: nowIso(),
    startedAtTs: Date.now(),
    transcriptLines: [],
    bridge: null,
    task: null,
    taskInitPromise: null,
    callRecordCreated: false,
    finalized: false,
    agentConfig: null
  };
}

function fallbackAgentConfig() {
  return {
    business_name: config.businessName,
    agent_name: config.agentName,
    language_mode: config.languageMode,
    escalation_number: config.escalationNumber,
    business_hours_ist: config.businessHoursIst,
    instructions: ''
  };
}

async function loadAgentConfigSafe(logger) {
  try {
    return await getAgentConfig();
  } catch (error) {
    logger?.warn?.({ err: error }, 'Using fallback config due to DB read failure');
    return fallbackAgentConfig();
  }
}

function parseClientSecretPayload(payload) {
  const clientSecret =
    payload?.value ||
    payload?.client_secret?.value ||
    payload?.session?.client_secret?.value ||
    payload?.secret ||
    null;
  const expiresAt =
    payload?.expires_at || payload?.client_secret?.expires_at || payload?.session?.client_secret?.expires_at || null;

  return {
    clientSecret,
    expiresAt,
    session: payload?.session || null
  };
}

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function configuredVoiceModels() {
  return listVoiceModels().filter((model) => {
    if (model.id === VOICE_MODEL_IDS.LIVEKIT_SARVAM_BULBUL_V3) {
      return config.enableLivekitModel;
    }
    return true;
  });
}

function resolveDefaultModelId(models) {
  if (!Array.isArray(models) || !models.length) {
    return null;
  }
  const configuredDefault = String(config.demoModelDefaultId || '').trim();
  if (configuredDefault && models.some((model) => model.id === configuredDefault)) {
    return configuredDefault;
  }
  if (models.some((model) => model.id === VOICE_MODEL_IDS.OPENAI_REALTIME_MINI)) {
    return VOICE_MODEL_IDS.OPENAI_REALTIME_MINI;
  }
  return models[0].id;
}

function modelAvailability(model) {
  if (!model) {
    return { available: false, reason: 'Unknown model' };
  }

  if (model.id === VOICE_MODEL_IDS.OPENAI_REALTIME_MINI) {
    if (!config.openaiConfigured) {
      return { available: false, reason: 'OPENAI_API_KEY is missing or placeholder' };
    }
    return { available: true, reason: null };
  }

  if (model.id === VOICE_MODEL_IDS.LIVEKIT_SARVAM_BULBUL_V3) {
    if (!config.enableLivekitModel) {
      return { available: false, reason: 'LiveKit model option is disabled by config' };
    }
    if (!config.livekitConfigured) {
      return { available: false, reason: 'LIVEKIT_URL/LIVEKIT_API_KEY/LIVEKIT_API_SECRET are missing' };
    }
    const validSarvamModels = ['bulbul:v2', 'bulbul:v3'];
    if (!validSarvamModels.includes(String(config.sarvamTtsModel).trim())) {
      return { available: false, reason: 'SARVAM_TTS_MODEL must be bulbul:v2 or bulbul:v3 for this runtime' };
    }
    const speakerCompatibility = validateSarvamSpeakerForModel(config.sarvamTtsModel, config.sarvamSpeaker);
    if (!speakerCompatibility.compatible) {
      return { available: false, reason: speakerCompatibility.reason };
    }
    if (
      config.livekitSttProvider !== 'deepgram' &&
      config.livekitSttProvider !== 'openai' &&
      config.livekitSttProvider !== 'sarvam'
    ) {
      return { available: false, reason: 'LIVEKIT_STT_PROVIDER must be "deepgram", "openai", or "sarvam"' };
    }
    if (config.livekitSttProvider === 'deepgram' && !config.deepgramConfigured) {
      return { available: false, reason: 'DEEPGRAM_API_KEY is missing or placeholder' };
    }
    if (config.livekitSttProvider === 'openai' && !config.openaiConfigured) {
      return { available: false, reason: 'OPENAI_API_KEY is missing or placeholder' };
    }
    if (config.livekitSttProvider === 'sarvam' && !config.sarvamApiConfigured) {
      return { available: false, reason: 'SARVAM_API_KEY is missing or placeholder' };
    }
    return { available: true, reason: null };
  }

  return { available: false, reason: 'Unsupported model_id' };
}

function buildModelListResponse() {
  const models = configuredVoiceModels();
  const defaultModelId = resolveDefaultModelId(models);
  return models.map((model) => {
    const availability = modelAvailability(model);
    const entry = {
      id: model.id,
      label: model.label,
      provider: model.provider,
      runtime_transport: model.runtime_transport,
      connection_type: model.connection_type,
      is_default: model.id === defaultModelId,
      available: availability.available,
      unavailable_reason: availability.reason
    };
    if (model.sarvam_tts_options) {
      entry.sarvam_tts_options = model.sarvam_tts_options;
    }
    return entry;
  });
}

function resolveLanguageMode(requestedLanguage, agentConfig) {
  const requested = String(requestedLanguage || '').trim().toLowerCase();
  if (requested === 'en' || requested === 'hinglish') {
    return requested;
  }
  return agentConfig.language_mode;
}

function parseScenarioRequest(body) {
  const scenarioId = String(body?.scenario_id || '').trim();
  const scenario = getScenarioById(scenarioId);
  if (!scenario) {
    throw new HttpError(400, 'Invalid scenario_id');
  }
  if (body?.agent_mode && String(body.agent_mode) !== scenario.agent_mode) {
    throw new HttpError(400, 'agent_mode must match selected scenario');
  }
  return { scenarioId, scenario };
}

function parseRequestedModelId(body, availableModels, forcedModelId = null) {
  const modelIdRaw = forcedModelId || body?.model_id || '';
  const modelId = String(modelIdRaw || '').trim();
  const defaultModelId = resolveDefaultModelId(availableModels);
  const resolvedModelId = modelId || defaultModelId;
  if (!resolvedModelId) {
    throw new HttpError(500, 'No voice models are configured');
  }
  const model = getVoiceModelById(resolvedModelId);
  const isAllowed = availableModels.some((item) => item.id === resolvedModelId);
  if (!model || !isAllowed) {
    throw new HttpError(400, 'Invalid model_id');
  }
  const availability = modelAvailability(model);
  if (!availability.available) {
    throw new HttpError(500, availability.reason || 'Selected model is not available');
  }
  return model;
}

async function createOpenAiConnection({ instructions }) {
  const tokenResponse = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.openaiApiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      expires_after: {
        anchor: 'created_at',
        seconds: 900
      },
      session: {
        type: 'realtime',
        model: config.openaiRealtimeModel,
        instructions,
        audio: {
          input: {
            turn_detection: { type: 'server_vad', create_response: false },
            transcription: { model: 'gpt-4o-mini-transcribe' }
          },
          output: {
            voice: config.openaiVoice
          }
        }
      }
    })
  });

  if (!tokenResponse.ok) {
    const errorText = await tokenResponse.text();
    throw new HttpError(502, `Failed to create realtime client secret: ${errorText.slice(0, 220)}`);
  }

  const openaiPayload = await tokenResponse.json();
  const parsedSecret = parseClientSecretPayload(openaiPayload);
  if (!parsedSecret.clientSecret) {
    throw new HttpError(502, 'OpenAI did not return client secret');
  }

  return {
    type: 'openai_webrtc',
    payload: {
      client_secret: parsedSecret.clientSecret,
      expires_at: parsedSecret.expiresAt,
      session: parsedSecret.session
    }
  };
}

function createLivekitConnection({
  callId,
  scenario,
  languageMode,
  instructions,
  model,
  sarvamTtsModelOverride,
  sarvamSpeakerOverride
}) {
  const roomName = `kallio-demo-${scenario.id}-${callId.slice(0, 8)}`;
  const participantIdentity = `web-${callId.slice(0, 12)}`;
  const ttlSeconds = config.livekitTokenTtlSeconds;
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const metadata = JSON.stringify({
    source: 'browser_demo',
    call_id: callId,
    scenario_id: scenario.id,
    scenario_label: scenario.label,
    agent_mode: scenario.agent_mode,
    call_direction: scenario.direction,
    language_mode: languageMode,
    model_id: model.id,
    model_provider: model.provider,
    runtime_transport: model.runtime_transport,
    llm: {
      provider: 'openai',
      model: config.openaiRealtimeModel
    },
    tts: {
      provider: 'sarvam',
      model: sarvamTtsModelOverride || config.sarvamTtsModel,
      speaker: sarvamSpeakerOverride || config.sarvamSpeaker,
      target_language_code: config.sarvamTargetLanguageCode
    },
    stt: {
      provider: config.livekitSttProvider,
      deepgram_model: config.deepgramSttModel,
      deepgram_language: config.deepgramSttLanguage,
      openai_model: config.openaiSttModel,
      openai_language: config.openaiSttLanguage,
    },
    instructions
  });

  const token = createLivekitAccessToken({
    apiKey: config.livekitApiKey,
    apiSecret: config.livekitApiSecret,
    identity: participantIdentity,
    name: 'Kallio Browser Demo',
    metadata,
    roomName,
    ttlSeconds
  });

  return {
    roomName,
    metadata,
    connection: {
      type: 'livekit_webrtc',
      payload: {
        url: config.livekitUrl,
        token,
        room_name: roomName,
        participant_identity: participantIdentity,
        expires_at: expiresAt,
        dispatch_status: 'requested',
        agent_ready_timeout_ms: config.livekitAgentReadyTimeoutMs,
        worker_turn_control: 'worker',
        browser_local_stt_enabled: config.livekitBrowserLocalSttEnabled,
        disable_browser_local_stt_fallback: config.livekitDisableBrowserLocalSttFallback,
        duplicate_transcript_cooldown_ms: config.livekitDuplicateTranscriptCooldownMs,
        stt_provider: config.livekitSttProvider,
      }
    }
  };
}

function normalizeLivekitHttpBaseUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }
  const withoutTrailingSlash = raw.replace(/\/+$/g, '');
  if (withoutTrailingSlash.startsWith('wss://')) {
    return `https://${withoutTrailingSlash.slice('wss://'.length)}`;
  }
  if (withoutTrailingSlash.startsWith('ws://')) {
    return `http://${withoutTrailingSlash.slice('ws://'.length)}`;
  }
  return withoutTrailingSlash;
}

function resolveLivekitDispatchUrl() {
  const configured = normalizeLivekitHttpBaseUrl(config.livekitAgentDispatchUrl || config.livekitUrl);
  if (!configured) {
    return '';
  }
  if (configured.includes('/twirp/livekit.AgentDispatchService/CreateDispatch')) {
    return configured;
  }
  return `${configured}/twirp/livekit.AgentDispatchService/CreateDispatch`;
}

function buildDispatchPayloadCandidates(roomName, metadata) {
  const agentName = String(config.livekitAgentName || '').trim();
  const base = {
    metadata
  };
  const withAgentName = agentName ? { ...base, agentName } : base;
  const withAgentNameSnake = agentName ? { ...base, agent_name: agentName } : base;
  return [
    { room: roomName, ...withAgentName },
    { roomName: roomName, ...withAgentName },
    { room_name: roomName, ...withAgentNameSnake }
  ];
}

async function dispatchLivekitAgent({
  roomName,
  metadata,
  callId,
  scenarioId,
  modelId,
  logger
}) {
  const dispatchUrl = resolveLivekitDispatchUrl();
  if (!dispatchUrl) {
    throw new HttpError(500, 'LIVEKIT_URL/LIVEKIT_AGENT_DISPATCH_URL missing for agent dispatch');
  }

  const accessToken = createLivekitServerApiToken({
    apiKey: config.livekitApiKey,
    apiSecret: config.livekitApiSecret,
    roomName,
    ttlSeconds: config.livekitAgentDispatchTokenTtlSeconds
  });

  const payloadCandidates = buildDispatchPayloadCandidates(roomName, metadata);
  const failures = [];

  logger.info(
    {
      call_id: callId,
      scenario_id: scenarioId,
      model_id: modelId,
      room_name: roomName,
      dispatch_url: dispatchUrl
    },
    'LiveKit agent dispatch started'
  );

  for (let index = 0; index < payloadCandidates.length; index += 1) {
    const payload = payloadCandidates[index];
    let response;
    let text = '';
    try {
      response = await fetch(dispatchUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      text = await response.text();
    } catch (error) {
      failures.push(`attempt_${index + 1}:network_error:${String(error?.message || error)}`);
      continue;
    }

    if (!response.ok) {
      const bodyPreview = text.slice(0, 220);
      failures.push(`attempt_${index + 1}:http_${response.status}:${bodyPreview}`);
      continue;
    }

    let dispatchId = null;
    let agentName = null;
    if (text) {
      try {
        const parsed = JSON.parse(text);
        dispatchId = parsed?.dispatch?.id || parsed?.dispatchId || parsed?.id || null;
        agentName = parsed?.dispatch?.agentName || parsed?.agentName || null;
      } catch {}
    }

    logger.info(
      {
        call_id: callId,
        scenario_id: scenarioId,
        model_id: modelId,
        room_name: roomName,
        dispatch_attempt: index + 1,
        dispatch_id: dispatchId,
        agent_name: agentName
      },
      'LiveKit agent dispatch completed'
    );

    return {
      status: 'ok',
      dispatch_id: dispatchId,
      agent_name: agentName
    };
  }

  logger.error(
    {
      call_id: callId,
      scenario_id: scenarioId,
      model_id: modelId,
      room_name: roomName,
      failures
    },
    'LiveKit agent dispatch failed'
  );

  throw new HttpError(502, `LiveKit agent dispatch failed: ${failures.slice(0, 2).join(' | ')}`.slice(0, 280));
}

async function createBrowserVoiceSession(body, logger, forcedModelId = null) {
  const { scenarioId, scenario } = parseScenarioRequest(body);
  const availableModels = configuredVoiceModels();
  const selectedModel = parseRequestedModelId(body, availableModels, forcedModelId);
  const agentConfig = await loadAgentConfigSafe(logger);
  const languageMode = resolveLanguageMode(body?.language_mode, agentConfig);
  const effectiveConfig = { ...agentConfig, language_mode: languageMode };
  const knowledgeBrief = buildKnowledgeBrief(scenarioId);
  const instructions = buildDemoSystemPrompt({
    agentConfig: effectiveConfig,
    scenario,
    knowledgeBrief
  });
  const callId = randomUUID();

  let connection;
  if (selectedModel.id === VOICE_MODEL_IDS.OPENAI_REALTIME_MINI) {
    connection = await createOpenAiConnection({ instructions });
  } else if (selectedModel.id === VOICE_MODEL_IDS.LIVEKIT_SARVAM_BULBUL_V3) {
    const sarvamTtsModelOverride = String(body?.sarvam_tts_model || '').trim() || null;
    const sarvamSpeakerOverride = String(body?.sarvam_speaker || '').trim() || null;
    if (sarvamTtsModelOverride && sarvamSpeakerOverride) {
      const speakerCheck = validateSarvamSpeakerForModel(sarvamTtsModelOverride, sarvamSpeakerOverride);
      if (!speakerCheck.compatible) {
        throw new HttpError(400, speakerCheck.reason);
      }
    }
    const livekitConnection = createLivekitConnection({
      callId,
      scenario,
      languageMode,
      instructions,
      model: selectedModel,
      sarvamTtsModelOverride,
      sarvamSpeakerOverride
    });
    const dispatchResult = await dispatchLivekitAgent({
      roomName: livekitConnection.roomName,
      metadata: livekitConnection.metadata,
      callId,
      scenarioId: scenario.id,
      modelId: selectedModel.id,
      logger
    });
    livekitConnection.connection.payload.dispatch_status = dispatchResult.status;
    livekitConnection.connection.payload.dispatch_id = dispatchResult.dispatch_id;
    livekitConnection.connection.payload.agent_name = dispatchResult.agent_name;
    connection = livekitConnection.connection;
  } else {
    throw new HttpError(400, 'Unsupported model_id');
  }

  try {
    await createCallRecord({
      exotelCallId: callId,
      fromNumber: null,
      startedAt: nowIso(),
      source: 'browser',
      agentMode: scenario.agent_mode,
      scenarioId: scenario.id,
      callDirection: scenario.direction,
      languageMode,
      modelId: selectedModel.id,
      modelProvider: selectedModel.provider,
      runtimeTransport: selectedModel.runtime_transport
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        call_id: callId,
        scenario_id: scenario.id,
        agent_mode: scenario.agent_mode,
        language_mode: languageMode,
        model_id: selectedModel.id
      },
      'Unable to create browser call record'
    );
  }

  return {
    call_id: callId,
    scenario_id: scenario.id,
    agent_mode: scenario.agent_mode,
    language_mode: languageMode,
    model_id: selectedModel.id,
    model_provider: selectedModel.provider,
    runtime_transport: selectedModel.runtime_transport,
    connection
  };
}

async function ensureCallRecord(callState, logger) {
  if (callState.callRecordCreated) {
    if (callFlowDebugEnabled) {
      logger.debug(
        {
          ...buildCallContext({
            component: 'server',
            source: 'exotel',
            callId: callState.callId,
            streamId: callState.streamId,
            fromNumber: callState.fromNumber,
            callerPolicy: config.logCallerPolicy
          }),
          stage: 'call_record_create_skipped'
        },
        'Call record creation skipped (already created)'
      );
    }
    return;
  }

  try {
    logger.info(
      {
        ...buildCallContext({
          component: 'server',
          source: 'exotel',
          callId: callState.callId,
          streamId: callState.streamId,
          fromNumber: callState.fromNumber,
          callerPolicy: config.logCallerPolicy
        }),
        stage: 'call_record_create_started'
      },
      'Call record creation started'
    );

    await createCallRecord({
      exotelCallId: callState.callId,
      fromNumber: callState.fromNumber,
      startedAt: callState.startedAtIso
    });
    callState.callRecordCreated = true;

    logger.info(
      {
        ...buildCallContext({
          component: 'server',
          source: 'exotel',
          callId: callState.callId,
          streamId: callState.streamId,
          fromNumber: callState.fromNumber,
          callerPolicy: config.logCallerPolicy
        }),
        stage: 'call_record_create_completed'
      },
      'Call record creation completed'
    );
  } catch (error) {
    logger.error(
      {
        err: error,
        ...buildCallContext({
          component: 'server',
          source: 'exotel',
          callId: callState.callId,
          streamId: callState.streamId,
          fromNumber: callState.fromNumber,
          callerPolicy: config.logCallerPolicy
        }),
        stage: 'call_record_create_failed'
      },
      'Unable to create call record'
    );
  }
}

async function finalizeCall(callState, logger) {
  if (callState.finalized) {
    return;
  }
  callState.finalized = true;

  try {
    logger.info(
      {
        ...buildCallContext({
          component: 'server',
          source: 'exotel',
          callId: callState.callId,
          streamId: callState.streamId,
          fromNumber: callState.fromNumber,
          callerPolicy: config.logCallerPolicy
        }),
        stage: 'call_finalize_started'
      },
      'Call finalize started'
    );

    if (callState.taskInitPromise) {
      await callState.taskInitPromise.catch((error) => {
        logger.warn(
          {
            err: error,
            ...buildCallContext({
              component: 'server',
              source: 'exotel',
              callId: callState.callId,
              streamId: callState.streamId,
              fromNumber: callState.fromNumber,
              callerPolicy: config.logCallerPolicy
            }),
            stage: 'task_init_incomplete_before_finalize'
          },
          'Task initialization did not complete before finalize'
        );
      });
      callState.taskInitPromise = null;
    }

    if (callState.task) {
      await callState.task.stop('finalize');
      callState.task = null;
    }

    if (callState.bridge) {
      callState.bridge.close();
    }

    const durationSec = Math.max(1, Math.round((Date.now() - callState.startedAtTs) / 1000));
    const outcome = inferOutcomeFromTranscript(callState.transcriptLines);
    const summary = buildCallSummary({
      transcriptLines: callState.transcriptLines,
      durationSec,
      fromNumber: callState.fromNumber
    });

    await finalizeCallRecord({
      exotelCallId: callState.callId,
      endedAt: nowIso(),
      durationSec,
      outcome,
      summary,
      transcript: config.storeTranscript ? callState.transcriptLines.join('\n') : null
    });

    logger.info(
      {
        ...buildCallContext({
          component: 'server',
          source: 'exotel',
          callId: callState.callId,
          streamId: callState.streamId,
          fromNumber: callState.fromNumber,
          callerPolicy: config.logCallerPolicy
        }),
        stage: 'call_finalize_completed',
        duration_sec: durationSec,
        outcome,
        transcript_turn_count: callState.transcriptLines.length
      },
      'Call finalize completed'
    );
  } catch (error) {
    logger.error(
      {
        err: error,
        ...buildCallContext({
          component: 'server',
          source: 'exotel',
          callId: callState.callId,
          streamId: callState.streamId,
          fromNumber: callState.fromNumber,
          callerPolicy: config.logCallerPolicy
        }),
        stage: 'call_finalize_failed'
      },
      'Unable to finalize call'
    );
  }
}

fastify.get('/health', async () => {
  return {
    status: 'ok',
    service: 'kallio-mvp',
    timestamp: nowIso(),
    openaiConfigured: config.openaiConfigured,
    openaiRealtimeModel: config.openaiRealtimeModel,
    openaiLlmModel: config.openaiLlmModel,
    livekitConfigured: config.livekitConfigured,
    supabaseConfigured: config.supabaseConfigured,
    activeCalls: activeSockets.size,
    demoScenarios: listDemoScenarios().length,
    demoModels: configuredVoiceModels().length
  };
});

fastify.post('/exotel/callback', async (request, reply) => {
  const payload = request.body || {};
  const event = String(payload.event || payload.CallStatus || payload.status || 'unknown');
  const callId = payload.call_id || payload.callId || payload.CallSid || null;

  fastify.log.info({ event, callId, payload }, 'Received Exotel callback');

  reply.code(200).send({ ok: true });
});

fastify.get('/admin', async (request, reply) => {
  if (!ensureAdminAuth(request, reply, config)) {
    return;
  }

  reply.type('text/html').send(renderAdminPage());
});

fastify.get('/admin/config', async (request, reply) => {
  if (!ensureAdminAuth(request, reply, config)) {
    return;
  }

  try {
    const agentConfig = await getAgentConfig();
    return agentConfig;
  } catch (error) {
    fastify.log.error({ err: error }, 'Failed loading agent config');
    reply.code(500).send('Failed to load config');
  }
});

fastify.post('/admin/config', async (request, reply) => {
  if (!ensureAdminAuth(request, reply, config)) {
    return;
  }

  const body = request.body || {};
  const payload = {
    business_name: body.business_name,
    agent_name: body.agent_name,
    instructions: body.instructions,
    language_mode: body.language_mode,
    escalation_number: body.escalation_number,
    business_hours_ist: body.business_hours_ist
  };

  try {
    const saved = await upsertAgentConfig(payload);
    return saved;
  } catch (error) {
    fastify.log.error({ err: error }, 'Failed to save agent config');
    reply.code(500).send('Failed to save config');
  }
});

fastify.get('/admin/calls', async (request, reply) => {
  if (!ensureAdminAuth(request, reply, config)) {
    return;
  }

  const limitRaw = Number.parseInt(String(request.query?.limit || '50'), 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 50;

  try {
    const rows = await listRecentCalls(limit);
    return rows;
  } catch (error) {
    fastify.log.error({ err: error }, 'Failed to load calls');
    reply.code(500).send('Failed to load calls');
  }
});

fastify.get('/', async (_request, reply) => {
  reply.redirect('/demo');
});

fastify.get('/demo', async (_request, reply) => {
  reply.type('text/html').send(
    renderDemoPage({
      livekitDisableBrowserLocalSttFallback: config.livekitDisableBrowserLocalSttFallback,
    }),
  );
});

fastify.get('/api/scenarios', async () => {
  return listDemoScenarios();
});

fastify.get('/api/knowledge/graph', async () => {
  return getKnowledgeGraphSnapshot();
});

fastify.get('/api/calls', async (request, reply) => {
  const limitRaw = Number.parseInt(String(request.query?.limit || '20'), 10);
  const sourceRaw = String(request.query?.source || '').trim().toLowerCase();
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 20;
  const source = sourceRaw === 'browser' || sourceRaw === 'exotel' ? sourceRaw : null;

  try {
    const rows = await listRecentCalls(limit, source);
    return rows;
  } catch (error) {
    fastify.log.error({ err: error }, 'Failed to load api calls');
    reply.code(500).send('Failed to load calls');
  }
});

fastify.get('/api/models', async () => {
  return buildModelListResponse();
});

fastify.post('/api/voice/session', async (request, reply) => {
  const body = request.body || {};
  fastify.log.info(
    {
      scenario_id: body?.scenario_id || null,
      requested_agent_mode: body?.agent_mode || null,
      requested_language_mode: body?.language_mode || null,
      requested_model_id: body?.model_id || null
    },
    'Voice session request received'
  );

  try {
    const payload = await createBrowserVoiceSession(body, fastify.log);
    fastify.log.info(
      {
        call_id: payload.call_id,
        scenario_id: payload.scenario_id,
        agent_mode: payload.agent_mode,
        language_mode: payload.language_mode,
        model_id: payload.model_id,
        model_provider: payload.model_provider,
        runtime_transport: payload.runtime_transport,
        dispatch_status: payload.connection?.payload?.dispatch_status || null,
        dispatch_id: payload.connection?.payload?.dispatch_id || null
      },
      'Voice session created'
    );
    return payload;
  } catch (error) {
    const statusCode = error instanceof HttpError ? error.statusCode : 500;
    const message = error instanceof HttpError ? error.message : 'Failed to create voice session';
    fastify.log.error(
      {
        err: error,
        scenario_id: body?.scenario_id || null,
        requested_model_id: body?.model_id || null
      },
      'Voice session request failed'
    );
    reply.code(statusCode).send(message);
  }
});

fastify.post('/api/realtime/session', async (request, reply) => {
  const body = request.body || {};
  fastify.log.info(
    {
      scenario_id: body?.scenario_id || null,
      requested_agent_mode: body?.agent_mode || null,
      requested_language_mode: body?.language_mode || null
    },
    'Realtime session compatibility request received'
  );

  try {
    const payload = await createBrowserVoiceSession(body, fastify.log, VOICE_MODEL_IDS.OPENAI_REALTIME_MINI);
    if (payload.connection?.type !== 'openai_webrtc' || !payload.connection?.payload?.client_secret) {
      throw new HttpError(502, 'OpenAI connection payload missing for compatibility route');
    }
    return {
      call_id: payload.call_id,
      scenario_id: payload.scenario_id,
      agent_mode: payload.agent_mode,
      client_secret: payload.connection.payload.client_secret,
      expires_at: payload.connection.payload.expires_at || null,
      session: payload.connection.payload.session || null,
      model_id: payload.model_id,
      model_provider: payload.model_provider,
      runtime_transport: payload.runtime_transport
    };
  } catch (error) {
    const statusCode = error instanceof HttpError ? error.statusCode : 500;
    const message = error instanceof HttpError ? error.message : 'Failed to create realtime session';
    fastify.log.error({ err: error }, 'Realtime compatibility session failed');
    reply.code(statusCode).send(message);
  }
});

fastify.post('/api/calls/:callId/finalize', async (request, reply) => {
  const callId = String(request.params?.callId || '').trim();
  const body = request.body || {};

  if (!callId) {
    reply.code(400).send('Missing callId');
    return;
  }

  const persistedCall = await getCallRecordByExternalId(callId).catch((error) => {
    fastify.log.warn({ err: error, callId }, 'Could not fetch existing call before finalize');
    return null;
  });

  const scenarioId = String(body.scenario_id || persistedCall?.scenario_id || '').trim();
  const scenario = getScenarioById(scenarioId);

  if (!scenario) {
    reply.code(400).send('Invalid or missing scenario_id');
    return;
  }

  const agentMode = String(body.agent_mode || persistedCall?.agent_mode || scenario.agent_mode);
  const modelId = String(body.model_id || persistedCall?.model_id || VOICE_MODEL_IDS.OPENAI_REALTIME_MINI);
  const modelProvider = String(
    body.model_provider ||
      persistedCall?.model_provider ||
      (modelId === VOICE_MODEL_IDS.LIVEKIT_SARVAM_BULBUL_V3 ? 'livekit' : 'openai')
  );
  const runtimeTransport = String(body.runtime_transport || persistedCall?.runtime_transport || 'web_webrtc');
  const startedAt = body.started_at || persistedCall?.started_at || nowIso();
  const endedAt = body.ended_at || nowIso();
  const transcriptTurns = Array.isArray(body.transcript_turns) ? body.transcript_turns : [];
  const runtimeEvents = Array.isArray(body.runtime_events) ? body.runtime_events : [];
  const livekitFailureReasonRaw = String(body.livekit_failure_reason || persistedCall?.livekit_failure_reason || '').trim();
  const livekitFailureReason = livekitFailureReasonRaw || null;

  fastify.log.info(
    {
      call_id: callId,
      scenario_id: scenario.id,
      agent_mode: agentMode,
      model_id: modelId,
      transcript_turn_count: transcriptTurns.length,
      runtime_event_count: runtimeEvents.length,
      livekit_failure_reason: livekitFailureReason
    },
    'Finalize call request received'
  );

  if (!persistedCall) {
    try {
      await createCallRecord({
        exotelCallId: callId,
        fromNumber: null,
        startedAt,
        source: 'browser',
        scenarioId: scenario.id,
        agentMode,
        callDirection: scenario.direction,
        modelId,
        modelProvider,
        runtimeTransport
      });
    } catch (error) {
      fastify.log.warn(
        {
          err: error,
          call_id: callId,
          scenario_id: scenario.id,
          agent_mode: agentMode,
          model_id: modelId
        },
        'Unable to create fallback browser call record'
      );
    }
  }

  const startedTs = new Date(startedAt).getTime();
  const endedTs = new Date(endedAt).getTime();
  const rawDuration = Number.isFinite(startedTs) && Number.isFinite(endedTs) ? Math.round((endedTs - startedTs) / 1000) : 0;
  const durationSec = Math.max(1, rawDuration);

  const structured = buildStructuredLeadLog({
    transcriptTurns,
    scenarioId: scenario.id,
    agentMode,
    callId
  });
  const summary = buildStructuredSummary(structured.extraction);
  const transcriptText = flattenTranscriptTurns(transcriptTurns);
  const transcriptToStore = transcriptText || null;

  let finalRow = null;
  try {
    finalRow = await finalizeCallRecord({
      exotelCallId: callId,
      endedAt,
      durationSec,
      outcome: structured.outcome,
      summary,
      transcript: transcriptToStore,
      transcriptTurns,
      structuredData: structured.extraction,
      intent: structured.extraction.intent,
      propertyType: structured.extraction.property_type,
      budgetRange: structured.extraction.budget_range,
      preferredLocation: structured.extraction.preferred_location,
      timeline: structured.extraction.timeline,
      nextAction: structured.extraction.next_action,
      modelId,
      modelProvider,
      runtimeTransport,
      livekitFailureReason
    });
  } catch (error) {
    fastify.log.error(
      {
        err: error,
        call_id: callId,
        scenario_id: scenario.id,
        agent_mode: agentMode,
        model_id: modelId
      },
      'Failed to finalize browser call'
    );
    reply.code(500).send('Unable to finalize call log');
    return;
  }

  fastify.log.info(
    {
      call_id: callId,
      scenario_id: scenario.id,
      agent_mode: agentMode,
      model_id: modelId,
      outcome: structured.outcome,
      runtime_event_count: runtimeEvents.length,
      livekit_failure_reason: livekitFailureReason
    },
    'Finalize call completed'
  );

  if (runtimeEvents.length > 0) {
    try {
      const runtimeEventResult = await insertLivekitRuntimeEvents({
        callId,
        events: runtimeEvents,
      });
      fastify.log.info(
        {
          call_id: callId,
          runtime_event_count: runtimeEvents.length,
          runtime_event_inserted: runtimeEventResult.inserted,
          runtime_event_status: runtimeEventResult.skipped || 'ok',
        },
        'LiveKit runtime events persisted'
      );
    } catch (error) {
      fastify.log.warn(
        {
          err: error,
          call_id: callId,
          runtime_event_count: runtimeEvents.length,
        },
        'Failed to persist LiveKit runtime events'
      );
    }
  }

  return {
    call_id: callId,
    summary,
    outcome: structured.outcome,
    structured_data: structured.extraction,
    row: finalRow
  };
});

fastify.get('/exotel/ws', { websocket: true }, async (connection, request) => {
  const logger = request.log;
  const socket = connection.socket;
  const callState = createCallState();
  const shouldSampleStage = createStageSampler(config.logSampleAudioEventsEvery);
  const serializer = new ExotelSerializer({
    outboundEventName: config.exotelOutboundEvent,
    logger,
    debugEnabled: callFlowDebugEnabled,
    callerPolicy: config.logCallerPolicy,
    sampleAudioEvery: config.logSampleAudioEventsEvery
  });
  activeSockets.add(socket);

  const logFlow = {
    info(stage, payload = {}, message = 'Exotel call flow') {
      logger.info(
        {
          ...buildCallContext({
            component: 'server',
            source: 'exotel',
            callId: callState.callId,
            streamId: callState.streamId,
            fromNumber: callState.fromNumber,
            callerPolicy: config.logCallerPolicy
          }),
          stage,
          ...payload
        },
        message
      );
    },
    warn(stage, payload = {}, message = 'Exotel call flow warning') {
      logger.warn(
        {
          ...buildCallContext({
            component: 'server',
            source: 'exotel',
            callId: callState.callId,
            streamId: callState.streamId,
            fromNumber: callState.fromNumber,
            callerPolicy: config.logCallerPolicy
          }),
          stage,
          ...payload
        },
        message
      );
    },
    error(stage, payload = {}, message = 'Exotel call flow error') {
      logger.error(
        {
          ...buildCallContext({
            component: 'server',
            source: 'exotel',
            callId: callState.callId,
            streamId: callState.streamId,
            fromNumber: callState.fromNumber,
            callerPolicy: config.logCallerPolicy
          }),
          stage,
          ...payload
        },
        message
      );
    },
    debug(stage, payload = {}, message = 'Exotel call flow debug') {
      if (!callFlowDebugEnabled) {
        return;
      }
      logger.debug(
        {
          ...buildCallContext({
            component: 'server',
            source: 'exotel',
            callId: callState.callId,
            streamId: callState.streamId,
            fromNumber: callState.fromNumber,
            callerPolicy: config.logCallerPolicy
          }),
          stage,
          ...payload
        },
        message
      );
    }
  };

  logFlow.info('ws_connected', { active_calls: activeSockets.size }, 'Exotel websocket connected');

  async function ensureTask(startFrame = null) {
    if (callState.task) {
      logFlow.debug('task_init_skipped_existing', {}, 'Call task already initialized');
      return;
    }
    if (callState.taskInitPromise) {
      logFlow.debug('task_init_waiting', {}, 'Waiting for existing call task initialization');
      await callState.taskInitPromise;
      return;
    }

    callState.taskInitPromise = (async () => {
      logFlow.info('task_init_started', {}, 'Call task initialization started');
      callState.agentConfig = await loadAgentConfigSafe(logger);

      const processor = new RealtimeBridgeProcessor({
        socket,
        serializer,
        callState,
        config,
        agentConfig: callState.agentConfig,
        logger,
        onTranscriptFrame: () => {
          callState.task?.touch();
        },
        debugEnabled: callFlowDebugEnabled,
        sampleAudioEvery: config.logSampleAudioEventsEvery
      });

      const pipeline = new Pipeline([processor], {
        logger,
        debugEnabled: callFlowDebugEnabled
      });

      callState.task = new CallTask({
        callId: callState.callId,
        pipeline,
        logger,
        source: 'exotel',
        debugEnabled: callFlowDebugEnabled,
        heartbeatMs: config.callHeartbeatMs,
        idleTimeoutMs: config.callIdleTimeoutMs,
        idleCheckMs: config.callIdleCheckMs,
        cancelOnIdleTimeout: true,
        onIdleTimeout: ({ callId, idleMs }) => {
          logFlow.warn('task_idle_timeout', { call_id: callId, idle_ms: idleMs }, 'Call idle timeout reached');
        },
        onError: ({ error, callId }) => {
          logFlow.error('task_error', { err: error, call_id: callId }, 'Call task error');
        }
      });

      const initialFrame =
        startFrame ||
        createSessionStartFrame({
          callId: callState.callId,
          streamId: callState.streamId,
          fromNumber: callState.fromNumber
        });

      await callState.task.start(initialFrame);
      logFlow.info('task_init_completed', {}, 'Call task initialization completed');
    })();

    try {
      await callState.taskInitPromise;
    } catch (error) {
      logFlow.error('task_init_failed', { err: error }, 'Call task initialization failed');
      throw error;
    } finally {
      callState.taskInitPromise = null;
    }
  }

  function applyFrameContext(frame) {
    if (!frame || typeof frame !== 'object') {
      return;
    }
    const previousCallId = callState.callId;
    const previousStreamId = callState.streamId;
    const previousFrom = callState.fromNumber;

    if (frame.callId) {
      callState.callId = frame.callId;
    }
    if (frame.streamId) {
      callState.streamId = frame.streamId;
    }
    if (frame.fromNumber) {
      callState.fromNumber = frame.fromNumber;
    }

    if (
      callFlowDebugEnabled &&
      (previousCallId !== callState.callId || previousStreamId !== callState.streamId || previousFrom !== callState.fromNumber)
    ) {
      logFlow.debug(
        'frame_context_updated',
        {
          frame_type: frame.type || 'unknown',
          caller: sanitizeCaller(callState.fromNumber, config.logCallerPolicy)
        },
        'Frame context updated from incoming payload'
      );
    }
  }

  socket.on('message', async (rawMessage) => {
    try {
      const frame = await serializer.deserialize(rawMessage);
      applyFrameContext(frame);

      if (frame.type === 'input.audio') {
        if (callFlowDebugEnabled && shouldSampleStage('server_input_audio_received')) {
          logFlow.debug(
            'frame_received',
            {
              direction: 'downstream',
              ...summarizeFrame(frame)
            },
            'Received Exotel audio frame'
          );
        }
      } else if (callFlowDebugEnabled) {
        logFlow.debug(
          'frame_received',
          {
            direction: 'downstream',
            ...summarizeFrame(frame)
          },
          'Received Exotel frame'
        );
      }

      if (frame.type === 'session.start') {
        logFlow.info('session_start_received', summarizeFrame(frame), 'Received Exotel session start');
        await ensureCallRecord(callState, logger);
        await ensureTask(frame);
        return;
      }

      if (frame.type === 'input.audio') {
        if (!callState.callRecordCreated) {
          await ensureCallRecord(callState, logger);
        }
        await ensureTask();
        await callState.task?.push(frame);
        return;
      }

      if (frame.type === 'input.dtmf') {
        logFlow.info(
          'dtmf_received',
          {
            ...summarizeFrame(frame),
            dtmf_digit: frame.digit || null
          },
          'Exotel DTMF input received'
        );
        await callState.task?.push(frame);
        return;
      }

      if (frame.type === 'session.stop') {
        logFlow.info('session_stop_received', summarizeFrame(frame), 'Received Exotel session stop');
        await finalizeCall(callState, logger);
        try {
          socket.close();
        } catch {
          // no-op
        }
        return;
      }

      logFlow.debug('unsupported_frame_ignored', summarizeFrame(frame), 'Ignoring unsupported Exotel frame');
    } catch (error) {
      logFlow.error('ws_message_handling_failed', { err: error }, 'Failed handling Exotel websocket message');
    }
  });

  socket.on('close', async (code, reasonBuffer) => {
    activeSockets.delete(socket);
    await finalizeCall(callState, logger);
    logFlow.info(
      'ws_closed',
      {
        close_code: code || null,
        close_reason: reasonBuffer ? reasonBuffer.toString() : '',
        active_calls: activeSockets.size
      },
      'Exotel websocket closed'
    );
  });

  socket.on('error', (error) => {
    logFlow.error('ws_error', { err: error }, 'Exotel websocket error');
  });
});

setInterval(async () => {
  try {
    await deleteOldCalls(config.logRetentionDays);
  } catch (error) {
    fastify.log.warn({ err: error }, 'Failed log retention cleanup');
  }
}, 12 * 60 * 60 * 1000).unref();

try {
  await fastify.listen({
    host: '0.0.0.0',
    port: config.port
  });

  fastify.log.info(
    {
      port: config.port,
      openaiConfigured: config.openaiConfigured,
      openaiRealtimeModel: config.openaiRealtimeModel,
      openaiLlmModel: config.openaiLlmModel,
      livekitConfigured: config.livekitConfigured,
      sarvamTtsModel: config.sarvamTtsModel,
      sarvamSpeaker: config.sarvamSpeaker,
      supabaseConfigured: config.supabaseConfigured,
      adminAuthEnabled: config.adminAuthEnabled
    },
    'Kallio MVP server started'
  );

  const sarvamCompatibility = validateSarvamSpeakerForModel(config.sarvamTtsModel, config.sarvamSpeaker);
  if (!sarvamCompatibility.compatible) {
    fastify.log.error(
      {
        sarvam_tts_model: config.sarvamTtsModel,
        sarvam_speaker: config.sarvamSpeaker,
        reason: sarvamCompatibility.reason
      },
      'LiveKit Sarvam configuration is invalid; livekit_sarvam_bulbul_v3 sessions will fail'
    );
  }
} catch (error) {
  fastify.log.error({ err: error }, 'Failed to start server');
  process.exit(1);
}
