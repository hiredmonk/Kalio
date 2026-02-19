import { createHmac } from 'node:crypto';

function toBase64Url(value) {
  const raw = Buffer.isBuffer(value) ? value : Buffer.from(String(value), 'utf8');
  return raw
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll(/=+$/g, '');
}

export function createLivekitAccessToken({
  apiKey,
  apiSecret,
  identity,
  name = '',
  metadata = '',
  roomName,
  ttlSeconds = 900,
  canPublish = true,
  canSubscribe = true,
  canPublishData = true
}) {
  const now = Math.floor(Date.now() / 1000);
  const safeTtl = Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? Math.floor(ttlSeconds) : 900;

  const header = {
    alg: 'HS256',
    typ: 'JWT'
  };

  const payload = {
    iss: apiKey,
    sub: identity,
    iat: now,
    nbf: now - 5,
    exp: now + safeTtl,
    name,
    metadata,
    video: {
      room: roomName,
      roomJoin: true,
      canPublish,
      canSubscribe,
      canPublishData
    }
  };

  const encodedHeader = toBase64Url(JSON.stringify(header));
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac('sha256', apiSecret).update(signingInput).digest();
  return `${signingInput}.${toBase64Url(signature)}`;
}

export function createLivekitServerApiToken({
  apiKey,
  apiSecret,
  roomName = '',
  ttlSeconds = 120
}) {
  const now = Math.floor(Date.now() / 1000);
  const safeTtl = Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? Math.floor(ttlSeconds) : 120;

  const header = {
    alg: 'HS256',
    typ: 'JWT'
  };

  const payload = {
    iss: apiKey,
    nbf: now - 5,
    exp: now + safeTtl,
    video: {
      roomAdmin: true,
      room: roomName
    }
  };

  const encodedHeader = toBase64Url(JSON.stringify(header));
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac('sha256', apiSecret).update(signingInput).digest();
  return `${signingInput}.${toBase64Url(signature)}`;
}
