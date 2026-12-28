// Runs on a settlement's claim form when you tap the "Dibs autofill" bookmark.
// It types your contact details only. It never ticks a box, answers an
// eligibility question, signs, or submits. It must not use anything outside itself.
globalThis.dibsAutofill = function (me) {
  const words = (s) => ' ' + String(s || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const full = [me.first, me.last].filter(Boolean).join(' ');
  const NEVER = / (signature|sign|signed|ssn|social security|tax|tin|itin|account|routing|card|cvv|password|passcode|pin|captcha|claim (number|no|id|code)|claimant id|notice (number|no|id|code)|unique id|confirmation|birth|dob|company|business|employer|deceased|decedent|attorney|representative|executor|maiden|former|previous|prior|other names?|alias|joint|spouse|dependent|child|minor|product|user ?name|file|paypal|venmo|zelle|cash ?app|payment|payee|store|retailer|ip address|website|url|search|coupon|date) /;
  const RULES = [
    [/ e ?mail /, me.email], [/ (phone|telephone|mobile|cell|tel) /, me.phone],
    [/ city .*state .*zip /, me.city && me.state && me.zip ? `${me.city}, ${me.state} ${me.zip}` : ''],
    [/ (zip|zipcode|zip5|postal|postcode) /, me.zip],
    [/ (address line 2|address 2|address2|line 2|street 2|apt|apartment|suite|unit) /, me.address2],
    [/ (address line 1|address 1|address1|street|mailing address|line 1) /, me.address1],
    [/ (state|province|address level1) /, me.state], [/ (city|town|address level2) /, me.city],
    [/ address /, me.address1],
    [/ (middle|mi|m i|additional name) /, me.middle],
    [/ (first|given|fname) /, me.first], [/ (last|surname|family|lname) /, me.last],
    [/ (full name|your name|claimant name|name) /, full],
  ];
  const AUTO = { email: me.email, tel: me.phone, 'tel-national': me.phone, 'given-name': me.first, 'additional-name': me.middle, 'family-name': me.last, name: full,
    'street-address': me.address1, 'address-line1': me.address1, 'address-line2': me.address2, 'address-level2': me.city, 'address-level1': me.state, 'postal-code': me.zip };
  const STATES = 'AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|PR Puerto Rico'
    .split('|').map((s) => [s.slice(0, 2), s.slice(3)]);

  const labelOf = (el) => {
    const doc = el.ownerDocument, bits = [...(el.labels || [])].map((l) => l.textContent);
    for (const id of (el.getAttribute('aria-labelledby') || '').split(/\s+/)) if (id) bits.push(doc.getElementById(id)?.textContent);
    bits.push(el.getAttribute('aria-label'), el.placeholder);
    return bits.filter(Boolean).join(' ');
  };
  const valueFor = (el) => {
    const label = words(labelOf(el)), coded = words(`${el.name || ''} ${el.id || ''}`);
    if (NEVER.test(label) || NEVER.test(coded)) return '';
    const auto = (el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).pop();
    if (AUTO[auto]) return AUTO[auto];
    if (el.type === 'email') return me.email;
    if (el.type === 'tel' && !/ (zip|postal) /.test(label + coded)) return me.phone;
    // What the person reads beats what the code calls it.
    for (const s of [label, coded]) for (const [re, v] of RULES) if (re.test(s)) return v;
    return '';
  };
  const put = (el, v) => {
    if (el.tagName === 'SELECT') {
      const st = STATES.find((s) => s[0] === v), want = [v, st?.[1]].filter(Boolean).map((x) => x.toLowerCase());
      const o = [...el.options].find((o) => want.includes(o.value.trim().toLowerCase()) || want.includes(o.text.trim().toLowerCase()));
      if (!o) return false;
      v = o.value;
    }
    if (el.type === 'tel' || v === me.phone) {
      const d = v.replace(/\D/g, '').slice(-10);
      if (el.maxLength === 10) v = d;
    }
    // Set the value the way typing does, so React and similar pages notice.
    const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
    own?.set ? own.set.call(el, v) : (el.value = v);
    for (const t of ['input', 'change', 'blur']) el.dispatchEvent(new Event(t, { bubbles: true }));
    return !!el.value;
  };

  let filled = 0, left = 0;
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) visit(el.shadowRoot);
      if (el.tagName === 'IFRAME') { try { if (el.contentDocument) visit(el.contentDocument); } catch (e) { /* another site's frame */ } }
      if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.disabled || el.readOnly) continue;
      if (el.tagName === 'INPUT' && !/^(text|email|tel|number|search|)$/.test(el.type)) continue;
      if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
      if (el.tagName === 'SELECT' ? el.selectedIndex > 0 : el.value.trim()) continue;
      const v = valueFor(el);
      if (v && put(el, v)) { filled++; el.style.outline = '3px solid #2f55c8'; }
      else if (el.required || el.getAttribute('aria-required') === 'true') { left++; el.style.outline = '3px solid #ffc928'; }
    }
  };
  visit(document);

  document.getElementById('dibs-note')?.remove();
  const n = document.createElement('div');
  n.id = 'dibs-note';
  n.setAttribute('role', 'status');
  n.style.cssText = 'position:fixed;left:12px;right:12px;bottom:16px;z-index:2147483647;background:#1b2a5c;color:#fff;font:600 16px/1.4 system-ui,sans-serif;padding:14px 16px;border-radius:6px';
  n.textContent = filled ? `Filled ${filled} ${filled === 1 ? 'field' : 'fields'} (blue). ${left ? `${left} still need you (yellow). ` : ''}Check them, then answer the questions and sign it yourself.`
    : 'No contact fields found on this page. If the form has several pages, run this again on the next one.';
  n.onclick = () => n.remove();
  document.body.append(n);
  setTimeout(() => n.remove(), 15000);
  return { filled, left };
};
