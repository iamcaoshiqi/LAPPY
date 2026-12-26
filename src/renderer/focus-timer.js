function formatFocusClock(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/* Wall-clock deadlines keep focus time accurate across throttling and sleep. */
class FocusTimer {
  constructor(duration = 1500, saved = null) {
    this.duration = duration;
    this.seconds = duration;
    this.status = 'ready';
    this.deadline = null;
    if (saved && Number.isFinite(saved.duration) && saved.duration >= 60 && saved.duration <= 10800 &&
        Number.isFinite(saved.seconds) && saved.seconds >= 0 && saved.seconds <= saved.duration &&
        ['ready', 'running', 'paused', 'finished'].includes(saved.status) &&
        (saved.status !== 'running' || Number.isFinite(saved.deadline))) {
      this.duration = saved.duration;
      this.seconds = saved.seconds;
      this.status = saved.status;
      this.deadline = saved.deadline;
    }
  }
  remaining(now = Date.now()) {
    return this.status === 'running' ? Math.max(0, Math.ceil((this.deadline - now) / 1000)) : this.seconds;
  }
  // Both surfaces change digits at the same deadline-relative second.
  nextTick(now = Date.now()) {
    if (this.status !== 'running') return 1000;
    return Math.max(1, (this.deadline - now - 1) % 1000 + 1);
  }
  start(now = Date.now()) {
    if (this.status === 'running') return;
    if (this.status === 'finished') this.seconds = this.duration;
    this.deadline = now + this.seconds * 1000;
    this.status = 'running';
  }
  pause(now = Date.now()) {
    if (this.status !== 'running') return;
    this.seconds = this.remaining(now);
    this.status = 'paused';
    this.deadline = null;
  }
  finish(now = Date.now()) {
    if (this.status !== 'running' || this.remaining(now) > 0) return 0;
    this.seconds = 0;
    this.status = 'finished';
    this.deadline = null;
    return this.duration;
  }
  end(now = Date.now()) {
    const elapsed = this.status === 'finished' ? 0 : this.duration - this.remaining(now);
    this.seconds = this.duration;
    this.deadline = null;
    this.status = 'ready';
    return elapsed;
  }
}
if (typeof module !== 'undefined') module.exports = { FocusTimer };
