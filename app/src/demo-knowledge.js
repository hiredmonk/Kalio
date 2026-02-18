import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const graphPath = path.join(__dirname, 'knowledge', 'jaipur-builder-kg.json');

const graph = JSON.parse(fs.readFileSync(graphPath, 'utf8'));

const scenarioEntries = Object.entries(graph.scenarios || {});
const scenarioMap = new Map(scenarioEntries);
const nodeById = new Map((graph.nodes || []).map((node) => [node.id, node]));

function findProjectNode(propertyType) {
  return (graph.nodes || []).find(
    (node) => node.type === 'Project' && String(node.property_type || '').toLowerCase() === propertyType
  );
}

export function listDemoScenarios() {
  return scenarioEntries.map(([id, scenario]) => ({
    id,
    label: scenario.label,
    property_type: scenario.property_type,
    agent_mode: scenario.agent_mode,
    direction: scenario.direction,
    goal: scenario.goal
  }));
}

export function getScenarioById(id) {
  if (!id) {
    return null;
  }
  return scenarioMap.get(id) || null;
}

export function getPolicyAnswer(policyKey) {
  const key = String(policyKey || '').toLowerCase();
  if (!key) {
    return null;
  }

  const policyNode = (graph.nodes || []).find(
    (node) => node.type === 'Policy' && String(node.key || '').toLowerCase() === key
  );

  return policyNode ? policyNode.value : null;
}

export function getProjectFacts(propertyType) {
  const key = String(propertyType || '').toLowerCase();
  if (!key) {
    return null;
  }

  const project = findProjectNode(key);
  if (!project) {
    return null;
  }

  const amenities = (graph.edges || [])
    .filter((edge) => edge.from === project.id && edge.type === 'HAS_AMENITY')
    .map((edge) => nodeById.get(edge.to))
    .filter(Boolean)
    .map((node) => node.name);

  const policies = (graph.edges || [])
    .filter((edge) => edge.from === project.id && edge.type === 'HAS_POLICY')
    .map((edge) => nodeById.get(edge.to))
    .filter(Boolean)
    .map((node) => ({
      key: node.key,
      value: node.value
    }));

  return {
    project_id: project.id,
    project_name: project.name,
    property_type: project.property_type,
    location: project.location,
    price_band_lakh: project.price_band_lakh,
    inventory_note: project.inventory_note,
    usp: project.usp,
    amenities,
    policies
  };
}

function parsePriceBand(priceBand) {
  const text = String(priceBand || '');
  const match = text.match(/(\d+)\s*-\s*(\d+)/);
  if (!match) {
    return { minLakh: null, maxLakh: null };
  }

  return {
    minLakh: Number.parseInt(match[1], 10),
    maxLakh: Number.parseInt(match[2], 10)
  };
}

export function getPropertyOptions(propertyType, budgetLakh = null) {
  const facts = getProjectFacts(propertyType);
  if (!facts) {
    return null;
  }

  const band = parsePriceBand(facts.price_band_lakh);
  let fit = 'broad_fit';

  if (Number.isFinite(budgetLakh) && Number.isFinite(band.minLakh) && Number.isFinite(band.maxLakh)) {
    if (budgetLakh < band.minLakh) {
      fit = 'below_band';
    } else if (budgetLakh > band.maxLakh) {
      fit = 'above_band';
    } else {
      fit = 'within_band';
    }
  }

  return {
    ...facts,
    fit
  };
}

export function buildKnowledgeBrief(scenarioId) {
  const scenario = getScenarioById(scenarioId);
  if (!scenario) {
    return '';
  }

  const facts = getProjectFacts(scenario.property_type);
  if (!facts) {
    return '';
  }

  const policyLines = facts.policies.map((item) => `${item.key}: ${item.value}`);
  return [
    `Scenario: ${scenario.label} (${scenario.agent_mode}).`,
    `Property type: ${facts.property_type}.`,
    `Project: ${facts.project_name} in ${facts.location}.`,
    `Price band (lakh INR): ${facts.price_band_lakh}.`,
    `Inventory: ${facts.inventory_note}.`,
    `Amenities: ${facts.amenities.join(', ')}.`,
    `USP: ${facts.usp}.`,
    `Policies: ${policyLines.join(' | ')}.`
  ].join(' ');
}

export function getKnowledgeGraphSnapshot() {
  return {
    meta: graph.meta || {},
    scenarios: listDemoScenarios(),
    node_count: (graph.nodes || []).length,
    edge_count: (graph.edges || []).length
  };
}
