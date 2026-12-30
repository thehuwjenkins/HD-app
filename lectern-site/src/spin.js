// Drag, swipe, arrow keys or the slider turn the comfort monitor. Pictures load once it is nearly in view.
document.querySelectorAll('.spin').forEach(box => {
  const n = Number(box.dataset.frames), img = box.querySelector('img'), range = box.querySelector('input'), stage = box.querySelector('.turn');
  const src = i => box.dataset.src.replace('00.webp', String(i).padStart(2, '0') + '.webp');
  let at = 0, frames = [], from = null, timer = 0;
  const show = i => {
    at = ((Math.round(i) % n) + n) % n;
    if (frames[at] && frames[at].complete && frames[at].naturalWidth) img.src = frames[at].src;
    range.value = at;
  };
  const stop = () => { clearInterval(timer); timer = 0; };
  const load = async () => {
    frames = Array.from({length: n}, (_, i) => { const f = new Image(); f.src = src(i); return f; });
    await Promise.allSettled(frames.map(f => f.decode()));
    box.classList.add('ready');
    if (from !== null || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    // One slow turn to show that it moves, then it waits for the visitor.
    let left = n; timer = setInterval(() => { show(at + 1); if (!--left) stop(); }, 90);
  };
  const seen = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { seen.disconnect(); load(); } }, {rootMargin: '100px'});
  seen.observe(box);
  stage.addEventListener('pointerdown', e => { stop(); from = {x: e.clientX, at}; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', e => { if (from) show(from.at + (e.clientX - from.x) / stage.clientWidth * n * .8); });
  ['pointerup', 'pointercancel'].forEach(t => stage.addEventListener(t, () => { from = null; }));
  range.addEventListener('input', () => { stop(); show(Number(range.value)); });
});
