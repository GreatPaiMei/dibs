// Shared by the page, the service worker and the Node scripts.
// A classic script on purpose: service workers load it with importScripts().
(() => {
  const TOPICS = {
    breach: ['Data breaches', /data (breach|incident|security)|cyber|ransomware/i],
    privacy: ['Privacy and tracking', /privacy|tracking|pixel|biometric|wiretap/i],
    calls: ['Robocalls and texts', /robocall|telecom|text message|tcpa|unwanted (call|text)/i],
    food: ['Food and household', /food|beverage|supplement|household|consumer.product|label|cosmetic/i],
    fees: ['Subscriptions and fees', /subscription|\bfees?\b|pricing|auto.?renew|ticket/i],
    bank: ['Banking and credit', /bank|credit|overdraft|loan|financ|mortgage/i],
    cars: ['Cars', /vehicle|\bauto\b|automotive|\bcars?\b|truck/i],
    home: ['Renting and housing', /hous(e|ing)|rent(al|er)?\b|apartment|tenant|landlord|security deposit|homeowner/i],
    work: ['Jobs and wages', /employment|wage|overtime|labor|payroll/i],
    stock: ['Investments', /securities|stockholder|shareholder|investor|spac\b/i],
    health: ['Health and insurance', /health|medical|hospital|insurance|pharma/i],
  };

  const plain = (s) => ' ' + String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

  const topicsOf = (s) => {
    const text = `${s.title} ${s.category} ${String(s.type || '').replace(/_/g, ' ')}`;
    return Object.keys(TOPICS).filter((k) => TOPICS[k][1].test(text));
  };

  // Why a settlement matches, or null. With nothing chosen, everything matches.
  const match = (s, interests) => {
    const brands = interests?.brands ?? [], topics = interests?.topics ?? [];
    if (!brands.length && !topics.length) return { kind: 'all' };
    if (interests.easyOnly && s.proof === 'yes') return null;
    const title = plain(s.title);
    const brand = brands.find((b) => plain(b).trim() && title.includes(plain(b)));
    if (brand) return { kind: 'brand', why: brand };
    const topic = topicsOf(s).find((t) => topics.includes(t));
    return topic ? { kind: 'topic', why: TOPICS[topic][0] } : null;
  };

  const today = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // Whole calendar days until a YYYY-MM-DD date. 0 is today, null is no deadline.
  const daysLeft = (iso, now = new Date()) => {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || '');
    if (!m) return null;
    return Math.round((Date.UTC(+m[1], m[2] - 1, +m[3]) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  };

  const dueText = (n) => n === null ? 'No deadline listed' : n < 0 ? 'Closed'
    : n === 0 ? 'Closes today' : n === 1 ? 'Closes tomorrow' : `${n} days left`;

  // One small key-value store, readable by both the page and the service worker.
  let opened;
  const db = () => opened ??= new Promise((ok, no) => {
    const r = indexedDB.open('dibs', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { opened = null; no(r.error); };
  });
  const run = async (mode, fn) => {
    const d = await db();
    return new Promise((ok, no) => {
      const t = d.transaction('kv', mode), r = fn(t.objectStore('kv'));
      t.oncomplete = () => ok(r.result);
      t.onerror = t.onabort = () => no(t.error);
    });
  };
  const store = {
    get: (k) => run('readonly', (s) => s.get(k)),
    set: (k, v) => run('readwrite', (s) => s.put(v, k)),
  };

  globalThis.Dibs = { TOPICS, topicsOf, match, today, daysLeft, dueText, store };
})();
