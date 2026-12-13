// LawDB AI, the help bot on every public page. See src/lib/ai-match.js (matching, and which question goes where), src/lib/ai-answer.js (answers to general
// legal questions, from LawDB's own guides) and src/lib/ai-fit.js (one sentence on each firm card).
//   POST /api/ai/match  Body: { messages: [{role:'user', content}], context, pick }
//   POST /api/ai/why    Body: { slugs: [...up to 5], caseType, city, province, lang }  ->  { fits: { [slug]: "one sentence" } }
import { json, readJson, HttpError, NO_STORE } from '../lib/http.js';
import { sha256Hex } from '../lib/crypto.js';
import { answer, CASE_IDS, PROVINCES } from '../lib/ai-match.js';
import { writeFits, loadFirmRows } from '../lib/ai-fit.js';
import { bump } from '../lib/counter.js';

const PER_VISITOR_HOUR = 30;      // requests one visitor can make per hour (a chat turn is one match request and, when firms are shown, one why request)
const DEFAULT_DAILY_MODEL_CAP = 3000; // reading calls per day across the site; past it the keyword matcher reads (it costs nothing)
const DEFAULT_DAILY_ANSWER_CAP = 1500; // calls per day that WRITE (a legal answer, the firm sentences); past it a passage is quoted and cards keep their fixed line

async function throttle(request, env, kind) {
  const ip = await sha256Hex('ai:' + (request.headers.get('cf-connecting-ip') || 'local'));
  const hour = String(new Date().getUTCHours());
  if ((await bump(env, kind, ip.slice(0, 20), hour)) > PER_VISITOR_HOUR) throw new HttpError(429, 'Too many questions for now. Please try again in a little while.');
}
// the model's writing is counted when it is about to be used, so a call that is never made is never counted
const withWriting = (env) => {
  const cap = Number(env.AI_ANSWER_DAILY_CAP) || DEFAULT_DAILY_ANSWER_CAP;
  return { ...env, answerOk: async () => (await bump(env, 'ai-answer', '', '')) <= cap };
};

export async function match({ request, env }) {
  const body = await readJson(request, 6000);
  await throttle(request, env, 'ai-visitor');
  const cap = Number(env.AI_DAILY_CAP) || DEFAULT_DAILY_MODEL_CAP;
  const useModel = !!env.AI && (await bump(env, 'ai-model', '', '')) <= cap;
  const out = await answer(useModel ? withWriting(env) : { ...env, AI: undefined }, body);
  return json(out, 200, NO_STORE);
}

export async function why({ request, env }) {
  const body = await readJson(request, 2000);
  await throttle(request, env, 'ai-why');
  const slugs = (Array.isArray(body.slugs) ? body.slugs : []).filter((s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{1,119}$/.test(s)).slice(0, 5);
  const caseType = CASE_IDS.includes(body.caseType) ? body.caseType : null;
  if (!slugs.length || !caseType || !env.AI) return json({ fits: {} }, 200, NO_STORE);
  const rows = await loadFirmRows(env, slugs);
  const province = PROVINCES[body.province] ? body.province : '';
  const city = typeof body.city === 'string' ? body.city.slice(0, 60) : '';
  const fits = await writeFits(withWriting(env), { rows, caseType, city, province, lang: body.lang === 'fr' ? 'fr' : 'en' });
  return json({ fits }, 200, NO_STORE);
}
