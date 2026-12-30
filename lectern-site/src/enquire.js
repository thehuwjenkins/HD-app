// Enquiry form. Goes to HQ like an order. If that fails, the visitor gets a ready-written email instead.
{
const f = document.getElementById('enquiry'), $q = n => f.elements[n], v = n => $q(n).value.trim();
const said = document.getElementById('enquirySaid'), btn = f.querySelector('button');
const link = (href, text) => Object.assign(document.createElement('a'), {href, textContent: text});
f.addEventListener('input', e => e.target.removeAttribute('aria-invalid'));
f.addEventListener('submit', async e => {
  e.preventDefault();
  const all = [...f.querySelectorAll('input,textarea,select')], bad = all.filter(i => !(i.checkValidity() && (!i.required || i.value.trim())));
  all.forEach(i => i.toggleAttribute('aria-invalid', false));
  if (bad.length) {
    bad.forEach(i => i.setAttribute('aria-invalid', 'true'));
    said.textContent = 'Please check: ' + bad.map(i => i.labels[0].textContent.toLowerCase()).join(', ') + '.';
    bad[0].focus(); return;
  }
  const mail = `mailto:${SHOP.email}?subject=${encodeURIComponent('Enquiry: ' + v('about'))}&body=${encodeURIComponent([v('message'), '', v('name'), v('company'), v('phone')].join('\n'))}`;
  if (!SHOP.endpoint) { said.replaceChildren("This form isn't sending online here. Please ", link(mail, `email it to ${SHOP.email}`), '.'); return; }
  said.textContent = ''; btn.disabled = true; btn.textContent = 'Sending…';
  try {
    const r = await fetch(SHOP.endpoint, {method: 'POST', headers: {'content-type': 'application/json'}, signal: AbortSignal.timeout(20000), body: JSON.stringify({
      type: v('about') === 'Digital lecterns' ? 'Digital lectern' : v('about') === 'Something else' ? 'Other' : 'Custom digital build',
      name: v('name'), company: v('company'), email: v('email'), phone: v('phone'),
      message: `${SHOP.name} website\nENQUIRY: ${v('about')}\n\n${v('message')}`, page: location.host + location.pathname, website: v('website')})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw Object.assign(new Error(), {say: j.error});
    window.track?.('enquiry', {});
    const h = document.createElement('h3'), p = document.createElement('p'), box = document.createElement('div');
    h.textContent = 'Enquiry sent'; p.textContent = `Thanks, ${v('name')}. We'll reply to ${v('email')}.`;
    box.className = 'sent'; box.tabIndex = -1; box.append(h, p); f.replaceWith(box); box.focus();
  } catch (err) {
    said.replaceChildren((err.say || "We couldn't confirm that your enquiry was sent.") + ' You can try again, or ', link(mail, `email it to ${SHOP.email}`), '.');
  } finally { btn.disabled = false; btn.textContent = 'Send enquiry'; }
});
}
