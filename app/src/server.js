import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import formBody from '@fastify/formbody';
import websocketPlugin from '@fastify/websocket';

import { config } from './config.js';
import { ensureAdminAuth } from './auth.js';
import { renderAdminPage } from './admin-page.js';
import { renderDemoPage } from './demo-page.js';
import {
  getAgentConfig,
  upsertAgentConfig,
  createCallRecord,
  finalizeCallRecord,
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
    supabaseConfigured: config.supabaseConfigured,
    activeCalls: activeSockets.size,
    demoScenarios: listDemoScenarios().length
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
  reply.type('text/html').send(renderDemoPage());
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

fastify.post('/api/realtime/session', async (request, reply) => {
  const body = request.body || {};
  const scenarioId = String(body.scenario_id || '').trim();
  const requestedLanguage = String(body.language_mode || '').trim().toLowerCase();
  const scenario = getScenarioById(scenarioId);

  fastify.log.info(
    {
      scenario_id: scenarioId || null,
      requested_agent_mode: body.agent_mode ? String(body.agent_mode) : null,
      requested_language_mode: requestedLanguage || null
    },
    'Realtime session request received'
  );

  if (!scenario) {
    reply.code(400).send('Invalid scenario_id');
    return;
  }

  if (body.agent_mode && String(body.agent_mode) !== scenario.agent_mode) {
    reply.code(400).send('agent_mode must match selected scenario');
    return;
  }

  if (!config.openaiConfigured) {
    reply.code(500).send('OPENAI_API_KEY is missing or placeholder');
    return;
  }

  const agentConfig = await loadAgentConfigSafe(fastify.log);
  const languageMode = requestedLanguage === 'en' || requestedLanguage === 'hinglish'
    ? requestedLanguage
    : agentConfig.language_mode;
  const effectiveConfig = { ...agentConfig, language_mode: languageMode };
  const knowledgeBrief = buildKnowledgeBrief(scenarioId);
  const instructions = buildDemoSystemPrompt({
    agentConfig: effectiveConfig,
    scenario,
    knowledgeBrief
  });

  let openaiPayload;
  try {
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
              turn_detection: { type: 'server_vad' },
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
      fastify.log.error(
        {
          scenario_id: scenario.id,
          agent_mode: scenario.agent_mode,
          language_mode: languageMode,
          status: tokenResponse.status,
          errorText
        },
        'OpenAI realtime client_secrets failed'
      );
      reply.code(502).send('Failed to create realtime client secret');
      return;
    }

    openaiPayload = await tokenResponse.json();
  } catch (error) {
    fastify.log.error(
      {
        err: error,
        scenario_id: scenario.id,
        agent_mode: scenario.agent_mode,
        language_mode: languageMode
      },
      'OpenAI realtime client secret request failed'
    );
    reply.code(502).send('Failed to connect to OpenAI realtime API');
    return;
  }

  const parsedSecret = parseClientSecretPayload(openaiPayload);
  if (!parsedSecret.clientSecret) {
    fastify.log.error(
      {
        scenario_id: scenario.id,
        agent_mode: scenario.agent_mode,
        language_mode: languageMode,
        openaiPayload
      },
      'Realtime client secret missing in response'
    );
    reply.code(502).send('OpenAI did not return client secret');
    return;
  }

  const callId = randomUUID();

  try {
    await createCallRecord({
      exotelCallId: callId,
      fromNumber: null,
      startedAt: nowIso(),
      source: 'browser',
      agentMode: scenario.agent_mode,
      scenarioId: scenario.id,
      callDirection: scenario.direction,
      languageMode
    });
  } catch (error) {
    fastify.log.error(
      {
        err: error,
        call_id: callId,
        scenario_id: scenario.id,
        agent_mode: scenario.agent_mode,
        language_mode: languageMode
      },
      'Unable to create browser call record'
    );
  }

  fastify.log.info(
    {
      call_id: callId,
      scenario_id: scenario.id,
      agent_mode: scenario.agent_mode,
      language_mode: languageMode,
      expires_at: parsedSecret.expiresAt || null
    },
    'Realtime session created'
  );

  return {
    call_id: callId,
    scenario_id: scenario.id,
    agent_mode: scenario.agent_mode,
    client_secret: parsedSecret.clientSecret,
    expires_at: parsedSecret.expiresAt,
    session: parsedSecret.session
  };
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
  const startedAt = body.started_at || persistedCall?.started_at || nowIso();
  const endedAt = body.ended_at || nowIso();
  const transcriptTurns = Array.isArray(body.transcript_turns) ? body.transcript_turns : [];

  fastify.log.info(
    {
      call_id: callId,
      scenario_id: scenario.id,
      agent_mode: agentMode,
      transcript_turn_count: transcriptTurns.length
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
        callDirection: scenario.direction
      });
    } catch (error) {
      fastify.log.warn(
        {
          err: error,
          call_id: callId,
          scenario_id: scenario.id,
          agent_mode: agentMode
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
      nextAction: structured.extraction.next_action
    });
  } catch (error) {
    fastify.log.error(
      {
        err: error,
        call_id: callId,
        scenario_id: scenario.id,
        agent_mode: agentMode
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
      outcome: structured.outcome
    },
    'Finalize call completed'
  );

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
      supabaseConfigured: config.supabaseConfigured,
      adminAuthEnabled: config.adminAuthEnabled
    },
    'Kallio MVP server started'
  );
} catch (error) {
  fastify.log.error({ err: error }, 'Failed to start server');
  process.exit(1);
}
