// Downloads the settlement feed, keeps what is open, and works out what is new.
import { readFile, writeFile, appendFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const FEED = process.env.FEED_URL || 'https://settlesignal.com/data/settlements.json';
const DIR = process.env.DATA_DIR || 'site/data';
const NEW_FOR_DAYS = 10;

const link = (u) => {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; }
};
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const slug = (u) => { const l = link(u); return l ? new URL(l).pathname.split('/').filter(Boolean).pop() || null : null; };

export function normalize(r) {
  const id = slug(r?.url), title = text(r?.title, 200);
  if (!id || !title) return null;
  const deadline = /^\d{4}-\d\d-\d\d/.test(r.claim_deadline || '') ? r.claim_deadline.slice(0, 10) : null;
  return {
    id, title, deadline,
    category: text(r.category, 80),
    type: text(r.settlement_type, 60),
    payout: text(r.estimated_payout, 400),
    proof: ['yes', 'no', 'optional'].includes(r.proof_required) ? r.proof_required : 'unknown',
    states: Array.isArray(r.applicable_states) ? r.applicable_states.filter((s) => /^[A-Z]{2}$/.test(s)) : [],
    claimUrl: link(r.official_claim_url),
    siteUrl: link(r.official_settlement_url),
    infoUrl: link(r.url),
    recheck: r.verification_status === 'needs_recheck',
    checked: text(r.last_verified, 10),
  };
}

const isOpen = (r) => /^open\b/i.test(String(r?.status ?? '').trim());

// seen: { id: ISO time first seen open, or null for the starting set }
export function build(raw, seen, previousTotal, now = new Date()) {
  const list = raw?.settlements;
  if (!Array.isArray(list) || !list.length) throw new Error('The feed has no "settlements" list. Its format may have changed.');
  if (previousTotal && list.length < previousTotal / 2) {
    throw new Error(`The feed shrank from ${previousTotal} to ${list.length} records. Keeping the old data.`);
  }
  const first = !Object.keys(seen).length;
  // One day of slack, since deadlines are US dates and this runs in UTC.
  const cutoff = new Date(now - 864e5).toISOString().slice(0, 10);
  const next = { ...seen }, open = new Map();
  let fresh = 0;
  for (const r of list) {
    if (!isOpen(r)) continue;
    const s = normalize(r);
    if (!s || open.has(s.id) || (s.deadline && s.deadline < cutoff)) continue;
    if (!(s.id in next)) { next[s.id] = first ? null : now.toISOString(); if (!first) fresh++; }
    open.set(s.id, { ...s, opened: next[s.id] });
  }
  if (!open.size) throw new Error('No open settlements were found. The feed\'s status wording may have changed.');
  const settlements = [...open.values()].sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
  const since = new Date(now - NEW_FOR_DAYS * 864e5).toISOString();
  return {
    fresh, seen: next, total: list.length,
    data: { updated: now.toISOString(), settlements },
    recent: { updated: now.toISOString(), settlements: settlements.filter((s) => s.opened && s.opened >= since) },
  };
}

async function main() {
  const read = async (f, or) => { try { return JSON.parse(await readFile(`${DIR}/${f}`, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return or; throw e; } };
  const state = await read('state.json', { total: 0, seen: {} });
  const res = await fetch(FEED, { headers: { 'user-agent': 'dibs-settlement-alerts (personal use)' }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`The feed answered ${res.status}.`);
  const out = build(await res.json(), state.seen, state.total);
  await mkdir(DIR, { recursive: true });
  const lines = (o) => `{"updated":${JSON.stringify(o.updated)},"settlements":[\n${o.settlements.map((s) => JSON.stringify(s)).join(',\n')}\n]}\n`;
  await writeFile(`${DIR}/settlements.json`, lines(out.data));
  await writeFile(`${DIR}/new.json`, lines(out.recent));
  await writeFile(`${DIR}/state.json`, JSON.stringify({ total: out.total, seen: out.seen }, null, 1) + '\n');
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `fresh=${out.fresh}\n`);
  console.log(`${out.data.settlements.length} open settlements, ${out.fresh} new.`);
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
