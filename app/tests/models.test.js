import test from 'node:test';
import assert from 'node:assert/strict';

import { createLivekitAccessToken, createLivekitServerApiToken } from '../src/livekit-token.js';
import { getVoiceModelById, listVoiceModels, VOICE_MODEL_IDS } from '../src/models.js';

function decodeJwtPart(part) {
  const normalized = String(part || '').replaceAll('-', '+').replaceAll('_', '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const text = Buffer.from(normalized + pad, 'base64').toString('utf8');
  return JSON.parse(text);
}

test('listVoiceModels returns expected model catalog', () => {
  const models = listVoiceModels();
  assert.equal(models.length, 2);
  assert.equal(models[0].id, VOICE_MODEL_IDS.OPENAI_REALTIME_MINI);
  assert.equal(models[1].id, VOICE_MODEL_IDS.LIVEKIT_SARVAM_BULBUL_V3);
  assert.equal(getVoiceModelById(VOICE_MODEL_IDS.OPENAI_REALTIME_MINI)?.provider, 'openai');
});

test('createLivekitAccessToken embeds room and permissions', () => {
  const token = createLivekitAccessToken({
    apiKey: 'lk_test_api_key',
    apiSecret: 'lk_test_secret',
    identity: 'web-user-1',
    roomName: 'kallio-demo-room',
    ttlSeconds: 300
  });

  const [headerPart, payloadPart, signaturePart] = token.split('.');
  assert.ok(headerPart);
  assert.ok(payloadPart);
  assert.ok(signaturePart);

  const header = decodeJwtPart(headerPart);
  const payload = decodeJwtPart(payloadPart);

  assert.equal(header.alg, 'HS256');
  assert.equal(payload.iss, 'lk_test_api_key');
  assert.equal(payload.sub, 'web-user-1');
  assert.equal(payload.video.room, 'kallio-demo-room');
  assert.equal(payload.video.roomJoin, true);
  assert.equal(payload.video.canPublishData, true);
});

test('createLivekitServerApiToken enables room admin grant', () => {
  const token = createLivekitServerApiToken({
    apiKey: 'lk_test_api_key',
    apiSecret: 'lk_test_secret',
    roomName: 'kallio-demo-room',
    ttlSeconds: 90
  });

  const [headerPart, payloadPart, signaturePart] = token.split('.');
  assert.ok(headerPart);
  assert.ok(payloadPart);
  assert.ok(signaturePart);

  const header = decodeJwtPart(headerPart);
  const payload = decodeJwtPart(payloadPart);

  assert.equal(header.alg, 'HS256');
  assert.equal(payload.iss, 'lk_test_api_key');
  assert.equal(payload.video.roomAdmin, true);
  assert.equal(payload.video.room, 'kallio-demo-room');
  assert.ok(payload.exp > payload.nbf);
});
