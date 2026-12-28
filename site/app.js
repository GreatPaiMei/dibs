{
const { TOPICS, match, today, daysLeft, dueText, store } = Dibs;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const BRANDS = ['Amazon', 'Apple', 'Google', 'Facebook', 'TikTok', 'Walmart', 'Target', 'Costco', 'Kroger', 'CVS', 'Walgreens', 'Family Dollar', 'Home Depot', 'AT&T', 'T-Mobile', 'Verizon', 'Comcast', 'Ticketmaster', 'SeatGeek', 'Uber', 'DoorDash', 'Capital One', 'Chase', 'Wells Fargo', 'Bank of America', 'PayPal', 'Cash App', 'Ford', 'Toyota', 'Honda', 'Nissan', 'Hyundai', 'Kia', 'Tesla', '23andMe', 'GoodRx', 'RealPage', 'UnitedHealthcare'];
const ME = ['first', 'middle', 'last', 'email', 'phone', 'address1', 'address2', 'city', 'state', 'zip'];
const PROOF = { yes: 'Proof required', no: 'No proof needed', optional: 'No proof for the basic payment', unknown: 'Check the form for proof rules' };
const STATUS = { saved: 'Saved', filed: 'Filed', paid: 'Paid' };

let data = { updated: null, settlements: [] }, loadError = false;
let interests = { brands: [], topics: [], easyOnly: false }, claims = {}, me = {}, alertKey = null;
let mine = true, limit = 40, openId = null, waiting = null;

const picked = () => interests.brands.length + interests.topics.length > 0;
const isNew = (s) => s.opened && Date.now() - Date.parse(s.opened) < 7 * 864e5;
const niceDate = (iso) => iso ? new Date(iso + 'T12:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'Not listed';
const money = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const due = (iso) => { const n = daysLeft(iso); return `<span class="due${n !== null && n >= 0 && n <= 7 ? ' soon' : ''}">${dueText(n)}</span>`; };

let toastTimer;
const toast = (t) => { $('toast').textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').textContent = '', 3500); };
const save = async (k, v) => { try { await store.set(k, v); } catch { toast('Could not save. Check that private browsing is off.'); } };
const copy = async (t, ok) => {
  try { await navigator.clipboard.writeText(t); toast(ok); }
  catch { toast('Copying was blocked. Try again.'); }
};

const live = () => data.settlements.filter((s) => { const n = daysLeft(s.deadline); return n === null || n >= 0; });
const forYou = () => picked() ? live().filter((s) => match(s, interests)) : [];

function drawWindow() {
  const m = forYou(), w = $('window');
  const next = m.map((s) => s.deadline).filter(Boolean).sort()[0];
  let h = 'Dibs', p;
  if (loadError) p = 'Settlements could not be loaded. Check your connection and reopen the app.';
  else if (!data.updated) p = 'Waiting for the first settlement check. It takes about two minutes after setup.';
  else if (!picked()) { h = `${live().length} settlements open`; p = 'Pick the companies you deal with to see which could be yours.'; }
  else { h = m.length === 1 ? '1 could be yours' : `${m.length} could be yours`; p = next ? `The next one closes ${niceDate(next)}.` : m.length ? 'None of these list a deadline.' : 'You will get an alert when one opens.'; }
  w.innerHTML = `<h1>${esc(h)}</h1><p>${esc(p)}</p>`;
}

function drawFind() {
  const q = $('search').value.trim().toLowerCase(), all = !mine || !picked();
  $('show-mine').setAttribute('aria-pressed', mine); $('show-all').setAttribute('aria-pressed', !mine);
  let l = (all ? live() : forYou()).filter((s) => claims[s.id]?.status !== 'filed' && claims[s.id]?.status !== 'paid');
  if ($('no-proof').checked) l = l.filter((s) => s.proof === 'no' || s.proof === 'optional');
  if (q) l = l.filter((s) => `${s.title} ${s.category} ${s.payout}`.toLowerCase().includes(q));
  const rank = (s) => (match(s, interests)?.kind === 'brand' ? 0 : 1);
  if (mine) l.sort((a, b) => rank(a) - rank(b) || (a.deadline || '9999').localeCompare(b.deadline || '9999'));
  const nudge = mine && !picked() ? '<div class="nudge"><span>Showing everything until you pick some companies.</span><a class="button main" href="#you">Pick</a></div>' : '';
  const rows = l.slice(0, limit).map((s) => {
    const m = match(s, interests);
    const notes = [isNew(s) && 'New', claims[s.id]?.status === 'saved' && 'Saved', m?.why && `Matches ${m.why}`, PROOF[s.proof]].filter(Boolean);
    return `<button class="item" data-open="${esc(s.id)}"><b>${esc(s.title)}</b>${due(s.deadline)}${s.payout ? `<p class="pay">${esc(s.payout)}</p>` : ''}<p>${esc(notes.join('. '))}</p></button>`;
  }).join('');
  const none = data.updated ? `<div class="empty"><b>Nothing here</b><p>${q || $('no-proof').checked ? 'Clear the search or filter to see more.' : 'No open settlement matches your picks. Try “All open”, or add more companies.'}</p></div>` : '';
  $('list').innerHTML = nudge + (rows || none) + (l.length > limit ? `<button class="more" id="more">Show ${Math.min(40, l.length - limit)} more</button>` : '');
}

function drawClaims() {
  const l = Object.values(claims), paid = l.reduce((t, c) => t + (c.status === 'paid' ? c.amount || 0 : 0), 0);
  const group = (st, title) => {
    const g = l.filter((c) => c.status === st).sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
    return g.length ? `<h2>${title}</h2>` + g.map((c) => `<button class="item" data-open="${esc(c.id)}"><b>${esc(c.title)}</b>${st === 'saved' ? due(c.deadline) : `<span class="due">${st === 'paid' && c.amount ? money(c.amount) : esc(niceDate(c.filedOn))}</span>`}<p>${esc(st === 'saved' ? 'Not filed yet' : c.confirmation ? `Confirmation ${c.confirmation}` : 'No confirmation number saved')}</p></button>`).join('') : '';
  };
  $('claims').innerHTML = l.length ? (paid ? `<h2>${money(paid)} received</h2>` : '') + group('saved', 'To file') + group('filed', 'Filed, waiting on payment') + group('paid', 'Paid')
    : '<div class="empty"><b>No claims yet</b><p>Save a settlement or start its claim form and it shows up here with its deadline.</p><div class="row"><a class="button main" href="#find">Find settlements</a></div></div>';
}

function drawPicks() {
  const chip = (on, k, v, t) => `<button type="button" data-${k}="${esc(v)}" aria-pressed="${on}">${esc(t)}</button>`;
  const own = interests.brands.filter((b) => !BRANDS.includes(b));
  $('brands').innerHTML = [...own, ...BRANDS].map((b) => chip(interests.brands.includes(b), 'brand', b, b)).join('');
  $('topics').innerHTML = Object.entries(TOPICS).map(([k, [t]]) => chip(interests.topics.includes(k), 'topic', k, t)).join('');
  $('easy').checked = interests.easyOnly;
}
const draw = () => { drawWindow(); drawFind(); drawClaims(); };

/* One settlement */
const find = (id) => data.settlements.find((s) => s.id === id) || claims[id];
const setClaim = async (id, change) => {
  const s = find(id);
  claims[id] = { id, title: s.title, deadline: s.deadline, payout: s.payout, proof: s.proof, states: s.states, claimUrl: s.claimUrl, siteUrl: s.siteUrl, infoUrl: s.infoUrl, status: 'saved', ...claims[id], ...change };
  await save('claims', claims); draw();
};
const out = (u, t, cls = '', extra = '') => u ? `<a class="button ${cls}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" ${extra}>${t}</a>` : '';

function sheet(id) {
  const s = find(id); if (!s) return;
  openId = id;
  const c = claims[id], filed = c && c.status !== 'saved', form = s.claimUrl || s.siteUrl || s.infoUrl;
  const fields = [['Name', [me.first, me.last].filter(Boolean).join(' ')], ['Email', me.email], ['Phone', me.phone], ['Street', [me.address1, me.address2].filter(Boolean).join(', ')], ['City', me.city], ['State', me.state], ['ZIP', me.zip]].filter((f) => f[1]);
  $('sheet-body').innerHTML = `
    <div class="top"><h2 id="sheet-title" tabindex="-1">${esc(s.title)}</h2><button data-act="close">Close</button></div>
    <dl><div><dt>Closes</dt><dd>${esc(niceDate(s.deadline))} ${due(s.deadline)}</dd></div>
      <div><dt>Pays</dt><dd>${esc(s.payout || 'See the official site')}</dd></div>
      <div><dt>Proof</dt><dd>${esc(PROOF[s.proof] || PROOF.unknown)}</dd></div>
      ${s.states?.length ? `<div><dt>Where</dt><dd>${esc(s.states.join(', '))} only</dd></div>` : ''}
      ${s.recheck ? '<div><dt>Note</dt><dd>These details are being rechecked. Trust the official site.</dd></div>' : ''}</dl>
    ${filed ? `<h3>${STATUS[c.status]}</h3>
      <div class="fields"><label class="wide">Confirmation number<input id="conf" value="${esc(c.confirmation || '')}"></label><label class="wide">Amount received<input id="amount" inputmode="decimal" placeholder="Leave blank until paid" value="${esc(c.amount || '')}"></label></div>
      <div class="stackb"><button class="main" data-act="record">Save</button>${out(s.siteUrl, 'Official site')}<button data-act="unfile">Move back to “To file”</button></div>`
    : `<h3>Do you qualify?</h3><p>Check the official notice. Most forms have you swear the claim is true.</p>
      <div class="stackb">${out(s.siteUrl || s.infoUrl, 'Read who qualifies')}
      ${out(form, s.claimUrl ? 'I qualify, open the claim form' : 'I qualify, go to the official site', 'main', 'data-act="start"')}
      <button data-act="filed">I submitted it</button>
      ${c ? '<button data-act="remove">Remove from my claims</button>' : '<button data-act="save">Save for later</button>'}</div>
      <details><summary>Fill the form faster</summary>${fields.length ? `<p>Tap your <b>Dibs autofill</b> bookmark on the form. If the form opened inside this app, choose “Open in browser” first. Or tap to copy:</p><div class="chips">${fields.map(([k, v]) => `<button data-copy="${esc(v)}">${k}</button>`).join('')}</div>` : '<p>Add your details and the autofill button under <a href="#you" data-act="close">You</a>.</p>'}</details>`}`;
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet-title').focus();
}
const askDone = () => {
  if (!waiting || document.hidden) return;
  const s = find(waiting); waiting = null;
  if (!s || claims[s.id]?.status !== 'saved') return;
  openId = s.id;
  $('sheet-body').innerHTML = `<h2 id="sheet-title" tabindex="-1">Did you submit it?</h2><p>${esc(s.title)}</p>
    <div class="fields"><label class="wide">Confirmation number, if you got one<input id="conf"></label></div>
    <div class="stackb"><button class="main" data-act="filed">Yes, mark it filed</button><button data-act="notyet">Not yet, remind me before it closes</button></div>`;
  if (!$('sheet').open) $('sheet').showModal();
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) { setTimeout(askDone, 300); load(); } });

$('sheet').addEventListener('click', async (e) => {
  if (e.target === $('sheet')) return $('sheet').close();
  const c = e.target.closest('[data-copy]'); if (c) return copy(c.dataset.copy, `${c.textContent} copied`);
  const act = e.target.closest('[data-act]')?.dataset.act, id = openId;
  if (act === 'close') $('sheet').close();
  if (act === 'start') { waiting = id; setClaim(id, {}); }
  if (act === 'save') { await setClaim(id, {}); $('sheet').close(); toast('Saved to My claims'); }
  if (act === 'notyet') { $('sheet').close(); toast('Kept under “To file”'); }
  if (act === 'filed') { await setClaim(id, { status: 'filed', filedOn: today(), confirmation: $('conf')?.value.trim() || claims[id]?.confirmation || '' }); waiting = null; $('sheet').close(); toast('Marked as filed'); }
  if (act === 'unfile') { await setClaim(id, { status: 'saved' }); sheet(id); }
  if (act === 'remove') { delete claims[id]; await save('claims', claims); draw(); $('sheet').close(); toast('Removed'); }
  if (act === 'record') {
    const raw = $('amount').value.replace(/[$,\s]/g, ''), n = Number(raw);
    if (raw && !(n > 0)) return toast('Enter the amount as a number, like 42.16');
    await setClaim(id, { confirmation: $('conf').value.trim(), amount: raw ? n : null, status: raw ? 'paid' : 'filed' });
    $('sheet').close(); toast('Saved');
  }
});

/* Alerts */
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// On username.github.io/repo the repository can be worked out from the address.
const repo = () => { const u = location.hostname.match(/^([\w-]+)\.github\.io$/)?.[1], r = location.pathname.split('/')[1]; return u ? `https://github.com/${u}/${r || `${u}.github.io`}` : null; };

async function drawAlerts() {
  const el = $('alerts');
  if (isApple && !standalone()) return el.innerHTML = '<p>Alerts need the app on your Home Screen. In Safari tap Share, then <b>Add to Home Screen</b>. Open Dibs from there and come back to this page.</p>';
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return el.innerHTML = '<p>This browser cannot receive alerts. Use Chrome on Android, or Safari on iPhone with iOS 16.4 or later.</p>';
  if (Notification.permission === 'denied') return el.innerHTML = '<p>Alerts are blocked for Dibs. Allow notifications in your phone settings, then reopen the app.</p>';
  let sub = null;
  try { sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch { /* treated as off */ }
  if (!sub || !alertKey) return el.innerHTML = '<p>One alert when new settlements match you, one each morning, and reminders before a saved claim closes.</p><div class="row"><button class="main" id="alerts-on">Turn on alerts</button></div>';
  const g = repo();
  el.innerHTML = `<p>This phone is ready. Connect it once so the checker can reach it:</p>
    <ol><li><button id="alerts-copy">Copy the alert key</button></li>
    <li>${g ? `<a href="${g}/settings/secrets/actions/new" target="_blank" rel="noopener">Add a secret on GitHub</a>` : 'In your GitHub repository, add an Actions secret'} named <b>ALERT_KEY</b>, and paste the key as its value.</li>
    <li>${g ? `<a href="${g}/actions/workflows/dibs.yml" target="_blank" rel="noopener">Run the checker</a>` : 'Run the “Check settlements” workflow'} with “Send a test alert” ticked. The alert arrives in about two minutes.</li></ol>
    <p class="small">The key lets its holder send alerts to this phone, so paste it only there.</p><div class="row"><button id="alerts-off">Turn off alerts</button></div>`;
}
async function alertsOn() {
  try {
    if (await Notification.requestPermission() !== 'granted') return drawAlerts();
    const reg = await navigator.serviceWorker.ready;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = await crypto.subtle.exportKey('raw', pair.publicKey), priv = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: new Uint8Array(pub) });
    const key = { site: location.origin + location.pathname, publicKey: b64(pub), privateKey: priv, subscription: sub.toJSON() };
    alertKey = b64(new TextEncoder().encode(JSON.stringify(key)));
    await store.set('alertKey', alertKey);
    await store.set('alertedTo', new Date().toISOString());
  } catch (e) { toast(`Alerts could not be turned on: ${e.message}`); }
  drawAlerts();
}
async function alertsOff() {
  try { await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe(); } catch { /* already gone */ }
  alertKey = null; await save('alertKey', null); drawAlerts(); toast('Alerts are off');
}

/* Everything else */
const fillCode = () => 'javascript:' + encodeURIComponent(`(${dibsAutofill.toString().replace(/^\s*\/\/.*$/gm, '').replace(/\n\s+/g, '\n')})(${JSON.stringify(me)});void 0`);

const route = (tab = location.hash.slice(1)) => {
  if (!['find', 'claims', 'you'].includes(tab)) tab = 'find';
  for (const t of ['find', 'claims', 'you']) $(t).hidden = t !== tab;
  document.querySelectorAll('nav a').forEach((a) => a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  scrollTo(0, 0);
  if (tab === 'you') drawAlerts();
};
addEventListener('hashchange', () => route());

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.open) return sheet(t.dataset.open);
  for (const [k, list] of [['brand', 'brands'], ['topic', 'topics']]) if (t.dataset[k]) {
    const v = t.dataset[k], on = !interests[list].includes(v);
    interests[list] = on ? [...interests[list], v] : interests[list].filter((x) => x !== v);
    if (on || BRANDS.includes(v) || k === 'topic') t.setAttribute('aria-pressed', on); else t.remove();
    await save('interests', interests); return draw();
  }
  if (t.id === 'show-mine' || t.id === 'show-all') { mine = t.id === 'show-mine'; limit = 40; drawFind(); }
  if (t.id === 'more') { limit += 40; drawFind(); }
  if (t.id === 'alerts-on') { t.disabled = true; alertsOn(); }
  if (t.id === 'alerts-off') alertsOff();
  if (t.id === 'alerts-copy') copy(alertKey, 'Alert key copied');
  if (t.id === 'copy-fill') me.first && me.last ? copy(fillCode(), 'Button code copied') : (toast('Fill in your name first'), $('first').focus());
  if (t.id === 'export') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ dibs: 1, interests, claims, me }, null, 1)], { type: 'application/json' }));
    a.download = 'dibs-backup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  if (t.id === 'import') $('file').click();
});
$('file').addEventListener('change', async (e) => {
  try {
    const b = JSON.parse(await e.target.files[0].text());
    if (b.dibs !== 1 || !Array.isArray(b.interests?.brands) || !Array.isArray(b.interests?.topics)) throw 0;
    interests = { easyOnly: false, ...b.interests }; claims = b.claims || {}; me = b.me || {};
    for (const c of Object.values(claims)) for (const k of ['claimUrl', 'siteUrl', 'infoUrl']) if (c[k] && !/^https?:/i.test(c[k])) c[k] = null;
    await save('interests', interests); await save('claims', claims); await save('me', me);
    ME.forEach((k) => $(k).value = me[k] || ''); drawPicks(); draw(); toast('Backup loaded');
  } catch { toast('That file is not a Dibs backup'); }
  e.target.value = '';
});
$('add-brand').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = $('brand').value.trim(); if (!v) return;
  const known = BRANDS.find((b) => b.toLowerCase() === v.toLowerCase()) || v;
  if (!interests.brands.some((b) => b.toLowerCase() === v.toLowerCase())) interests.brands = [...interests.brands, known];
  $('brand').value = ''; await save('interests', interests); drawPicks(); draw(); toast(`${known} added`);
});
$('easy').addEventListener('change', async (e) => { interests.easyOnly = e.target.checked; await save('interests', interests); draw(); });
$('me').addEventListener('submit', (e) => e.preventDefault());
$('me').addEventListener('input', () => { me = Object.fromEntries(ME.map((k) => [k, $(k).value.trim()])); me.state = me.state.toUpperCase(); save('me', me); });
$('search').addEventListener('input', () => { limit = 40; drawFind(); });
$('no-proof').addEventListener('change', drawFind);

async function load() {
  try {
    const r = await fetch('data/settlements.json'); if (!r.ok) throw new Error(r.status);
    data = await r.json(); loadError = false;
  } catch { loadError = !data.updated; }
  $('updated').textContent = data.updated ? `Last checked ${new Date(data.updated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.` : '';
  draw();
}
(async () => {
  try {
    interests = { ...interests, ...(await store.get('interests')) }; claims = (await store.get('claims')) || {};
    me = (await store.get('me')) || {}; alertKey = await store.get('alertKey');
  } catch { toast('This browser is not letting Dibs save anything.'); }
  ME.forEach((k) => $(k).value = me[k] || '');
  drawPicks(); route(); await load();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.tab) { $('sheet').close(); location.hash = e.data.tab; } });
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.storage?.persist?.();
  }
})();
}
