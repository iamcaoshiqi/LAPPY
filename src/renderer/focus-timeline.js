/* A fixed playhead with a bounded, optically expanded window around the present. */
function getFocusTicks(duration, elapsed) {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  elapsed = Math.max(0, Math.min(duration, Number.isFinite(elapsed) ? elapsed : 0));
  const halfWindow = Math.min(duration / 2, 600);
  const step = duration >= 600 ? 30 : duration >= 120 ? 10 : 2;
  const majorStep = duration >= 600 ? 300 : duration >= 120 ? 60 : 10;
  const first = Math.ceil(Math.max(0, elapsed - halfWindow) / step) * step;
  const last = Math.min(duration, elapsed + halfWindow);
  const ticks = [];
  for (let seconds = first; seconds <= last; seconds += step) {
    const distance = (seconds - elapsed) / halfWindow;
    const focus = Math.exp(-4 * distance * distance);
    const major = seconds % majorStep === 0;
    ticks.push({
      seconds,
      position: Math.max(0, Math.min(100, 50 + 50 * Math.tanh(distance * 1.15) / Math.tanh(1.15))),
      height: (major ? 14 : 8) + 6 * focus,
      opacity: .18 + .82 * Math.sqrt(Math.max(0, 1 - Math.abs(distance))),
      label: major ? (duration < 120 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : String(seconds / 60).padStart(2, '0')) : '',
      past: seconds <= elapsed
    });
  }
  return ticks;
}

class FocusTimeline {
  constructor(element) {
    this.element = element;
    this.track = element.querySelector('.focus-ticks');
    this.view = element.closest('.view');
    this.ticks = new Map();
    this.timer = null;
    this.frame = 0;
    this.lastPaint = 0;
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.animate = now => {
      this.frame = 0;
      if (!this.canAnimate()) return;
      if (now - this.lastPaint >= 1000 / 30) {
        this.paint();
        this.lastPaint = now;
      }
      this.frame = requestAnimationFrame(this.animate);
    };
    const refresh = () => this.update(this.timer);
    document.addEventListener('visibilitychange', refresh);
    this.motion.addEventListener('change', refresh);
    this.viewObserver = new MutationObserver(refresh);
    this.viewObserver.observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  }

  canAnimate() {
    return this.timer?.status === 'running' && !this.element.hidden && !document.hidden &&
      this.view.classList.contains('view-active') && !this.motion.matches;
  }

  update(timer) {
    if (!timer) return;
    if (this.duration !== timer.duration) {
      this.track.replaceChildren();
      this.ticks.clear();
      this.duration = timer.duration;
    }
    this.timer = timer;
    if (!this.element.hidden) this.paint();
    if (this.canAnimate()) {
      if (!this.frame) this.frame = requestAnimationFrame(this.animate);
    } else if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }

  paint() {
    const remaining = this.timer.status === 'running'
      ? Math.max(0, (this.timer.deadline - Date.now()) / 1000)
      : this.timer.remaining();
    const ticks = getFocusTicks(this.timer.duration, this.timer.duration - remaining);
    const retained = new Set();
    for (const tick of ticks) {
      retained.add(tick.seconds);
      let node = this.ticks.get(tick.seconds);
      if (!node) {
        node = document.createElement('span');
        node.className = 'focus-tick';
        node.dataset.seconds = String(tick.seconds);
        if (tick.label) {
          const label = document.createElement('span');
          label.className = 'focus-tick-label';
          label.textContent = tick.label;
          node.append(label);
        }
        this.ticks.set(tick.seconds, node);
        this.track.append(node);
      }
      node.classList.toggle('is-past', tick.past);
      node.style.left = `${tick.position.toFixed(4)}%`;
      node.style.setProperty('--tick-height', `${tick.height.toFixed(2)}px`);
      node.style.opacity = tick.opacity.toFixed(3);
    }
    for (const [seconds, node] of this.ticks) {
      if (!retained.has(seconds)) {
        node.remove();
        this.ticks.delete(seconds);
      }
    }
  }
}

if (typeof module !== 'undefined') module.exports = { getFocusTicks, FocusTimeline };
