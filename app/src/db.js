import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

const memoryStore = {
  agentConfig: null,
  calls: [],
  livekitRuntimeEvents: []
};

const supabase = config.supabaseConfigured
  ? createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: { persistSession: false }
    })
  : null;

const createExtraColumns = [
  'source',
  'agent_mode',
  'scenario_id',
  'call_direction',
  'language_mode',
  'model_id',
  'model_provider',
  'runtime_transport'
];
const finalizeExtraColumns = [
  'intent',
  'property_type',
  'budget_range',
  'preferred_location',
  'timeline',
  'next_action',
  'structured_data',
  'transcript_turns',
  'model_id',
  'model_provider',
  'runtime_transport',
  'livekit_failure_reason'
];

function maskNumber(number) {
  if (!number) {
    return null;
  }
  const digits = String(number).replace(/\D/g, '');
  if (digits.length < 4) {
    return '****';
  }
  return `${'*'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

function normalizeAgentConfig(input = {}) {
  return {
    business_name: input.business_name || config.businessName,
    agent_name: input.agent_name || config.agentName,
    instructions: input.instructions || '',
    language_mode: input.language_mode || config.languageMode,
    escalation_number: input.escalation_number || config.escalationNumber || null,
    business_hours_ist: input.business_hours_ist || config.businessHoursIst || null,
    updated_at: new Date().toISOString()
  };
}

function isMissingColumnError(error) {
  const message = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toUpperCase();
  if (code === '42703' || code === 'PGRST204') {
    return true;
  }
  const sqlMissingColumn = message.includes('column') && message.includes('does not exist');
  const schemaCacheMissingColumn =
    message.includes('schema cache') && message.includes('could not find') && message.includes('column');
  return sqlMissingColumn || schemaCacheMissingColumn;
}

function isMissingRelationError(error) {
  const message = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toUpperCase();
  if (code === '42P01' || code === 'PGRST205') {
    return true;
  }
  return message.includes('relation') && message.includes('does not exist');
}

function omitKeys(payload, keys) {
  const next = { ...payload };
  for (const key of keys) {
    delete next[key];
  }
  return next;
}

async function insertCallRow(payload) {
  let result = await supabase.from('calls').insert(payload).select('*').single();
  if (!result.error || !isMissingColumnError(result.error)) {
    return result;
  }

  const legacyPayload = omitKeys(payload, createExtraColumns);
  result = await supabase.from('calls').insert(legacyPayload).select('*').single();
  return result;
}

async function updateCallRow(exotelCallId, payload) {
  let result = await supabase
    .from('calls')
    .update(payload)
    .eq('exotel_call_id', exotelCallId)
    .select('*')
    .maybeSingle();

  if (!result.error || !isMissingColumnError(result.error)) {
    return result;
  }

  const legacyPayload = omitKeys(payload, finalizeExtraColumns);
  result = await supabase
    .from('calls')
    .update(legacyPayload)
    .eq('exotel_call_id', exotelCallId)
    .select('*')
    .maybeSingle();

  return result;
}

export async function getAgentConfig() {
  if (!supabase) {
    return normalizeAgentConfig(memoryStore.agentConfig || {});
  }

  const { data, error } = await supabase
    .from('agent_config')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to fetch agent config: ${error.message}`);
  }

  if (!data) {
    return normalizeAgentConfig({});
  }

  return normalizeAgentConfig(data);
}

export async function upsertAgentConfig(nextConfig) {
  const normalized = normalizeAgentConfig(nextConfig);

  if (!supabase) {
    memoryStore.agentConfig = normalized;
    return normalized;
  }

  const { data: existing, error: existingError } = await supabase
    .from('agent_config')
    .select('id')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingError) {
    throw new Error(`Failed to read agent config: ${existingError.message}`);
  }

  let result;
  if (existing?.id) {
    result = await supabase
      .from('agent_config')
      .update(normalized)
      .eq('id', existing.id)
      .select('*')
      .single();
  } else {
    result = await supabase.from('agent_config').insert(normalized).select('*').single();
  }

  if (result.error) {
    throw new Error(`Failed to upsert agent config: ${result.error.message}`);
  }

  return normalizeAgentConfig(result.data);
}

export async function createCallRecord({
  exotelCallId,
  fromNumber,
  startedAt,
  source = 'exotel',
  agentMode = null,
  scenarioId = null,
  callDirection = null,
  languageMode = null,
  modelId = null,
  modelProvider = null,
  runtimeTransport = null
}) {
  const payload = {
    exotel_call_id: exotelCallId,
    from_number: config.piiMasking ? maskNumber(fromNumber) : fromNumber || null,
    started_at: startedAt,
    status: 'in_progress',
    outcome: 'other',
    callback_requested: source === 'browser' ? false : true,
    source,
    agent_mode: agentMode,
    scenario_id: scenarioId,
    call_direction: callDirection,
    language_mode: languageMode,
    model_id: modelId,
    model_provider: modelProvider,
    runtime_transport: runtimeTransport
  };

  if (!supabase) {
    memoryStore.calls.unshift({
      id: `mem_${Date.now()}`,
      ...payload,
      created_at: new Date().toISOString()
    });
    return memoryStore.calls[0];
  }

  const { data, error } = await insertCallRow(payload);

  if (error) {
    throw new Error(`Failed to create call record: ${error.message}`);
  }

  return data;
}

export async function finalizeCallRecord({
  exotelCallId,
  endedAt,
  durationSec,
  outcome,
  summary,
  transcript,
  transcriptTurns = null,
  structuredData = null,
  intent = null,
  propertyType = null,
  budgetRange = null,
  preferredLocation = null,
  timeline = null,
  nextAction = null,
  modelId = null,
  modelProvider = null,
  runtimeTransport = null,
  livekitFailureReason = null
}) {
  const payload = {
    ended_at: endedAt,
    duration_sec: durationSec,
    outcome,
    summary,
    transcript,
    status: 'completed',
    transcript_turns: transcriptTurns,
    structured_data: structuredData,
    intent,
    property_type: propertyType,
    budget_range: budgetRange,
    preferred_location: preferredLocation,
    timeline,
    next_action: nextAction,
    model_id: modelId,
    model_provider: modelProvider,
    runtime_transport: runtimeTransport,
    livekit_failure_reason: livekitFailureReason
  };

  if (!supabase) {
    const call = memoryStore.calls.find((item) => item.exotel_call_id === exotelCallId);
    if (call) {
      Object.assign(call, payload);
    }
    return call || null;
  }

  const { data, error } = await updateCallRow(exotelCallId, payload);

  if (error) {
    throw new Error(`Failed to finalize call record: ${error.message}`);
  }

  return data;
}

export async function getCallRecordByExternalId(exotelCallId) {
  if (!supabase) {
    return memoryStore.calls.find((item) => item.exotel_call_id === exotelCallId) || null;
  }

  const { data, error } = await supabase
    .from('calls')
    .select('*')
    .eq('exotel_call_id', exotelCallId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load call: ${error.message}`);
  }

  return data || null;
}

export async function listRecentCalls(limit = 50, source = null) {
  if (!supabase) {
    const rows = source ? memoryStore.calls.filter((item) => item.source === source) : memoryStore.calls;
    return rows.slice(0, limit);
  }

  let query = supabase.from('calls').select('*').order('created_at', { ascending: false }).limit(limit);
  if (source) {
    query = query.eq('source', source);
  }
  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to list calls: ${error.message}`);
  }

  return data || [];
}

export async function deleteOldCalls(days) {
  if (!supabase) {
    const threshold = Date.now() - days * 24 * 60 * 60 * 1000;
    memoryStore.calls = memoryStore.calls.filter((row) => {
      const createdAt = new Date(row.created_at || row.started_at || Date.now()).getTime();
      return createdAt >= threshold;
    });
    memoryStore.livekitRuntimeEvents = memoryStore.livekitRuntimeEvents.filter((row) => {
      const createdAt = new Date(row.created_at || Date.now()).getTime();
      return createdAt >= threshold;
    });
    return;
  }

  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from('calls').delete().lt('created_at', cutoff);
  if (error) {
    throw new Error(`Failed to delete old calls: ${error.message}`);
  }
  const { error: runtimeError } = await supabase.from('livekit_runtime_events').delete().lt('created_at', cutoff);
  if (runtimeError && !isMissingRelationError(runtimeError)) {
    throw new Error(`Failed to delete livekit runtime events: ${runtimeError.message}`);
  }
}

function sanitizeRuntimeEvent(callId, event, index) {
  if (!event || typeof event !== 'object') {
    return null;
  }
  const eventType = String(event.type || '').trim();
  if (!eventType) {
    return null;
  }
  const levelRaw = String(event.level || 'info').trim().toLowerCase();
  const level = levelRaw === 'error' || levelRaw === 'warn' || levelRaw === 'info' ? levelRaw : 'info';
  let createdAt = new Date().toISOString();
  if (event.ts) {
    const parsed = new Date(event.ts);
    if (Number.isFinite(parsed.getTime())) {
      createdAt = parsed.toISOString();
    }
  }
  const callIdFromEvent = String(event.call_id || callId || '').trim() || null;
  return {
    call_id: callIdFromEvent,
    room_name: typeof event?.details?.room_name === 'string' ? event.details.room_name : null,
    event_type: eventType,
    level,
    payload_json: event,
    seq: Number.isFinite(Number(event.seq)) ? Number(event.seq) : index + 1,
    created_at: createdAt,
  };
}

export async function insertLivekitRuntimeEvents({ callId, events = [] }) {
  const normalizedCallId = String(callId || '').trim() || null;
  const rows = Array.isArray(events)
    ? events
        .slice(-800)
        .map((event, index) => sanitizeRuntimeEvent(normalizedCallId, event, index))
        .filter(Boolean)
    : [];
  if (!rows.length) {
    return { inserted: 0 };
  }

  if (!supabase) {
    memoryStore.livekitRuntimeEvents.push(...rows);
    if (memoryStore.livekitRuntimeEvents.length > 5000) {
      memoryStore.livekitRuntimeEvents = memoryStore.livekitRuntimeEvents.slice(-5000);
    }
    return { inserted: rows.length };
  }

  const { error } = await supabase.from('livekit_runtime_events').insert(rows);
  if (!error) {
    return { inserted: rows.length };
  }
  if (isMissingRelationError(error) || isMissingColumnError(error)) {
    return { inserted: 0, skipped: 'schema_not_ready' };
  }
  throw new Error(`Failed to insert livekit runtime events: ${error.message}`);
}
