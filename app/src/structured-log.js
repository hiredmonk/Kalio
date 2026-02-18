import { getPropertyOptions, getScenarioById } from './demo-knowledge.js';

function normalizeTurns(turns) {
  if (!Array.isArray(turns)) {
    return [];
  }

  return turns
    .map((turn) => {
      const role = String(turn?.role || '').toLowerCase();
      if (role !== 'assistant' && role !== 'user') {
        return null;
      }
      return {
        role,
        text: String(turn?.text || '').trim(),
        ts: turn?.ts || new Date().toISOString()
      };
    })
    .filter((turn) => Boolean(turn && turn.text));
}

function normalizeText(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function extractName(text) {
  const patterns = [
    /(?:my name is|i am|this is|main)\s+([a-z][a-z\s]{1,40})/i,
    /naam\s+(?:hai|is)\s+([a-z][a-z\s]{1,40})/i
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      const cleaned = match[1]
        .replace(/\b(from|for|and|mein|me|ka|ki|ke)\b.*/i, '')
        .trim();
      if (cleaned.length >= 2) {
        return cleaned
          .split(' ')
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
          .join(' ');
      }
    }
  }
  return null;
}

function extractPhone(text) {
  const digits = text.replace(/\D/g, '');
  if (digits.length < 10) {
    return null;
  }
  return digits.slice(-10);
}

function extractBudgetLakh(text) {
  const normalized = normalizeText(text);
  const rangeMatch = normalized.match(/(\d{1,3})\s*(?:-|to)\s*(\d{1,3})\s*(?:lakh|lac|lakhs|lacs)/);
  if (rangeMatch) {
    const min = Number.parseInt(rangeMatch[1], 10);
    const max = Number.parseInt(rangeMatch[2], 10);
    if (Number.isFinite(min) && Number.isFinite(max)) {
      return { min, max, label: `${min}-${max} lakh` };
    }
  }

  const singleLakhMatch = normalized.match(/(\d{1,3})\s*(?:lakh|lac|lakhs|lacs)/);
  if (singleLakhMatch) {
    const center = Number.parseInt(singleLakhMatch[1], 10);
    if (Number.isFinite(center)) {
      const min = Math.max(1, center - 10);
      const max = center + 10;
      return { min, max, label: `${min}-${max} lakh` };
    }
  }

  const croreMatch = normalized.match(/(\d(?:\.\d+)?)\s*(?:crore|cr)/);
  if (croreMatch) {
    const crore = Number.parseFloat(croreMatch[1]);
    if (Number.isFinite(crore)) {
      const lakh = Math.round(crore * 100);
      const min = Math.max(1, lakh - 20);
      const max = lakh + 20;
      return { min, max, label: `${min}-${max} lakh` };
    }
  }

  return null;
}

function extractTimeline(text) {
  const normalized = normalizeText(text);
  const rules = [
    { pattern: /(immediately|urgent|asap|jaldi)/, value: 'immediate' },
    { pattern: /(1 month|one month|30 days|ek mahina)/, value: 'within_1_month' },
    { pattern: /(2 month|3 month|quarter|2-3 month|do mahina|teen mahina)/, value: 'within_3_months' },
    { pattern: /(6 month|half year|chhe mahina)/, value: 'within_6_months' },
    { pattern: /(investment|future|next year|baad mein)/, value: 'long_term' }
  ];

  for (const rule of rules) {
    if (rule.pattern.test(normalized)) {
      return rule.value;
    }
  }
  return 'unspecified';
}

function extractPreferredLocation(text) {
  const normalized = normalizeText(text);
  const candidates = [
    { key: 'jagatpura', label: 'Jagatpura' },
    { key: 'ajmer road', label: 'Ajmer Road Extension' },
    { key: 'vaishali', label: 'Vaishali Nagar' },
    { key: 'mansarovar', label: 'Mansarovar' }
  ];

  const hit = candidates.find((item) => normalized.includes(item.key));
  return hit ? hit.label : null;
}

function extractIntent(text, scenario) {
  const normalized = normalizeText(text);

  if (/(visit|site visit|dekhna|inspection)/.test(normalized)) {
    return 'site_visit_interest';
  }
  if (/(price|budget|cost|rate|pricing)/.test(normalized)) {
    return 'pricing_inquiry';
  }
  if (/(loan|emi|finance)/.test(normalized)) {
    return 'financing_inquiry';
  }
  if (scenario?.property_type === 'plot') {
    return 'plot_purchase_inquiry';
  }
  return 'flat_purchase_inquiry';
}

function extractNextAction(text) {
  const normalized = normalizeText(text);

  if (/(site visit|visit schedule|book visit|visit karna)/.test(normalized)) {
    return 'schedule_site_visit';
  }
  if (/(brochure|details whatsapp|send details|mail details)/.test(normalized)) {
    return 'send_project_details';
  }
  if (/(call back|callback|baad mein call)/.test(normalized)) {
    return 'arrange_callback';
  }
  return 'sales_follow_up';
}

function deriveOutcome(intent, nextAction) {
  if (intent === 'site_visit_interest' || nextAction === 'schedule_site_visit') {
    return 'lead';
  }
  if (intent === 'pricing_inquiry' || nextAction === 'sales_follow_up') {
    return 'lead';
  }
  return 'other';
}

function summarizeTurns(turns) {
  if (!turns.length) {
    return 'No transcript captured.';
  }

  const top = turns.slice(0, 5).map((turn) => `${turn.role}: ${turn.text}`);
  return top.join(' | ');
}

export function flattenTranscriptTurns(turns) {
  return normalizeTurns(turns)
    .map((turn) => `[${turn.role}] ${turn.text}`)
    .join('\n');
}

export function buildStructuredLeadLog({ transcriptTurns, scenarioId, agentMode, callId }) {
  const turns = normalizeTurns(transcriptTurns);
  const userTurns = turns.filter((turn) => turn.role === 'user');
  const joined = userTurns.map((turn) => turn.text).join(' ');
  const scenario = getScenarioById(scenarioId);

  const name = extractName(joined);
  const phone = extractPhone(joined);
  const budget = extractBudgetLakh(joined);
  const timeline = extractTimeline(joined);
  const preferredLocation = extractPreferredLocation(joined);
  const intent = extractIntent(joined, scenario);
  const nextAction = extractNextAction(joined);
  const propertyType = scenario?.property_type || 'flat';
  const budgetMidpoint =
    budget && Number.isFinite(budget.min) && Number.isFinite(budget.max)
      ? Math.round((budget.min + budget.max) / 2)
      : null;
  const propertyMatch = getPropertyOptions(propertyType, budgetMidpoint);

  const extraction = {
    call_id: callId,
    scenario_id: scenarioId,
    agent_mode: agentMode || scenario?.agent_mode || 'inbound_receiver',
    intent,
    customer_name: name,
    customer_phone: phone,
    property_type: propertyType,
    budget_range: budget ? budget.label : null,
    preferred_location: preferredLocation,
    timeline,
    next_action: nextAction,
    property_match: propertyMatch
      ? {
          project_name: propertyMatch.project_name,
          location: propertyMatch.location,
          price_band_lakh: propertyMatch.price_band_lakh,
          fit: propertyMatch.fit
        }
      : null,
    transcript_preview: summarizeTurns(turns),
    captured_fields: {
      has_name: Boolean(name),
      has_budget: Boolean(budget),
      has_timeline: timeline !== 'unspecified',
      has_location: Boolean(preferredLocation)
    }
  };

  return {
    extraction,
    outcome: deriveOutcome(intent, nextAction)
  };
}

export function buildStructuredSummary(extraction) {
  if (!extraction) {
    return 'Demo call completed. No structured extraction available.';
  }

  const bits = [
    extraction.customer_name ? `Lead: ${extraction.customer_name}` : 'Lead name not captured',
    extraction.property_type ? `Property: ${extraction.property_type}` : null,
    extraction.budget_range ? `Budget: ${extraction.budget_range}` : 'Budget pending',
    extraction.timeline ? `Timeline: ${extraction.timeline}` : null,
    extraction.next_action ? `Next: ${extraction.next_action}` : null
  ].filter(Boolean);

  return bits.join(' | ');
}
