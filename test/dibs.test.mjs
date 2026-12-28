import test from 'node:test';
import assert from 'node:assert/strict';
import '../site/core.js';
import { build } from '../scripts/update.mjs';
const { match, daysLeft, dueText } = globalThis.Dibs;
const now = new Date('2026-12-28T15:00:00Z');
const rec = (slug, o = {}) => ({ title: slug, url: `https://x.test/settlements/${slug}/`, status: 'Open for claims', claim_deadline: '2027-02-01', proof_required: 'no', applicable_states: [], official_claim_url: 'https://form.test/', ...o });

test('first run is a baseline, later runs report only new ones', () => {
  const a = build({ settlements: [rec('a'), rec('b', { status: 'Claim window closed' }), rec('old', { claim_deadline: '2026-01-01' })] }, {}, 0, now);
  assert.deepEqual([a.fresh, a.data.settlements.map((s) => s.id), a.recent.settlements.length], [0, ['a'], 0]);
  const b = build({ settlements: [rec('a'), rec('b'), rec('c')] }, a.seen, a.total, now);
  assert.equal(b.fresh, 2);
  assert.deepEqual(b.recent.settlements.map((s) => s.id), ['b', 'c']);
  // Vanishing and returning does not alert twice.
  const gone = build({ settlements: [rec('a'), rec('b')] }, b.seen, b.total, now);
  assert.equal(build({ settlements: [rec('a'), rec('b'), rec('c')] }, gone.seen, gone.total, now).fresh, 0);
});
test('bad feeds are refused', () => {
  assert.throws(() => build({}, {}, 0));
  assert.throws(() => build({ settlements: [rec('a')] }, {}, 10), /shrank/);
  assert.throws(() => build({ settlements: [rec('a', { status: 'live' })] }, {}, 1), /No open/);
});
test('unsafe links are dropped', () => {
  assert.equal(build({ settlements: [rec('a', { official_claim_url: 'javascript:alert(1)' })] }, {}, 0, now).data.settlements[0].claimUrl, null);
});
test('companies match whole words only', () => {
  const m = (title, brand) => !!match({ title, category: '' }, { brands: [brand], topics: [] });
  assert.ok(m('Ford Transit Defect Settlement', 'Ford'));
  assert.ok(!m('Affordable Care Settlement', 'Ford'));
  assert.ok(m('AT&T Data Breach', 'AT&T') && m("Wendy's Settlement", 'Wendys'));
  assert.equal(match({ title: 'X', category: 'Data Breach Settlements' }, { brands: [], topics: ['breach'] }).kind, 'topic');
  assert.equal(match({ title: 'Ford', category: '', proof: 'yes' }, { brands: ['Ford'], topics: [], easyOnly: true }), null);
});
test('deadlines count local calendar days', () => {
  const late = new Date(2026, 11, 28, 23, 50);
  assert.deepEqual([daysLeft('2026-12-28', late), daysLeft('2026-12-29', late), daysLeft('2026-12-27', late), daysLeft(null)], [0, 1, -1, null]);
  assert.equal(dueText(0), 'Closes today');
});
