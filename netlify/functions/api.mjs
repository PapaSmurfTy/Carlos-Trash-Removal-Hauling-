// Backend for carlostrashremoval: leads CRM, specials, and work/results.
// One Netlify Function handles every /api/* route. Data lives in Netlify Blobs.
// Login comes from environment variables (never from this file):
//   ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET
import { getStore } from '@netlify/blobs';
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';

export const config = { path: '/api/*' };

const COOKIE = 'ctr_admin';
const SESSION_DAYS = 14;
const STATUSES = ['New', 'Contacted', 'Quoted', 'Booked', 'Completed', 'Lost'];
const MAX_IMAGE = 6 * 1024 * 1024;

// The original before/after jobs, shown until Carlos changes the list.
const DEFAULT_WORK = [
  { id: 'seed-1', title: 'Side yard cleanup', caption: 'Weeds and debris cleared and hauled away', before: '/img/work/before-1.webp', after: '/img/work/after-1.webp', createdAt: '2023-01-03T00:00:00.000Z' },
  { id: 'seed-2', title: 'Property cleanup', caption: 'Cleared, loaded, and gone in one visit', before: '/img/work/before-2.webp', after: '/img/work/after-2.webp', createdAt: '2023-01-02T00:00:00.000Z' },
  { id: 'seed-3', title: 'Overgrown lot', caption: 'Tall weeds cut down and cleared', before: '/img/work/before-3.webp', after: '/img/work/after-3.webp', createdAt: '2023-01-01T00:00:00.000Z' },
];

const store = (name) => getStore({ name, consistency: 'strong' });
const leads = () => store('leads');
const content = () => store('content');
const media = () => store('media');
const limits = () => store('ratelimits');

/* ---------- helpers ---------- */

const env = (k) => (typeof Netlify !== 'undefined' ? Netlify.env.get(k) : process.env[k]) || '';
const secret = () => {
  const s = env('SESSION_SECRET');
  if (!s) throw new Error('SESSION_SECRET is not set');
  return s;
};
const hmac = (data) => createHmac('sha256', secret()).update(data).digest();
const safeEqual = (a, b) => timingSafeEqual(hmac('cmp:' + a), hmac('cmp:' + b));
const newId = () => `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
const ipKey = (context) => hmac('ip:' + new Date().toISOString().slice(0, 10) + ':' + (context.ip || 'unknown')).toString('base64url').slice(0, 20);

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const err = (message, status = 400) => json({ error: message }, status);

function sameOrigin(req) {
  const origin = req.headers.get('origin');
  return !origin || origin === new URL(req.url).origin;
}

/* ---------- sessions ---------- */

function sessionCookie(req) {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  const body = Buffer.from(JSON.stringify({ u: 'admin', exp })).toString('base64url');
  const sig = hmac('session:' + body).toString('base64url');
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${body}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}

function isLoggedIn(req) {
  const raw = (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!raw) return false;
  const [body, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!body || !sig) return false;
  const expected = hmac('session:' + body).toString('base64url');
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(body, 'base64url').toString());
    return typeof exp === 'number' && exp > Date.now();
  } catch {
    return false;
  }
}

/* ---------- rate limits ---------- */

async function allow(key, max, windowMs) {
  const s = limits();
  const now = Date.now();
  let b = (await s.get(key, { type: 'json' })) || { count: 0, resetAt: now + windowMs };
  if (b.resetAt < now) b = { count: 0, resetAt: now + windowMs };
  b.count += 1;
  await s.setJSON(key, b);
  return b.count <= max;
}

async function loginLocked(key) {
  const b = await limits().get('login:' + key, { type: 'json' });
  return !!b?.lockedUntil && b.lockedUntil > Date.now();
}
async function loginFailed(key) {
  const s = limits();
  const now = Date.now();
  let b = (await s.get('login:' + key, { type: 'json' })) || { count: 0, resetAt: now + 15 * 6e4 };
  if (b.resetAt < now) b = { count: 0, resetAt: now + 15 * 6e4 };
  b.count += 1;
  if (b.count >= 5) b.lockedUntil = now + 15 * 6e4;
  await s.setJSON('login:' + key, b);
}

/* ---------- data ---------- */

async function listLeads() {
  const s = leads();
  const { blobs } = await s.list();
  const all = await Promise.all(blobs.map((b) => s.get(b.key, { type: 'json' })));
  return all.filter(Boolean).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function getSpecials() {
  return (await content().get('specials', { type: 'json' })) || [];
}
async function getWork() {
  return (await content().get('work', { type: 'json' })) || DEFAULT_WORK;
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
const activeSpecials = (list) => list.filter((s) => s.active && (!s.expires || s.expires >= today()));

async function saveImage(file, id, label) {
  if (!file || typeof file === 'string' || !file.size) return null;
  if (!/^image\/(webp|jpeg|png|avif)$/.test(file.type)) throw new Error('Photos must be JPG, PNG or WebP.');
  if (file.size > MAX_IMAGE) throw new Error('Each photo must be under 6 MB.');
  const key = `${id}-${label}`;
  await media().set(key, await file.arrayBuffer(), { metadata: { type: file.type } });
  return `/api/media/${key}`;
}

async function deleteImage(url) {
  if (url && url.startsWith('/api/media/')) await media().delete(url.slice('/api/media/'.length));
}

/* ---------- routes ---------- */

async function createLead(req, context) {
  const isForm = !(req.headers.get('content-type') || '').includes('application/json');
  const data = isForm ? Object.fromEntries(await req.formData()) : await req.json();
  const back = (ok) =>
    isForm ? new Response(null, { status: 303, headers: { location: ok ? '/thanks.html' : '/#quote' } }) : json({ ok }, ok ? 200 : 400);

  if (clean(data.company)) return back(true); // honeypot: pretend it worked
  if (!(await allow('lead:' + ipKey(context), 8, 60 * 6e4))) return isForm ? back(false) : err('Too many requests. Please call us instead.', 429);

  const lead = {
    id: newId(),
    createdAt: new Date().toISOString(),
    source: data.type === 'newsletter' ? 'Newsletter' : 'Quote request',
    name: clean(data.name, 120),
    phone: clean(data.phone, 40),
    email: clean(data.email, 160),
    address: clean(data.address, 240),
    service: clean(data.service, 80),
    when: clean(data.date_time, 40),
    details: clean(data.details, 2000),
    status: 'New',
    notes: '',
  };
  if (!lead.email && !lead.phone) return back(false);
  await leads().setJSON(lead.id, lead);
  return back(true);
}

async function adminRoutes(req, parts) {
  const [resource, id] = parts;
  const method = req.method;

  if (resource === 'leads') {
    if (method === 'GET' && !id) return json({ leads: await listLeads(), statuses: STATUSES });
    if (!id) return err('Not found', 404);
    const s = leads();
    if (method === 'DELETE') { await s.delete(id); return json({ ok: true }); }
    if (method === 'PATCH') {
      const lead = await s.get(id, { type: 'json' });
      if (!lead) return err('Lead not found', 404);
      const body = await req.json();
      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status)) return err('Unknown status');
        lead.status = body.status;
      }
      if (body.notes !== undefined) lead.notes = clean(body.notes, 5000);
      lead.updatedAt = new Date().toISOString();
      await s.setJSON(id, lead);
      return json({ lead });
    }
    if (method === 'POST' && !id) return err('Not allowed', 405);
  }

  if (resource === 'leads' && method === 'POST') return err('Not allowed', 405);

  if (resource === 'specials') {
    const list = await getSpecials();
    if (method === 'GET') return json({ specials: list });
    if (method === 'POST' && !id) {
      const b = await req.json();
      const special = {
        id: newId(),
        title: clean(b.title, 80),
        description: clean(b.description, 400),
        code: clean(b.code, 30),
        expires: /^\d{4}-\d{2}-\d{2}$/.test(b.expires || '') ? b.expires : '',
        active: true,
        createdAt: new Date().toISOString(),
      };
      if (!special.title) return err('Give the special a title.');
      list.unshift(special);
      await content().setJSON('specials', list);
      return json({ special });
    }
    const i = list.findIndex((s) => s.id === id);
    if (i < 0) return err('Special not found', 404);
    if (method === 'PATCH') {
      const b = await req.json();
      if (typeof b.active === 'boolean') list[i].active = b.active;
      await content().setJSON('specials', list);
      return json({ special: list[i] });
    }
    if (method === 'DELETE') {
      list.splice(i, 1);
      await content().setJSON('specials', list);
      return json({ ok: true });
    }
  }

  if (resource === 'work') {
    const list = await getWork();
    if (method === 'GET') return json({ work: list });
    if (method === 'POST' && !id) {
      const form = await req.formData();
      const wid = newId();
      let before, after;
      try {
        before = await saveImage(form.get('before'), wid, 'before');
        after = await saveImage(form.get('after'), wid, 'after');
      } catch (e) {
        return err(e.message);
      }
      if (!after && !before) return err('Add at least one photo.');
      const item = {
        id: wid,
        title: clean(form.get('title'), 80) || 'Recent job',
        caption: clean(form.get('caption'), 200),
        before: before && after ? before : '',
        after: after || before,
        createdAt: new Date().toISOString(),
      };
      list.unshift(item);
      await content().setJSON('work', list);
      return json({ item });
    }
    const i = list.findIndex((w) => w.id === id);
    if (i < 0) return err('Job not found', 404);
    if (method === 'DELETE') {
      const [removed] = list.splice(i, 1);
      await Promise.all([deleteImage(removed.before), deleteImage(removed.after)]);
      await content().setJSON('work', list);
      return json({ ok: true });
    }
  }

  return err('Not found', 404);
}

export default async (req, context) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [first, ...rest] = parts;

  try {
    // Public
    if (first === 'lead' && req.method === 'POST') return await createLead(req, context);
    if (first === 'specials' && req.method === 'GET')
      return json({ specials: activeSpecials(await getSpecials()).map(({ id, title, description, code, expires }) => ({ id, title, description, code, expires })) }, 200, { 'cache-control': 'no-store', 'netlify-cdn-cache-control': 'no-store' });
    if (first === 'work' && req.method === 'GET')
      return json({ work: await getWork() }, 200, { 'cache-control': 'no-store', 'netlify-cdn-cache-control': 'no-store' });
    if (first === 'media' && req.method === 'GET' && rest[0]) {
      const res = await media().getWithMetadata(rest[0], { type: 'arrayBuffer' });
      if (!res) return new Response('Not found', { status: 404 });
      return new Response(res.data, { headers: { 'content-type': res.metadata?.type || 'image/webp', 'cache-control': 'public, max-age=31536000, immutable' } });
    }

    // Auth
    if (first === 'login' && req.method === 'POST') {
      if (!sameOrigin(req)) return err('Bad origin', 403);
      const key = ipKey(context);
      if (await loginLocked(key)) return err('Too many tries. Wait 15 minutes and try again.', 429);
      const { username = '', password = '' } = await req.json().catch(() => ({}));
      const okUser = safeEqual(String(username).trim().toLowerCase(), env('ADMIN_USERNAME').toLowerCase());
      const okPass = safeEqual(String(password), env('ADMIN_PASSWORD'));
      if (!env('ADMIN_PASSWORD') || !okUser || !okPass) {
        await loginFailed(key);
        return err('Wrong username or password.', 401);
      }
      await limits().delete('login:' + key);
      return json({ ok: true }, 200, { 'set-cookie': sessionCookie(req) });
    }
    if (first === 'logout' && req.method === 'POST')
      return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` });
    if (first === 'me') return json({ loggedIn: isLoggedIn(req) });

    // Admin
    if (first === 'admin') {
      if (!isLoggedIn(req)) return err('Please log in.', 401);
      if (req.method !== 'GET' && !sameOrigin(req)) return err('Bad origin', 403);
      return await adminRoutes(req, rest);
    }

    return err('Not found', 404);
  } catch (e) {
    console.error(e);
    return err('Something went wrong. Please try again.', 500);
  }
};
