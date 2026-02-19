import test from 'node:test';
import assert from 'node:assert/strict';

import { buildDemoSystemPrompt } from '../src/prompt.js';
import { renderDemoPage } from '../src/demo-page.js';

test('buildDemoSystemPrompt enforces human-customer role boundary', () => {
  const prompt = buildDemoSystemPrompt({
    agentConfig: {
      business_name: 'Acme Realty',
      agent_name: 'Asha',
      language_mode: 'hinglish',
      instructions: ''
    },
    scenario: {
      label: 'Flat Outbound',
      agent_mode: 'outbound_caller',
      direction: 'outbound',
      goal: 'Qualify buyer and book callback.',
      opening_line: 'Namaste, main {{agent_name}} bol raha hoon {{business_name}} se.',
      required_fields: ['customer_name', 'budget_range']
    },
    knowledgeBrief: 'Project: Skyline Aaradhya Heights.'
  });

  assert.match(prompt, /Role boundary: you are only the sales agent/i);
  assert.match(prompt, /Never role-play both sides/i);
  assert.match(prompt, /Never output scripted prefixes like "Customer:", "Caller:", or "User:"/i);
  assert.match(prompt, /Follow this exact 5-step demo flow/i);
  assert.match(prompt, /Qualification must capture budget, property preference, preferred location, and timeline/i);
  assert.match(prompt, /If objection appears \(price, possession, trust\)/i);
  assert.match(prompt, /wait for real customer speech/i);
  assert.match(prompt, /one short check-in and then wait/i);
  assert.match(prompt, /Do not continue speaking unless a new user utterance is detected/i);
  assert.match(prompt, /Open the call with this line: "Namaste, main Asha bol raha hoon Acme Realty se\."/i);
});

test('renderDemoPage uses one-shot greeting with manual post-user response gating', () => {
  const html = renderDemoPage();

  assert.match(html, /initialGreetingSent/);
  assert.match(html, /TURN_STATES/);
  assert.match(html, /AWAITING_USER_SPEECH/);
  assert.match(html, /requestAssistantResponse/);
  assert.match(html, /assistant\.roleplay_marker_detected/);
  assert.match(html, /user\.turn_accepted/);
  assert.match(html, /sendResponseCancel\('barge_in_user_transcript'\)/);
  assert.match(html, /copy-debug-btn/);
  assert.match(html, /debugEvents/);
  assert.match(html, /type: 'response\.create'/);
  assert.match(html, /type: 'session\.update'/);
  assert.match(html, /session\.update\.sent/);
  assert.match(html, /session\.update\.acknowledged/);
  assert.match(html, /input_audio_transcription/);
  assert.match(html, /type: 'realtime'/);
  assert.match(html, /if \(event\.type === 'response\.created'\)/);
  assert.match(html, /requestAssistantResponse\('after_user_transcript'\)/);
  assert.doesNotMatch(html, /assistant\.runaway_blocked/);
  assert.match(html, /assistant\.unexpected_response_created/);
  assert.doesNotMatch(html, /assistant\.roleplay_blocked/);
  assert.match(html, /user\.turn_rejected/);
  assert.doesNotMatch(html, /assistantAudioGateReasons/);
  assert.doesNotMatch(html, /PLAYBACK_GATE_RELEASE_MS/);
  assert.doesNotMatch(html, /idle_force_release/);
  assert.doesNotMatch(html, /startMicGate\('assistant_audio_playback'/);
  assert.doesNotMatch(html, /stopMicGate\('assistant_audio_stream'/);
  assert.doesNotMatch(html, /isLikelyEchoedAssistantSpeech/);
  assert.doesNotMatch(html, /Say exactly one short opening greeting for this scenario as the agent\./);
  assert.match(html, /The human always speaks as the customer, the AI only speaks as the agent\./);
  assert.doesNotMatch(html, /Start immediately with a greeting and continue scenario flow\./);
});
