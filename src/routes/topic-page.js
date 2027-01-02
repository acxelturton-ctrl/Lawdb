// GET /<topic>-lawyers (src/lib/topics.js): a case topic page, kept in the edge cache for the site's usual time. Without the database the page still works: its words come from the repository.
import { renderTopicPage } from '../render/topic-page.js';
import { topicAt, topicData } from '../lib/topics.js';

const HTML = { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' };
const ttlOf = (env) => { const n = Number(env.PUBLIC_CACHE_TTL ?? 60); return Math.min(1800, Number.isFinite(n) && n >= 0 ? n : 60); };

export async function topicPage({ request, env, ctx }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const topic = topicAt(path);
  if (url.pathname !== path) return Response.redirect(url.origin + path + url.search, 301);
  const ttl = ttlOf(env);
  const key = new Request(`${url.origin}${path}?g=1`, { method: 'GET' });
  if (ttl > 0) { const hit = await caches.default.match(key); if (hit) return hit; }
  let data = null;
  try { data = await topicData(env, topic); } catch (err) { console.error('topic page data failed', path, err); }
  const origin = (env.SITE_ORIGIN || url.origin).replace(/\/+$/, '');
  const res = new Response(renderTopicPage({ topic, firms: data ? data.firms : [], reads: data ? data.reads : [], origin }), { headers: { ...HTML, 'cache-control': data && ttl > 0 ? `public, max-age=${ttl}` : 'no-cache' } });
  if (data && ttl > 0) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
