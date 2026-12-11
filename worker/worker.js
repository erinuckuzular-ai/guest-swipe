// Guest Swipe — tiny vote store. Voters save their picks under their typed name;
// the master code (a Worker secret) unlocks the combined results.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-master',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'content-type': 'application/json' } });
const keyFor = n => 'v:' + n.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 40);

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url);

    if (url.pathname === '/api/mine' && req.method === 'GET') {
      const name = url.searchParams.get('voter') || '';
      if (!name.trim()) return json({ error: 'name needed' }, 400);
      const rec = await env.VOTES.get(keyFor(name), 'json');
      return json(rec || { picks: {} });
    }

    if (url.pathname === '/api/save' && req.method === 'POST') {
      let b; try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
      const name = String(b.voter || '').trim().slice(0, 40);
      if (!name || typeof b.picks !== 'object' || b.picks === null) return json({ error: 'bad request' }, 400);
      const picks = {};
      for (const [k, v] of Object.entries(b.picks).slice(0, 400)) if (/^[a-z0-9-]{1,60}$/.test(k) && (v === 0 || v === 1)) picks[k] = v;
      await env.VOTES.put(keyFor(name), JSON.stringify({ name, picks, updated: Date.now() }));
      return json({ ok: true });
    }

    if (url.pathname === '/api/results' && req.method === 'GET') {
      if (!env.MASTER_CODE || req.headers.get('x-master') !== env.MASTER_CODE) return json({ error: 'wrong code' }, 401);
      const voters = [];
      let cursor;
      do {
        const page = await env.VOTES.list({ prefix: 'v:', cursor });
        for (const k of page.keys) { const r = await env.VOTES.get(k.name, 'json'); if (r) voters.push(r); }
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return json({ voters });
    }

    if (url.pathname === '/api/reset-voter' && req.method === 'POST') {
      if (!env.MASTER_CODE || req.headers.get('x-master') !== env.MASTER_CODE) return json({ error: 'wrong code' }, 401);
      const b = await req.json().catch(() => ({}));
      if (b.voter) await env.VOTES.delete(keyFor(String(b.voter)));
      return json({ ok: true });
    }

    return json({ error: 'not found' }, 404);
  },
};
