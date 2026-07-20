/**
 * Integration tests for the LLM provider layer — agents run on Claude OR Gemini.
 * Verifies the resolution chain (explicit → LLM_PROVIDER → model id → credentials)
 * and that createAgent produces a runnable agent for the resolved provider.
 *
 * Runs against the built artifact (../dist).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAgent, defaultModelFor, resolveProvider } from '../dist/index.js';

const ENV_KEYS = [
  'LLM_PROVIDER',
  'ANTHROPIC_API_KEY',
  'CLAUDE_MODEL',
  'ANTHROPIC_MODEL',
  'GEMINI_MODEL',
  'OLLAMA_BASE_URL',
  'OLLAMA_MODEL',
];
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = {};
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('resolveProvider — Claude or Gemini', () => {
  it('honors an explicit provider over everything', () => {
    process.env.LLM_PROVIDER = 'gemini';
    expect(resolveProvider({ provider: 'claude' })).toBe('claude');
  });

  it('honors LLM_PROVIDER (incl. aliases)', () => {
    process.env.LLM_PROVIDER = 'anthropic';
    expect(resolveProvider()).toBe('claude');
    process.env.LLM_PROVIDER = 'vertex';
    expect(resolveProvider()).toBe('gemini');
  });

  it('infers from the model id prefix', () => {
    expect(resolveProvider({ model: 'claude-opus-4-8' })).toBe('claude');
    expect(resolveProvider({ model: 'gemini-2.0-flash-001' })).toBe('gemini');
    expect(resolveProvider({ model: 'qwen2.5:7b' })).toBe('ollama');
    expect(resolveProvider({ model: 'llama3.1:8b' })).toBe('ollama');
  });

  it('honors LLM_PROVIDER=ollama (incl. aliases)', () => {
    process.env.LLM_PROVIDER = 'ollama';
    expect(resolveProvider()).toBe('ollama');
    process.env.LLM_PROVIDER = 'open-source';
    expect(resolveProvider()).toBe('ollama');
  });

  it('defaults to Claude → Ollama (when OLLAMA_* set) → Gemini', () => {
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    expect(resolveProvider()).toBe('claude');
    delete process.env.ANTHROPIC_API_KEY;
    process.env.OLLAMA_MODEL = 'qwen2.5:7b';
    expect(resolveProvider()).toBe('ollama');
    delete process.env.OLLAMA_MODEL;
    expect(resolveProvider()).toBe('gemini');
  });
});

describe('defaultModelFor', () => {
  it('returns the provider default model, honoring env overrides', () => {
    expect(defaultModelFor('claude')).toBe('claude-opus-4-8');
    expect(defaultModelFor('gemini')).toBe('gemini-2.0-flash-001');
    expect(defaultModelFor('ollama')).toBe('qwen2.5:7b');
    process.env.CLAUDE_MODEL = 'claude-sonnet-4-6';
    expect(defaultModelFor('claude')).toBe('claude-sonnet-4-6');
    process.env.OLLAMA_MODEL = 'llama3.1:8b';
    expect(defaultModelFor('ollama')).toBe('llama3.1:8b');
  });
});

describe('createAgent wiring', () => {
  it('fills provider + default model and keeps tools', () => {
    process.env.ANTHROPIC_API_KEY = 'sk-test';
    const agent = createAgent({ name: 'a', system: 's', tools: [] });
    expect(agent.provider).toBe('claude');
    expect(agent.model).toBe('claude-opus-4-8');
    expect(agent.config.maxOutputTokens).toBeGreaterThan(0);
  });

  it('lets an explicit model override the provider inference', () => {
    const agent = createAgent({ name: 'a', system: 's', tools: [], model: 'gemini-2.0-flash-001' });
    expect(agent.provider).toBe('gemini');
    expect(agent.model).toBe('gemini-2.0-flash-001');
  });
});
