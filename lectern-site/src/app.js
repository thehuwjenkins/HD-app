{
const $ = id => document.getElementById(id);
const gbp = n => '£' + n.toLocaleString('en-GB');

// --- Lectern screens ---------------------------------------------------------
// Bends a flat 360 x 720 panel onto the lectern screen in a 1122 x 1402 photo.
// Corners: top left, top right, bottom right, bottom left. The photo may be cropped to fill its box.
const bend = (box, panel, corners) => {
  const photo = box.querySelector('img'), W = 360, H = 720;
  const place = () => {
    const bw = photo.clientWidth, bh = photo.clientHeight, s = Math.max(bw / 1122, bh / 1402);
    const [px, py] = getComputedStyle(photo).objectPosition.split(' ').map(v => parseFloat(v) / 100);
    const ox = (bw - 1122 * s) * px, oy = (bh - 1402 * s) * py;
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners.map(([x, y]) => [x * s + ox, y * s + oy]);
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
    const m = [(x1 - x0 + g * x1) / W, (y1 - y0 + g * y1) / W, 0, g / W, (x3 - x0 + h * x3) / H, (y3 - y0 + h * y3) / H, 0, h / H, 0, 0, 1, 0, x0, y0, 0, 1];
    panel.style.transform = `matrix3d(${m.join()})`;
  };
  const size = new ResizeObserver(place);
  size.observe(box);
};
bend($('live'), $('face'), [[532, 367], [806, 428], [803, 973], [519, 974]]);
bend($('stage'), $('screen'), [[354, 431], [672, 376], [683, 1089], [348, 1071]]);
const press = (all, on) => all.forEach(b => b.setAttribute('aria-pressed', on(b)));

// Main photo: switch between sample screens.
const picks = [...document.querySelectorAll('.picker button')], faces = [...$('face').children];
picks.forEach((b, i) => b.addEventListener('click', () => { press(picks, x => x === b); faces.forEach((f, j) => f.classList.toggle('on', i === j)); }));

// Points on the close-up photos, matched to the list beside each one.
document.querySelectorAll('.spots').forEach(box => {
  const items = [...box.querySelectorAll('.item')], dots = [...box.querySelectorAll('.dot')];
  const choose = p => { press(items, b => b.dataset.p === p); dots.forEach(d => d.classList.toggle('on', d.dataset.p === p)); };
  [...items, ...dots].forEach(b => b.addEventListener('click', () => choose(b.dataset.p)));
  choose(items[0].dataset.p);
});

// --- Try your event on the screen -------------------------------------------
const showText = () => {
  const t = $('tryText').value.trim(), longest = Math.max(1, ...t.split(/\s+/).map(w => w.length));
  $('shownText').textContent = t;
  $('shownText').style.fontSize = Math.max(22, Math.min(68, 480 / longest, 480 / Math.sqrt(t.length || 1))) + 'px';
};
$('tryText').addEventListener('input', showText);
$('tryLogo').addEventListener('change', () => {
  const f = $('tryLogo').files[0], img = $('shownLogo');
  if (img.src) URL.revokeObjectURL(img.src);
  img.hidden = !f;
  if (f) img.src = URL.createObjectURL(f); else img.removeAttribute('src');
});
$('shownLogo').addEventListener('error', () => { $('shownLogo').hidden = true; });
document.querySelectorAll('[name=bg]').forEach(r => r.addEventListener('change', () => {
  $('screen').style.background = r.value;
  $('screen').style.color = r.id === 'bgWhite' ? '#101116' : '#fff';
}));
showText();

// --- Order ------------------------------------------------------------------
const form = $('order');
const BASE = Number(form.dataset.base), HIRE = Number(form.dataset.hire);
const whole = (id, max) => Math.min(max, Math.max(1, Math.floor(Number($(id).value)) || 1));
const order = () => {
  const hire = $('modeHire').checked, custom = $('modeCustom').checked, qty = whole('qty', 50), days = whole('days', 60);
  if (hire) return {hire, qty, days, quote: 0, lines: [[`Lectern hire, ${days} day${days > 1 ? 's' : ''}`, gbp(HIRE * days)]], total: HIRE * days * qty};
  if (custom) return {custom, qty, quote: 0, lines: [['Custom build', "We'll quote"]]};
  const picked = [...form.querySelectorAll('.opts input:checked')];
  const each = picked.reduce((sum, i) => sum + Number(i.dataset.price || 0), BASE);
  return {hire, qty, quote: picked.filter(i => !i.dataset.price).length, total: each * qty,
    lines: [['Standard lectern', gbp(BASE)], ...picked.map(i => [i.dataset.name, i.dataset.price ? gbp(Number(i.dataset.price)) : "We'll quote"])]};
};
const row = (a, b) => { const li = document.createElement('li'); for (const t of [a, b]) { const s = document.createElement('span'); s.textContent = t; li.append(s); } return li; };
const sendLabel = o => o.custom ? 'Send idea' : o.hire ? 'Send hire request' : 'Send order';
const totalText = o => o.custom ? "We'll quote" : (o.hire || o.quote ? 'From ' : '') + gbp(o.total);
const update = () => {
  const o = order();
  $('buyOptions').hidden = o.hire || o.custom; $('customNote').hidden = !o.custom; $('hireNote').hidden = !o.hire; $('daysWrap').hidden = !o.hire;
  $('dateLabel').textContent = o.hire ? 'Event date' : 'Date needed, if you have one';
  $('date').required = !!o.hire;
  $('qtyLabel').textContent = o.custom ? 'How many' : 'How many lecterns';
  $('notesLabel').textContent = o.custom ? 'What do you need built?' : 'Anything else';
  $('notes').required = !!o.custom;
  $('send').textContent = sendLabel(o);
  $('lines').replaceChildren(...o.lines.map(l => row(...l)), ...(o.qty > 1 ? [row('Quantity', '× ' + o.qty)] : []));
  $('total').textContent = totalText(o);
  $('extra').textContent = o.custom ? 'We price custom builds from your description.' : 'Ex VAT. Delivery is quoted separately' + (o.quote ? `, and so ${o.quote > 1 ? `are ${o.quote} options` : 'is 1 option'}.` : '.');
};
form.addEventListener('input', e => {
  if (e.target.matches('[data-screen]:checked')) form.querySelectorAll('[data-screen]').forEach(i => { if (i !== e.target) i.checked = false; });
  e.target.removeAttribute('aria-invalid');
  update();
});
const toHire = () => { $('modeHire').checked = true; update(); };
document.querySelectorAll('[data-hire-link]').forEach(a => a.addEventListener('click', toHire));
update();
// Other pages link to #hire-form to open the form on the hire option.
if (location.hash === '#hire-form') toHire();
if (location.hash === '#custom-form') { $('modeCustom').checked = true; update(); }

const val = id => $(id).value.trim();
const describe = o => [
  o.custom ? 'CUSTOM BUILD ENQUIRY' : o.hire ? 'HIRE REQUEST' : 'ORDER TO BUY',
  ...o.lines.map(l => '- ' + l.join(': ')),
  'Quantity: ' + o.qty,
  !o.custom && `Estimated total: ${o.hire || o.quote ? 'from ' : ''}${gbp(o.total)} ex VAT, plus delivery${o.quote ? ' and options to quote' : ''}`,
  val('notes') && '\nNotes: ' + val('notes')
].filter(Boolean).join('\n');

const finish = (title, text, spec, mail) => {
  const box = $('done'), h = document.createElement('h2'), p = document.createElement('p'), pre = document.createElement('pre');
  h.textContent = title; p.textContent = text; pre.textContent = spec;
  box.replaceChildren(h, p, pre);
  if (mail) { const a = document.createElement('a'); a.className = 'btn dark'; a.href = mail; a.textContent = 'Email this order'; box.append(a); }
  form.hidden = true; box.hidden = false; box.focus({preventScroll: true}); box.scrollIntoView({block: 'center'});
};

form.addEventListener('input', e => e.target.removeAttribute('aria-invalid'));
form.addEventListener('submit', async e => {
  e.preventDefault();
  const bad = [...form.querySelectorAll('.details input, .details textarea')].filter(i => !i.closest('[hidden]') && !(i.checkValidity() && (!i.required || i.value.trim())));
  form.querySelectorAll('.details input, .details textarea').forEach(i => i.toggleAttribute('aria-invalid', false));
  if (bad.length) {
    bad.forEach(i => i.setAttribute('aria-invalid', 'true'));
    $('msg').textContent = 'Please check: ' + bad.map(i => i.labels[0].textContent.toLowerCase()).join(', ') + '.';
    bad[0].focus();
    return;
  }
  $('msg').textContent = '';
  const o = order(), spec = describe(o);
  const mail = `mailto:${SHOP.email}?subject=${encodeURIComponent(o.custom ? 'Custom build enquiry' : o.hire ? 'Lectern hire request' : 'Lectern order')}&body=${encodeURIComponent([spec, '', val('name'), val('company'), val('phone'), val('place'), val('date')].join('\n'))}`;
  if (!SHOP.endpoint) return finish('One more step: email this to us', "The form isn't sending online yet. Use the button to open an email with these details filled in, then press send.", spec, mail);
  $('send').disabled = true; $('send').textContent = 'Sending…';
  try {
    const r = await fetch(SHOP.endpoint, {method: 'POST', headers: {'content-type': 'application/json'}, signal: AbortSignal.timeout(20000), body: JSON.stringify({
      type: o.custom ? 'Custom digital build' : 'Digital lectern', name: val('name'), company: val('company'), email: val('email'), phone: val('phone'),
      venue: val('place'), date: val('date'), message: SHOP.name + ' website\n' + spec, page: location.host, website: val('website')})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw Object.assign(new Error(), {say: j.error});
    window.track?.(o.custom ? 'custom_enquiry' : o.hire ? 'hire_request' : 'lectern_order', {currency: 'GBP', value: o.total || 0});
    finish(o.custom ? 'Idea sent' : o.hire ? 'Hire request sent' : 'Order sent', o.custom ? `Thanks, ${val('name')}. We'll reply to ${val('email')} with questions or a price.` : `Thanks, ${val('name')}. We'll reply to ${val('email')} with a fixed price${o.hire ? '' : ' and build date'} for you to approve.`, spec);
  } catch (err) {
    const a = document.createElement('a'); a.href = mail; a.textContent = `email it to ${SHOP.email}`;
    $('msg').replaceChildren((err.say || "We couldn't confirm that your order was sent.") + ' You can try again, or ', a, '.');
  } finally { $('send').disabled = false; $('send').textContent = sendLabel(order()); }
});
}
