// Where the journal's data lives.
// Signed out on the PC: the journal file on this PC, through the local server (server.py).
// Signed in: your cloud account, which the phone and the PC share. The PC also keeps a copy in its
// journal file, so it still opens offline-readable and has a backup outside the cloud.
import { CLOUD } from './config.js';

export const onPC = ['localhost', '127.0.0.1'].includes(location.hostname);
const sb = CLOUD.url && CLOUD.key && window.supabase
  ? window.supabase.createClient(CLOUD.url, CLOUD.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })
  : null;
export const canSync = !!sb;
const PLURAL = { entry: 'entries', backtest: 'backtests' };
const KIND = { entries: 'entry', backtests: 'backtest' };
const DAY = 86400;
let user = null;
const urls = {}; // cloud image -> short-lived link the page can show

export const signedIn = () => !!user;
export const email = () => user?.email || '';
export const failText = () => user ? 'Not saved. Check your internet connection.' : 'Not saved. Check the journal window is still running.';

/* ---------- the PC's own journal file ---------- */
async function pc(method, url, body) {
  const r = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || r.status);
  return r.json();
}
const pcSave = (kind, obj) => kind === 'settings' ? pc('PUT', '/api/settings', obj) : pc('PUT', `/api/${PLURAL[kind]}/${obj.id}`, obj);
const pcRemove = (kind, id) => pc('DELETE', `/api/${PLURAL[kind]}/${id}`);
// Copies to the PC file are a backup: the cloud save already counts, so their failure is not shown
const quietly = p => p.catch(e => console.warn('PC copy not updated', e));

/* ---------- images ---------- */
const refsIn = s => [...Object.values(s.entries).flatMap(t => [t.cover?.image, ...(t.shots || [])]), ...Object.values(s.backtests).map(b => b.cover?.image), s.settings.ownCar];
const isCloud = r => typeof r === 'string' && r.startsWith('cloud:');
async function sign(refs) {
  const want = [...new Set(refs.filter(r => isCloud(r) && !urls[r]))]; if (!want.length) return;
  const { data, error } = await sb.storage.from('images').createSignedUrls(want.map(r => r.slice(6)), 7 * DAY);
  if (error) throw error;
  for (const d of data) if (d.signedUrl) urls['cloud:' + d.path] = d.signedUrl;
}
export const src = r => isCloud(r) ? urls[r] || '' : r || '';
async function putImage(blob) {
  const path = `${user.id}/${crypto.randomUUID().replace(/-/g, '')}.jpg`;
  const { error } = await sb.storage.from('images').upload(path, blob, { contentType: blob.type || 'image/jpeg' });
  if (error) throw error;
  await sign(['cloud:' + path]); return 'cloud:' + path;
}
export async function image(blob) {
  if (user) return putImage(blob);
  const r = await fetch('/api/images', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
  if (!r.ok) throw Error('upload'); return (await r.json()).url;
}

/* ---------- cloud rows ---------- */
async function pullAll() {
  const s = { entries: {}, backtests: {}, settings: {} }, rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('journal_items').select('kind,id,data,deleted').order('kind').order('id').range(from, from + 999);
    if (error) throw error; rows.push(...data); if (data.length < 1000) break;
  }
  for (const r of rows) if (!r.deleted) r.kind === 'settings' ? s.settings = r.data || {} : s[PLURAL[r.kind]][r.id] = r.data;
  return s;
}
const upsert = rows => sb.from('journal_items').upsert(rows.map(r => ({ user_id: user.id, deleted: false, ...r }))).then(({ error }) => { if (error) throw error; });

// The first time this PC signs in to an account, anything only on the PC goes up to the cloud
async function firstSync(local, cloud) {
  const fix = async r => { // a picture saved on the PC: move it to the cloud
    if (typeof r !== 'string' || !r.startsWith('/images/')) return r;
    const b = await fetch(r).then(x => x.ok ? x.blob() : null).catch(() => null); return b ? putImage(b) : r;
  };
  const rows = [];
  for (const [plural, kind] of Object.entries(KIND)) for (const [id, o] of Object.entries(local[plural] || {})) {
    if (cloud[plural][id]) continue;
    const t = structuredClone(o); if (t.cover?.image) t.cover.image = await fix(t.cover.image);
    if (t.shots) t.shots = await Promise.all(t.shots.map(fix));
    rows.push({ kind, id, data: t }); cloud[plural][id] = t;
  }
  if (!Object.keys(cloud.settings).length && Object.keys(local.settings || {}).length) {
    const st = { ...local.settings }; if (st.ownCar) st.ownCar = await fix(st.ownCar);
    rows.push({ kind: 'settings', id: 'main', data: st }); cloud.settings = st;
  }
  for (let i = 0; i < rows.length; i += 200) await upsert(rows.slice(i, i + 200));
  return rows.length;
}

/* ---------- what the app calls ---------- */
// Returns the journal, or null when this device has to sign in first (the phone)
export async function load() {
  user = sb ? (await sb.auth.getSession()).data.session?.user || null : null;
  if (!user) return onPC ? { moved: 0, ...await pc('GET', '/api/state') } : null;
  const cloud = await pullAll(); let moved = 0;
  if (onPC) {
    const local = await pc('GET', '/api/state').catch(() => null);
    if (local && local.cloudUser !== user.id) moved = await firstSync(local, cloud);
    await quietly(pc('PUT', '/api/mirror', { ...cloud, cloudUser: user.id }));
  }
  await sign(refsIn(cloud)).catch(e => console.warn('images not signed', e));
  return { ...cloud, moved };
}
export async function save(kind, obj) {
  if (!user) return pcSave(kind, obj);
  await upsert([{ kind, id: kind === 'settings' ? 'main' : obj.id, data: obj }]);
  if (onPC) quietly(pcSave(kind, obj));
}
export async function remove(kind, id) {
  if (!user) return pcRemove(kind, id);
  await upsert([{ kind, id, data: null, deleted: true }]);
  if (onPC) quietly(pcRemove(kind, id));
}

// Calls back with changes made on your other devices, as { kind, id, data } (data null when deleted)
export function watch(cb) {
  if (!user) return;
  const apply = async (kind, id, data) => {
    if (data) await sign(refsIn(kind === 'settings' ? { entries: {}, backtests: {}, settings: data } : { entries: { x: data }, backtests: {}, settings: {} })).catch(() => {});
    if (onPC) quietly(data ? pcSave(kind, data) : pcRemove(kind, id));
    cb({ kind, id, data });
  };
  sb.channel('journal').on('postgres_changes', { event: '*', schema: 'public', table: 'journal_items', filter: `user_id=eq.${user.id}` }, p => {
    const r = p.new?.kind ? p.new : null; if (r) apply(r.kind, r.id, r.deleted ? null : r.data);
  }).subscribe();
  // Phones pause pages in the background and can miss live updates, so catch up on return
  let away = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return void (away = Date.now());
    if (Date.now() - away < 15000) return;
    try {
      const s = await pullAll(); await sign(refsIn(s)).catch(() => {});
      if (onPC) quietly(pc('PUT', '/api/mirror', { ...s, cloudUser: user.id }));
      cb({ all: s });
    } catch (e) { console.warn('catch-up failed', e); }
  });
}

const words = e => {
  const m = e?.message || String(e);
  if (/invalid login/i.test(m)) return "That email and password don't match.";
  if (/signups? not allowed|signup.*disabled/i.test(m)) return 'New accounts are turned off for this journal.';
  if (/already registered|already been registered/i.test(m)) return 'That email already has an account. Use Sign in.';
  if (/password/i.test(m) && /least|short|weak/i.test(m)) return 'Use a password of at least 6 characters.';
  if (/fetch|network/i.test(m)) return 'Could not reach the cloud. Check your internet connection.';
  return m;
};
export async function signIn(mail, password) {
  const { error } = await sb.auth.signInWithPassword({ email: mail, password }); if (error) throw Error(words(error));
}
export async function signUp(mail, password) {
  const { data, error } = await sb.auth.signUp({ email: mail, password }); if (error) throw Error(words(error));
  if (!data.session) throw Error('Account made. Confirm it from the email Supabase sent, then sign in.');
}
export async function signOut() {
  await sb.auth.signOut(); user = null;
  // Forget which account this PC copied, so signing in again sends up anything added meanwhile
  if (onPC) await quietly(pc('GET', '/api/state').then(({ entries, backtests, settings }) => pc('PUT', '/api/mirror', { entries, backtests, settings })));
}
