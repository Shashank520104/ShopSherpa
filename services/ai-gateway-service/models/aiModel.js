const crypto = require('node:crypto');
const { getDb } = require('../../../shared/db');
const { AppError } = require('../../../shared/errors');

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen3.5:4b';

const PROMPTS = {
  'query-to-filters': {
    version: 'v6',
    build: ({ categories, attributes, today, query }) =>
      `Task: query-to-filters, version 6\n` +
      `Turn a shopping request into filters.\n` +
      `Use only these categories: ${categories.join(', ')}\n` +
      `Use only these attributes: ${attributes.join(', ')}\n` +
      `Today is ${today}. "Saturday" means the next Saturday (YYYY-MM-DD).\n` +
      `"Under X" means max_landed_cost = X.\n` +
      `If a word has no matching filter, put it in "unclear". Do not guess.\n` +
      `Do not recommend products and do not mention prices or brands that the buyer did not write.\n` +
      `Return only JSON matching: {"category": string|null, "attributes": [{"name": string, "op": "=", "value": number|string}], "max_landed_cost": number|null, "deliver_to": string|null, "deliver_by": string|null, "unclear": string[]}\n\n` +
      `Request: ${query}`
  },
  'suggest-attributes': {
    version: 'v2',
    build: ({ title, description }) =>
      `Extract non-safety product attributes from the title and description.\n` +
      `Never extract voltage or electrical safety warnings.\n` +
      `Return only JSON: {"suggestions": [{"name": string, "value": string, "unit": string, "evidence": string}]}\n` +
      `Title: ${title}\nDescription: ${String(description || '').slice(0, 400)}`
  }
};

function logAiCall({ organizationId, task, model, promptVersion, promptTokens, completionTokens, latencyMs, validationResult }) {
  const db = getDb();
  db.prepare(`
    INSERT INTO ai_call (id, organization_id, task, model, prompt_version, prompt_tokens, completion_tokens, cost_paise, latency_ms, validation_result, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    organizationId || null,
    task,
    model,
    promptVersion,
    promptTokens || 0,
    completionTokens || 0,
    latencyMs,
    validationResult,
    new Date().toISOString()
  );
}

async function callOllamaJson(task, prompt, organizationId, promptVersion) {
  if (process.env.OLLAMA_FORCE_DOWN === '1') {
    throw new AppError(503, 'AI_UNAVAILABLE', 'Language model is currently unavailable');
  }
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt,
        format: 'json',
        stream: false,
        options: { temperature: 0 }
      })
    });
    if (!res.ok) {
      throw new AppError(503, 'AI_UNAVAILABLE', 'Ollama returned an error');
    }
    const data = await res.json();
    const parsed = JSON.parse(data.response || '{}');
    logAiCall({
      organizationId,
      task,
      model: OLLAMA_MODEL,
      promptVersion,
      promptTokens: data.prompt_eval_count || 0,
      completionTokens: data.eval_count || 0,
      latencyMs: Date.now() - started,
      validationResult: 'valid'
    });
    return parsed;
  } catch (err) {
    logAiCall({
      organizationId,
      task,
      model: OLLAMA_MODEL,
      promptVersion,
      latencyMs: Date.now() - started,
      validationResult: err instanceof AppError ? err.code : 'unavailable'
    });
    if (err instanceof AppError) throw err;
    throw new AppError(503, 'AI_UNAVAILABLE', 'Language model is unavailable');
  } finally {
    clearTimeout(timer);
  }
}

async function queryToFilters({ query, today, organizationId }) {
  const db = getDb();
  const categories = db.prepare(`SELECT slug FROM category`).all().map((c) => c.slug);
  const attributes = ['power_w', 'jars', 'color', 'capacity_l'];
  const tpl = PROMPTS['query-to-filters'];
  const prompt = tpl.build({ categories, attributes, today: today || '2026-12-15', query });
  const raw = await callOllamaJson('query-to-filters', prompt, organizationId, tpl.version);

  const sanitized = {
    category: typeof raw.category === 'string' ? raw.category : null,
    attributes: Array.isArray(raw.attributes) ? raw.attributes.filter((a) => a && attributes.includes(a.name)) : [],
    max_landed_cost: typeof raw.max_landed_cost === 'number' && raw.max_landed_cost > 0 ? raw.max_landed_cost : null,
    deliver_to: typeof raw.deliver_to === 'string' && /^[1-9][0-9]{5}$/.test(raw.deliver_to) ? raw.deliver_to : null,
    deliver_by: typeof raw.deliver_by === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.deliver_by) ? raw.deliver_by : null,
    unclear: Array.isArray(raw.unclear) ? raw.unclear.map(String) : []
  };
  return { filters: sanitized, prompt_version: tpl.version, model: OLLAMA_MODEL };
}

async function suggestAttributes({ title, description, organizationId }) {
  const tpl = PROMPTS['suggest-attributes'];
  const prompt = tpl.build({ title, description });
  const raw = await callOllamaJson('suggest-attributes', prompt, organizationId, tpl.version);
  const blocked = new Set(['voltage', 'wattage_safety', 'certification']);
  const suggestions = Array.isArray(raw.suggestions)
    ? raw.suggestions.filter((s) => s && s.name && !blocked.has(String(s.name).toLowerCase()))
    : [];
  return { suggestions, prompt_version: tpl.version, model: OLLAMA_MODEL };
}

module.exports = { queryToFilters, suggestAttributes };
