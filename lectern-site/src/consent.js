// Loads Google Analytics only after the visitor accepts. Included only when site.config.mjs has an analytics ID.
{
const KEY = 'cookie-choice', bar = document.getElementById('cookies');
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const load = () => {
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { dataLayer.push(arguments); };
  gtag('js', new Date()); gtag('config', SHOP.analytics);
  window.track = (name, data) => gtag('event', name, data);
  const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + SHOP.analytics; document.head.append(s);
};
const choose = v => { const was = read(); try { localStorage.setItem(KEY, v); } catch {} bar.hidden = true; if (v === 'yes' && was !== 'yes') load(); if (v === 'no' && was === 'yes') location.reload(); };
document.getElementById('cookieYes').addEventListener('click', () => choose('yes'));
document.getElementById('cookieNo').addEventListener('click', () => choose('no'));
document.getElementById('cookieSettings').addEventListener('click', () => { bar.hidden = false; });
if (read() === 'yes') load(); else bar.hidden = read() === 'no';
}
