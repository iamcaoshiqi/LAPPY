const petClock = document.querySelector('#pet-clock');
const petToggle = document.querySelector('#pet-toggle');
const petEnd = document.querySelector('#pet-end');
const petProgress = document.querySelector('#pet-progress');
const petReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let petTimer;
let petTick;
let focusBounds;
let collapseTick;

document.documentElement.dataset.platform = window.desktopPet.platform;

// Keep AppKit behind the actual CSS boxes, including interrupted hover transitions.
// An idle clock needs no continuous animation loop or desktop capture.
if (params.get('glass') === 'native') {
  petFocus.classList.add('native-glass');
  const surfaces = [petFocus.querySelector('.pet-time'), petToggle, petEnd];
  let frame;
  function syncGlass() {
    frame = null;
    const opacity = Number(getComputedStyle(petFocus).opacity);
    const boxes = new Float64Array(15);
    surfaces.forEach((surface, i) => {
      const { x, y, width, height } = surface.getBoundingClientRect();
      boxes.set([x, y, width, height, opacity * getComputedStyle(surface).opacity], i * 5);
    });
    window.desktopPet.updatePetGlass(boxes);
    const moving = [petFocus, ...surfaces].some(el =>
      el.getAnimations().some(animation => animation.playState === 'running' && animation.effect.getComputedTiming().progress !== null));
    if (moving) requestSync();
  }
  function requestSync() {
    if (!frame) frame = requestAnimationFrame(syncGlass);
  }
  new ResizeObserver(requestSync).observe(petFocus);
  new MutationObserver(requestSync).observe(petFocus, {
    attributes: true, attributeFilter: ['style', 'class', 'hidden']
  });
  petFocus.addEventListener('animationstart', requestSync);
}

// Use the full animation's silhouette so the capsule doesn't bob with each frame.
function focusAnchor() {
  const layout = findAction(currentActionId)?.previewLayout;
  if (!layout) return getPetBodyBounds();
  const rect = petVideo.getBoundingClientRect();
  const scale = Math.min(rect.width / layout.videoWidth, rect.height / layout.videoHeight);
  return {
    left: rect.left + (rect.width - layout.videoWidth * scale) / 2 + layout.left * scale,
    top: rect.top + (rect.height - layout.videoHeight * scale) / 2 + layout.top * scale,
    width: layout.width * scale,
    height: layout.height * scale
  };
}

function getPetVisibleBounds() {
  return focusBounds || getPetBodyBounds();
}

function layoutPetFocus() {
  if (petVideo.readyState < 2) return;
  focusBounds = null;
  if (!petFocus.hidden) {
    const body = focusAnchor();
    const center = Math.round(body.left + body.width / 2);
    const bottom = Math.round(body.top - 10);
    petFocus.style.left = center + 'px';
    petFocus.style.top = bottom + 'px';
    // offsetLeft ignores the collapse transform. Keep the full row and hold ring on screen.
    const rowWidth = petEnd.offsetLeft + petEnd.offsetWidth || petFocus.offsetWidth;
    const halfWidth = Math.ceil(Math.max(rowWidth / 2 + 6, body.width / 2 + 1));
    const top = bottom - petFocus.offsetHeight - 6;
    focusBounds = {left: center - halfWidth, top, width: halfWidth * 2, height: Math.ceil(body.top + body.height - top)};
    if (!isDragging) window.desktopPet.keepPetVisible(focusBounds);
  }
  window.desktopPet.reportPetBounds(getPetVisibleBounds());
}

function hidePetFocus() {
  collapsePetFocus();
  petFocus.hidden = true;
  petFocus.classList.remove('finished');
  if (!isDragging) setMouseIgnored(true);
  layoutPetFocus();
}

function paintPetClock() {
  const seconds = petTimer.remaining();
  petClock.textContent = formatFocusClock(seconds);
  petProgress.setAttribute('stroke-dasharray', `${100 * (1 - seconds / petTimer.duration)} 100`);
  if (petTimer.status !== 'running') return;
  if (seconds > 0) petTick = setTimeout(paintPetClock, petTimer.nextTick());
  else window.desktopPet.controlFocus('expired');
}

const cancelPetHold = bindFocusHold(petEnd, {
  canHold: () => petFocus.classList.contains('expanded') && ['running', 'paused'].includes(petTimer?.status),
  onEnd: () => window.desktopPet.controlFocus('end')
});

window.desktopPet.onFocusState(saved => {
  const wasActive = petTimer?.status === 'running' || petTimer?.status === 'paused';
  if (saved?.status !== petTimer?.status || saved?.deadline !== petTimer?.deadline) cancelPetHold();
  petTimer = new FocusTimer(1500, saved);
  clearTimeout(petTick);
  if (petTimer.status === 'finished' && wasActive) {
    collapsePetFocus();
    petFocus.classList.add('finished');
    petClock.textContent = '专注完成，休息一下吧';
    petTick = setTimeout(hidePetFocus, 2850);
    if (currentActionId === 'relax') playInteractAction();
    return;
  }
  if (!['running', 'paused'].includes(petTimer.status)) {
    if (!petFocus.hidden) hidePetFocus();
    return;
  }
  const paused = petTimer.status === 'paused';
  petFocus.hidden = false;
  petFocus.classList.remove('finished');
  petFocus.classList.toggle('paused', paused);
  petToggle.title = paused ? '继续专注' : '暂停专注';
  petToggle.setAttribute('aria-label', petToggle.title);
  paintPetClock();
  layoutPetFocus();
});

petToggle.addEventListener('click', () => {
  window.desktopPet.controlFocus(petTimer.status === 'paused' ? 'resume' : 'pause');
});

function expandPetFocus() {
  clearTimeout(collapseTick);
  if (!petFocus.classList.contains('finished')) petFocus.classList.add('expanded');
}

function collapsePetFocus() {
  clearTimeout(collapseTick);
  cancelPetHold();
  petFocus.classList.remove('expanded');
}

function scheduleCollapse() {
  clearTimeout(collapseTick);
  collapseTick = setTimeout(() => {
    if (!petFocus.matches(':hover,:focus-within')) collapsePetFocus();
  }, 90);
}

petFocus.addEventListener('pointerenter', expandPetFocus);
petFocus.addEventListener('pointerleave', scheduleCollapse);
petFocus.addEventListener('focusin', expandPetFocus);
petFocus.addEventListener('focusout', scheduleCollapse);
petFocus.addEventListener('pointermove', event => {
  if (petReducedMotion.matches) return;
  const surface = event.target.closest('.pet-time,button');
  if (!surface) return;
  const rect = surface.getBoundingClientRect();
  const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  surface.style.setProperty('--shine-x', (14 + 72 * fraction) + '%');
});
petFocus.addEventListener('mousedown', event => event.preventDefault());
petFocus.addEventListener('keydown', event => {
  if (event.key === 'Escape') event.target.blur();
});
