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
import { parseExotelMessage } from './exotel.js';
import { RealtimeBridge } from './realtime-bridge.js';
import { buildCallSummary, buildDemoSystemPrompt, inferOutcomeFromTranscript } from './prompt.js';
import { buildStructuredLeadLog, buildStructuredSummary, flattenTranscriptTurns } from './structured-log.js';

const fastify = Fastify({ logger: true });

await fastify.register(formBody);
await fastify.register(websocketPlugin);

const activeSockets = new Set();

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
    return;
  }

  try {
    await createCallRecord({
      exotelCallId: callState.callId,
      fromNumber: callState.fromNumber,
      startedAt: callState.startedAtIso
    });
    callState.callRecordCreated = true;
  } catch (error) {
    logger.error({ err: error, callId: callState.callId }, 'Unable to create call record');
  }
}

async function finalizeCall(callState, logger) {
  if (callState.finalized) {
    return;
  }
  callState.finalized = true;

  try {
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
  } catch (error) {
    logger.error({ err: error, callId: callState.callId }, 'Unable to finalize call');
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
  activeSockets.add(socket);

  logger.info({ callId: callState.callId }, 'Exotel websocket connected');

  socket.on('message', async (rawMessage) => {
    const parsed = parseExotelMessage(rawMessage);

    if (parsed.kind === 'start') {
      if (parsed.callId) {
        callState.callId = parsed.callId;
      }
      if (parsed.streamId) {
        callState.streamId = parsed.streamId;
      }
      if (parsed.fromNumber) {
        callState.fromNumber = parsed.fromNumber;
      }

      await ensureCallRecord(callState, logger);

      callState.agentConfig = await loadAgentConfigSafe(logger);

      callState.bridge = new RealtimeBridge({
        exotelSocket: socket,
        callState,
        config,
        agentConfig: callState.agentConfig,
        logger
      });

      try {
        await callState.bridge.connect();
      } catch (error) {
        logger.error({ err: error }, 'OpenAI bridge connection failed');
      }

      return;
    }

    if (parsed.kind === 'audio') {
      if (parsed.streamId && !callState.streamId) {
        callState.streamId = parsed.streamId;
      }

      if (parsed.callId && callState.callId !== parsed.callId) {
        callState.callId = parsed.callId;
      }

      if (!callState.callRecordCreated) {
        await ensureCallRecord(callState, logger);
      }

      if (!callState.bridge) {
        callState.agentConfig = await loadAgentConfigSafe(logger);
        callState.bridge = new RealtimeBridge({
          exotelSocket: socket,
          callState,
          config,
          agentConfig: callState.agentConfig,
          logger
        });

        try {
          await callState.bridge.connect();
        } catch (error) {
          logger.error({ err: error }, 'OpenAI bridge lazy connect failed');
        }
      }

      callState.bridge?.forwardCallerAudio(parsed.audioBase64);
      return;
    }

    if (parsed.kind === 'stop') {
      await finalizeCall(callState, logger);
      try {
        socket.close();
      } catch {
        // no-op
      }
    }
  });

  socket.on('close', async () => {
    activeSockets.delete(socket);
    await finalizeCall(callState, logger);
    logger.info({ callId: callState.callId }, 'Exotel websocket closed');
  });

  socket.on('error', (error) => {
    logger.error({ err: error, callId: callState.callId }, 'Exotel websocket error');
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
