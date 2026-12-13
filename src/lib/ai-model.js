// The one place LawDB AI's model is named and called. Every call must return JSON and is cut off after `ms`; any failure gives null, and the caller
// falls back to something that needs no model (a keyword matcher, a quoted passage, a fixed sentence), so the chat always answers.
export const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

// The model's reply, whatever shape it comes back in, as an object (or null).
export function parseJson(raw) {
  let o = raw && raw.response !== undefined ? raw.response : raw;
  if (typeof o === 'string') {
    const m = o.match(/\{[\s\S]*\}/);
    try { o = m ? JSON.parse(m[0]) : null; } catch { o = null; }
  }
  return o && typeof o === 'object' ? o : null;
}

export async function runJson(env, { system, user, schema, maxTokens = 300, temperature = 0, ms = 9000 }) {
  if (!env.AI) return null;
  let timer;
  try {
    const run = env.AI.run(MODEL, {
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      response_format: { type: 'json_schema', json_schema: schema },
      max_tokens: maxTokens,
      temperature,
    });
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('AI timed out')), ms); });
    return parseJson(await Promise.race([run, timeout]));
  } catch (err) {
    console.error('LawDB AI: model call failed', err && err.message);
    return null;
  } finally { clearTimeout(timer); }
}
