import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getCompatibleSarvamSpeakers,
  normalizeSarvamModel,
  validateSarvamSpeakerForModel
} from '../src/sarvam-compat.js';

test('normalizeSarvamModel normalizes bulbul:v3-beta alias', () => {
  assert.equal(normalizeSarvamModel('bulbul:v3-beta'), 'bulbul:v3');
});

test('validateSarvamSpeakerForModel accepts compatible bulbul:v3 speakers', () => {
  const result = validateSarvamSpeakerForModel('bulbul:v3', 'shubh');
  assert.equal(result.compatible, true);
  assert.equal(result.reason, null);
});

test('validateSarvamSpeakerForModel rejects incompatible bulbul:v3 speakers', () => {
  const result = validateSarvamSpeakerForModel('bulbul:v3', 'anushka');
  assert.equal(result.compatible, false);
  assert.match(String(result.reason || ''), /not compatible/i);
});

test('getCompatibleSarvamSpeakers returns known bulbul:v3 voices', () => {
  const speakers = getCompatibleSarvamSpeakers('bulbul:v3');
  assert.ok(Array.isArray(speakers));
  assert.ok(speakers.includes('shubh'));
});

