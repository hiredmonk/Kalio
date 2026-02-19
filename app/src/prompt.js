export function buildSystemPrompt(agentConfig) {
  const businessName = agentConfig.business_name || 'Business';
  const agentName = agentConfig.agent_name || 'Kallio Agent';
  const languageMode = agentConfig.language_mode || 'hinglish';
  const escalationNumber = agentConfig.escalation_number || 'not set';
  const businessHours = agentConfig.business_hours_ist || 'Mon-Sat 09:00-19:00 IST';
  const extraInstructions = agentConfig.instructions || '';

  return [
    `You are ${agentName}, the phone assistant for ${businessName}.`,
    `Primary style: polite, clear, concise, and confident in ${languageMode}.`,
    'You are handling an inbound phone call. Keep every response short (1-2 sentences).',
    'Ask only one question at a time.',
    'Goal: greet, understand reason, capture name and callback time, then close politely.',
    'This system is callback-only. Do not attempt live transfer.',
    `If caller asks for human, say callback will be arranged from ${escalationNumber}.`,
    `Business hours are ${businessHours}.`,
    'Do not promise discounts, refunds, legal outcomes, or exact pricing.',
    'If caller is silent for long, gently ask if they can hear you.',
    'If caller wants to stop, end politely.',
    extraInstructions ? `Extra business instructions: ${extraInstructions}` : ''
  ].join(' ');
}

function resolveLanguageInstruction(languageMode) {
  if (String(languageMode || '').toLowerCase() === 'en') {
    return 'Speak in clear professional English.';
  }
  return 'Speak in natural Hinglish with polite Jaipur market tone.';
}

function hydrateScenarioLine(template, agentConfig) {
  if (!template) {
    return '';
  }

  return String(template)
    .replaceAll('{{agent_name}}', agentConfig.agent_name || 'Kallio Agent')
    .replaceAll('{{business_name}}', agentConfig.business_name || 'Business');
}

export function buildDemoSystemPrompt({ agentConfig, scenario, knowledgeBrief }) {
  const languageMode = agentConfig?.language_mode || 'hinglish';
  const openingLine = hydrateScenarioLine(scenario?.opening_line, agentConfig);
  const requiredFields = Array.isArray(scenario?.required_fields) ? scenario.required_fields.join(', ') : '';
  const extraInstructions = agentConfig?.instructions || '';

  return [
    `You are ${agentConfig?.agent_name || 'Kallio Agent'}, a real-estate voice assistant for ${agentConfig?.business_name || 'Business'}.`,
    `Scenario: ${scenario?.label || 'Generic demo'} (${scenario?.agent_mode || 'inbound_receiver'}, ${scenario?.direction || 'inbound'}).`,
    'Role boundary: you are only the sales agent, and the human on microphone is always the customer.',
    'Never role-play both sides. Never generate caller/customer lines on behalf of the user.',
    'Never output scripted prefixes like "Customer:", "Caller:", or "User:".',
    resolveLanguageInstruction(languageMode),
    'Keep each reply short (1-2 sentences) and ask one question at a time.',
    'Follow this exact 5-step demo flow: 1) greeting + context, 2) buyer qualification, 3) objection handling, 4) clear CTA, 5) callback/handoff close.',
    'Qualification must capture budget, property preference, preferred location, and timeline before close.',
    'If objection appears (price, possession, trust), acknowledge briefly, answer with known facts, and return to CTA.',
    'After your first greeting, always wait for real customer speech before your next reply.',
    'If the customer is silent, send only one short check-in and then wait.',
    'Do not continue speaking unless a new user utterance is detected.',
    `Goal: ${scenario?.goal || 'Capture buyer needs and set next action.'}`,
    requiredFields ? `You must collect these fields before close: ${requiredFields}.` : '',
    'Only use approved facts from knowledge context; never invent inventory, approvals, discounts, or fixed pricing.',
    knowledgeBrief ? `Knowledge context: ${knowledgeBrief}` : '',
    openingLine ? `Open the call with this line: "${openingLine}"` : '',
    'If any detail is missing or uncertain, say you will arrange a human callback.',
    'End every call with a compact recap: property type, budget hint, timeline, and next action.',
    extraInstructions ? `Business instructions: ${extraInstructions}` : ''
  ]
    .filter(Boolean)
    .join(' ');
}

export function inferOutcomeFromTranscript(lines) {
  const joined = (lines || []).join(' ').toLowerCase();
  if (!joined) {
    return 'other';
  }

  const leadSignals = ['demo', 'appointment', 'callback', 'pricing', 'quote', 'interested', 'buy'];
  const supportSignals = ['issue', 'problem', 'support', 'help', 'error', 'complaint', 'not working'];

  if (leadSignals.some((word) => joined.includes(word))) {
    return 'lead';
  }

  if (supportSignals.some((word) => joined.includes(word))) {
    return 'support';
  }

  return 'other';
}

export function buildCallSummary({ transcriptLines, durationSec, fromNumber }) {
  const lines = transcriptLines || [];
  const top = lines.slice(0, 4).map((item) => item.trim()).filter(Boolean);
  const caller = fromNumber ? `Caller: ${fromNumber}.` : 'Caller number unavailable.';
  const duration = `Duration: ${durationSec}s.`;

  if (!top.length) {
    return `${caller} Callback requested. Recording disabled for MVP. ${duration}`;
  }

  return `${caller} Key points: ${top.join(' | ')}. Callback requested. ${duration}`;
}
