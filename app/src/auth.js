export function ensureAdminAuth(request, reply, config) {
  if (!config.adminAuthEnabled) {
    return true;
  }

  const authHeader = request.headers.authorization || '';
  if (!authHeader.startsWith('Basic ')) {
    reply
      .code(401)
      .header('WWW-Authenticate', 'Basic realm="Kallio Admin"')
      .send('Unauthorized');
    return false;
  }

  let decoded = '';
  try {
    decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
  } catch {
    reply.code(401).send('Unauthorized');
    return false;
  }

  const [username, password] = decoded.split(':');
  if (username !== config.adminUsername || password !== config.adminPassword) {
    reply.code(401).send('Unauthorized');
    return false;
  }

  return true;
}
