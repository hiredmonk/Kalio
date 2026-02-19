import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const APP_ROOT = fileURLToPath(new URL('..', import.meta.url));

function readConfigWithEnv(envOverrides = {}) {
  const script = `
    import { config } from './src/config.js';
    console.log(JSON.stringify({
      openaiRealtimeModel: config.openaiRealtimeModel,
      openaiLlmModel: config.openaiLlmModel
    }));
  `;

  const env = { ...process.env, ENV_FILE: '/tmp/kallio-missing.env' };
  delete env.OPENAI_REALTIME_MODEL;
  delete env.OPENAI_LLM_MODEL;
  Object.assign(env, envOverrides);

  const stdout = execFileSync('node', ['--input-type=module', '-e', script], {
    cwd: APP_ROOT,
    env,
    encoding: 'utf8'
  });

  return JSON.parse(stdout.trim());
}

test('config defaults realtime and worker llm models independently', () => {
  const cfg = readConfigWithEnv();
  assert.equal(cfg.openaiRealtimeModel, 'gpt-realtime-mini');
  assert.equal(cfg.openaiLlmModel, 'gpt-4o-mini');
});

test('config honors explicit overrides for both realtime and worker llm models', () => {
  const cfg = readConfigWithEnv({
    OPENAI_REALTIME_MODEL: 'gpt-realtime-mini',
    OPENAI_LLM_MODEL: 'gpt-4.1-mini'
  });
  assert.equal(cfg.openaiRealtimeModel, 'gpt-realtime-mini');
  assert.equal(cfg.openaiLlmModel, 'gpt-4.1-mini');
});

test('config keeps worker llm default when only realtime model is overridden', () => {
  const cfg = readConfigWithEnv({
    OPENAI_REALTIME_MODEL: 'gpt-realtime-preview'
  });
  assert.equal(cfg.openaiRealtimeModel, 'gpt-realtime-preview');
  assert.equal(cfg.openaiLlmModel, 'gpt-4o-mini');
});
