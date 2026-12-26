// Home combines tap and hold on one button. The pet has a dedicated hold-only button.
function bindFocusHold(button, { canHold, onEnd, onTap }) {
  const trail = button.querySelector('.focus-hold-trail');
  const tip = button.querySelector('.focus-hold-tip');
  const timing = { duration: 900, fill: 'both' };
  let hold = null;
  let suppressClick = false;

  function cancel() {
    if (!hold) return;
    hold.arc.cancel();
    hold.light?.cancel();
    hold = null;
    button.classList.remove('holding');
  }

  function begin(id) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sweep = (from, to) => ({
      strokeDashoffset: [from, from, to, to],
      offset: [0, .09, .97, 1]
    });
    // Use the animation itself as the clock so the ring closes before we end.
    const arc = trail.animate(sweep("100px", "0px"), timing);
    const light = reduced ? null : tip.animate(sweep("0px", "-100px"), timing);
    hold = { id, arc, light, started: performance.now() };
    button.classList.add('holding');
    arc.onfinish = () => {
      if (hold?.arc !== arc) return;
      cancel();
      if (!document.hidden && canHold()) onEnd();
    };
  }

  button.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || hold) return;
    suppressClick = canHold();
    if (!suppressClick) return;
    button.setPointerCapture(event.pointerId);
    begin(event.pointerId);
  });
  button.addEventListener('pointermove', event => {
    if (hold?.id !== event.pointerId) return;
    const rect = button.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) {
      cancel();
      button.releasePointerCapture(event.pointerId);
    }
  });
  button.addEventListener('pointerup', event => {
    if (hold?.id !== event.pointerId) return;
    suppressClick = performance.now() - hold.started >= 300;
    cancel();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, event => {
      if (hold?.id === event.pointerId) cancel();
    });
  }
  if (onTap) {
    // A canceled or completed press must not toggle the timer on release.
    button.addEventListener('click', event => {
      if (!event.detail || !suppressClick) onTap();
    });
  } else {
    button.addEventListener('keydown', event => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat && !hold && canHold()) begin(event.key);
    });
    button.addEventListener('keyup', event => {
      if (hold?.id === event.key) cancel();
    });
  }
  button.addEventListener('blur', cancel);
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', cancel);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') cancel(); });
  return cancel;
}
