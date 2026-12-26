document.documentElement.dataset.platform = window.desktopPet.platform;
const appearanceQuery = matchMedia('(prefers-color-scheme: dark)');
const appearanceKey = 'desktop-lappland:appearance';
let appearance = localStorage.getItem(appearanceKey) || 'system';
const homeOperatorKey = 'desktop-lappland:home-operator';
let homeOperatorId = localStorage.getItem(homeOperatorKey);
const homeQuickChoicesKey = 'desktop-lappland:home-quick-choices';
let homeQuickChoices = loadJson(homeQuickChoicesKey, null);
let feedbackTimeout;
const focusSaved = loadJson('desktop-lappland:focus', {});
let focusTimer = new FocusTimer(1500, focusSaved.timer);
let focusTotals = focusSaved.totals || {};
let focusGoal = Number(focusSaved.goal) || 3;
const homeFocusTimeline = new FocusTimeline(document.querySelector('#focus-timeline'));
const pageFocusTimeline = new FocusTimeline(document.querySelector('#focus-page-timeline'));
const focusDurationPicker = new FocusDurationPicker(
  document.querySelector('#focus-duration'), document.querySelector('#focus-duration-presets'), {
    onChange: setFocusDuration,
    onPreview: minutes => {
      if (focusTimer.status === 'ready') document.querySelector('#focus-page-clock').textContent = String(Number(minutes.toFixed(2)));
    }
  }
);

const themeControl = document.querySelector('.theme-control');
const themeItems = [...themeControl.querySelectorAll('[data-theme-choice]')];
let pendingAppearanceSave;
themeControl.addEventListener('keydown', event => {
  const index = themeItems.indexOf(event.target);
  if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
  let next;
  switch (event.key) {
    case 'ArrowRight': case 'ArrowDown': next = (index + 1) % themeItems.length; break;
    case 'ArrowLeft': case 'ArrowUp': next = (index + themeItems.length - 1) % themeItems.length; break;
    case 'Home': next = 0; break;
    case 'End': next = themeItems.length - 1; break;
    default: return;
  }
  event.preventDefault();
  themeItems[next].focus({preventScroll:true});
  themeItems[next].click();
});

function resolvedAppearance(choice) {
  return choice === 'system' ? (appearanceQuery.matches ? 'dark' : 'light') : choice;
}

function applyAppearance() {
  document.documentElement.dataset.appearance = resolvedAppearance(appearance);
  for (const item of themeItems) {
    const selected = item.dataset.themeChoice === appearance;
    item.setAttribute('aria-checked', String(selected));
    item.tabIndex = selected ? 0 : -1;
  }
  document.querySelectorAll('.appearance-options [data-theme-choice]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === appearance));
  });
}
async function chooseAppearance(next) {
  themeControl.classList.toggle('crossing-eclipse', appearance !== 'system' && next !== 'system');
  appearance = next;
  localStorage.setItem(appearanceKey, appearance);
  applyAppearance();
  const save = window.desktopPet.setPreferences({appearance});
  pendingAppearanceSave = save;
  try {
    const preferences = await save;
    if (pendingAppearanceSave === save && next === 'system') {
      document.documentElement.dataset.appearance = preferences.resolvedAppearance;
    }
  }
  catch { if (pendingAppearanceSave === save) workbenchFeedback('外观偏好保存失败，请重试。'); }
  finally { if (pendingAppearanceSave === save) pendingAppearanceSave = null; }
}
document.querySelectorAll('[data-theme-choice]').forEach(button => button.addEventListener('click', event => {
  const next = button.dataset.themeChoice;
  if (next === appearance) return;
  const current = document.documentElement.dataset.appearance;
  const reveal = event.detail && themeControl.contains(button) && document.startViewTransition &&
    matchMedia('(prefers-reduced-motion: no-preference)').matches && next !== current;
  if (reveal) {
    const transition = document.startViewTransition({
      types:['daylight'],
      update:async () => {
        // Electron overrides prefers-color-scheme until the manual theme is cleared.
        const save = chooseAppearance(next);
        if (next === 'system') await save;
        const palette = document.documentElement.dataset.appearance;
        if (palette === current) {
          // Skipping a same-color transition rejects ready by design.
          transition.ready.catch(() => {});
          transition.skipTransition();
          return;
        }
        transition.types.add('to-' + palette);
      }
    });
  } else {
    chooseAppearance(next);
  }
}));
appearanceQuery.addEventListener('change', applyAppearance);
applyAppearance();
function syncPreferences(preferences) {
  document.querySelector('#settings-top').checked = preferences.petAlwaysOnTop;
  // Older broadcasts can arrive while the next selection is already animating.
  if (pendingAppearanceSave && preferences.appearance !== appearance) return;
  appearance = preferences.appearance;
  localStorage.setItem(appearanceKey, appearance);
  applyAppearance();
}
window.desktopPet.onPreferences(syncPreferences);
window.desktopPet.getPreferences().then(async preferences => {
  const previous = localStorage.getItem(appearanceKey);
  if (!preferences.hasSavedPreferences && ['system','light','dark'].includes(previous)) {
    preferences = await window.desktopPet.setPreferences({appearance:previous});
  }
  syncPreferences(preferences);
}).catch(() => workbenchFeedback('无法读取外观偏好。'));
document.querySelector('#settings-top').addEventListener('change', async event => {
  try { await window.desktopPet.setPreferences({petAlwaysOnTop:event.target.checked}); }
  catch { event.target.checked = !event.target.checked; workbenchFeedback('置顶设置保存失败，请重试。'); }
});

const sidebarToggle = document.querySelector('#sidebar-toggle');
document.querySelector('#main-navigation').addEventListener('pointermove', () => {
  if (document.body.dataset.input === 'keyboard') document.body.dataset.input = 'pointer';
});
if (window.desktopPet.platform === 'darwin') {
  const settings = document.createElement('script');
  settings.src = '../macos/settings.js';
  document.head.append(settings);
  document.addEventListener('visibilitychange', () => {
    // macOS can restore focus to the first button when the panel reopens.
    if (document.hidden && document.body.dataset.input === 'keyboard') {
      delete document.body.dataset.input;
    }
  });
}
function applySidebar(collapsed) {
  document.body.classList.toggle('sidebar-collapsed', collapsed);
  document.querySelector('#settings-sidebar').checked = collapsed;
  sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
  sidebarToggle.setAttribute('aria-label', collapsed ? '展开侧栏' : '收起侧栏');
  document.querySelectorAll('.nav-item').forEach(button => button.setAttribute('aria-label', button.textContent.trim()));
}
applySidebar(localStorage.getItem('desktop-lappland:sidebar-collapsed') === 'true');
// Restore the saved layout before enabling transitions on user interactions.
requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('sidebar-ready')));
sidebarToggle.addEventListener('click', () => {
  const collapsed = !document.body.classList.contains('sidebar-collapsed');
  applySidebar(collapsed);
  localStorage.setItem('desktop-lappland:sidebar-collapsed', String(collapsed));
});

document.querySelector('#settings-sidebar').addEventListener('change', event => {
  applySidebar(event.target.checked);
  localStorage.setItem('desktop-lappland:sidebar-collapsed', String(event.target.checked));
});

function workbenchFeedback(message) {
  const feedback = document.querySelector('#workbench-feedback');
  feedback.textContent = message;
  feedback.hidden = false;
  clearTimeout(feedbackTimeout);
  feedbackTimeout = setTimeout(() => { feedback.hidden = true; }, 2000);
}
function homeOperator() {
  return resolveHomeOperator(operators, homeOperatorId);
}
let collapsedReminderDay;
const reminderHeading = document.querySelector('#home-reminder-toggle');
const reminderLabel = reminderHeading.querySelector('span');
reminderHeading.addEventListener('click', () => {
  if (reminderHeading.dataset.empty) {
    setActiveView('reminders');
    return;
  }
  collapsedReminderDay = collapsedReminderDay === homeReminderDay ? null : homeReminderDay;
  renderWorkbenchReminders();
  reminderHeading.focus({preventScroll:true});
});
new ResizeObserver(() => renderWorkbenchReminders()).observe(document.querySelector('.home-top'));
let homeReminderDay = formatDateValue(new Date());
const homeCompletedIds = new Set();
let homeReminderRun = 0;
let homeFallAnimations = [];
const homeReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function resetHomeReminderSession() {
  homeReminderRun++;
  for (const animation of homeFallAnimations) animation.cancel();
  homeFallAnimations = [];
  homeCompletedIds.clear();
  homeReminderDay = formatDateValue(new Date());
  if (homeReminderDay !== collapsedReminderDay) collapsedReminderDay = null;
  const container = document.querySelector('#home-reminders');
  container.classList.remove('is-celebrating');
  container.style.height = '';
  container.querySelectorAll('.is-falling').forEach(row => row.classList.remove('is-falling'));
}
async function finishHomeReminders(animate) {
  const container = document.querySelector('#home-reminders');
  const run = ++homeReminderRun;
  const restoreFocus = container.contains(document.activeElement);
  if (animate && !homeReducedMotion.matches && !document.hidden) {
    const bounds = container.getBoundingClientRect();
    container.style.height = `${Math.ceil(bounds.height)}px`;
    container.classList.add('is-celebrating');
    const rows = [...container.querySelectorAll('.today-row')];
    rows.forEach(row => { row.querySelector('button').disabled = true; });
    homeFallAnimations = rows.filter(row => {
      const rect = row.getBoundingClientRect();
      return rect.bottom > bounds.top && rect.top < bounds.bottom;
    }).map((row, index) => {
      row.classList.add('is-falling');
      const distance = bounds.bottom - row.getBoundingClientRect().top + 42;
      const direction = index % 2 ? 1 : -1;
      return row.animate([
        {transform:'translate(0, 0) rotate(0)',opacity:1},
        {transform:`translate(0, -3px) rotate(${direction * 2}deg)`,opacity:1,offset:.16},
        {transform:`translate(${direction * 10}px, ${distance}px) rotate(${direction * 12}deg)`,opacity:0}
      ],{duration:560,delay:180 + index * 45,easing:'cubic-bezier(.4, 0, .85, .45)',fill:'forwards'});
    });
    await Promise.all(homeFallAnimations.map(animation => animation.finished.catch(() => {})));
  }
  if (run !== homeReminderRun) return;
  resetHomeReminderSession();
  renderWorkbenchReminders();
  document.querySelector('#home-reminder-status').textContent = '今日提醒已全部完成';
  if (restoreFocus && document.body.dataset.view === 'home' && (document.activeElement === document.body || container.contains(document.activeElement))) reminderHeading.focus({preventScroll:true});
}
function renderWorkbenchReminders() {
  const now = new Date();
  if (homeReminderDay !== formatDateValue(now)) resetHomeReminderSession();
  const summary = ReminderModel.todaySummary(reminders, now);
  const container = document.querySelector('#home-reminders');
  if (homeFallAnimations.length) {
    if (summary.allCompleted) return;
    resetHomeReminderSession();
  }
  const visible = summary.items.filter(item => !hideExpiredToggle.checked || !getReminderMeta(item, now).expired);
  const pending = visible.filter(item => !ReminderModel.isCompleted(item, now));
  const finishing = summary.allCompleted && homeCompletedIds.size > 0;
  const canExpand = pending.length > 0 || finishing;
  const expanded = canExpand && collapsedReminderDay !== homeReminderDay;
  const available = document.querySelector('.home-top').clientHeight;
  const limit = Math.min(3, Math.max(1, Math.floor((available - 110) / 46)));
  // Keep checked rows for undo only when they don't crowd out pending tasks.
  const retained = visible.filter(item => homeCompletedIds.has(item.id) && ReminderModel.isCompleted(item, now));
  const rows = pending.slice(0,limit).concat(retained.slice(0,Math.max(0,limit-pending.length)));
  const list = expanded ? visible.filter(item => rows.includes(item)) : [];
  const label = canExpand ? expanded ? '今日提醒' : `今日提醒 · 还剩 ${summary.pendingCount} 项`
    : summary.allCompleted ? '今日提醒已全部完成' : summary.pendingCount ? '其余到期提醒已隐藏' : '今日暂无提醒';
  if (reminderLabel.textContent !== label) reminderLabel.textContent = label;
  if (canExpand) delete reminderHeading.dataset.empty;
  else reminderHeading.dataset.empty = 'true';
  reminderHeading.setAttribute('aria-expanded', String(expanded));
  document.querySelector('#home-all-reminders').hidden = !expanded && !(summary.pendingCount && !pending.length);
  container.hidden = !expanded;
  const focusedId = container.contains(document.activeElement) ? document.activeElement.closest('[data-reminder-id]')?.dataset.reminderId : null;
  const existing = new Map([...container.querySelectorAll('.today-row')].map(row => [row.dataset.reminderId,row]));
  for (const [id,row] of existing) if (!list.some(item => item.id === id)) row.remove();
  for (const [index,reminder] of list.entries()) {
    let row = existing.get(reminder.id);
    if (!row) {
      row = document.createElement('div');
      row.className = 'today-row';
      row.dataset.reminderId = reminder.id;
      row.setAttribute('role','listitem');
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'today-toggle';
      const box = document.createElement('span');
      box.className = 'reminder-check-box';
      box.append(createReminderIcon('completed'));
      toggle.append(box);
      toggle.addEventListener('click', async event => {
        if (reminderSavePending || homeFallAnimations.length) return;
        const run = homeReminderRun;
        const day = homeReminderDay;
        const wasRetained = homeCompletedIds.has(reminder.id);
        homeCompletedIds.add(reminder.id);
        const saved = await setReminderCompleted(reminder.id);
        if (run !== homeReminderRun || day !== formatDateValue(new Date()) || document.body.dataset.view !== 'home') return;
        if (!saved) {
          if (!wasRetained) homeCompletedIds.delete(reminder.id);
          renderWorkbenchReminders();
          return;
        }
        if (ReminderModel.todaySummary(reminders).allCompleted) {
          finishHomeReminders(event.detail > 0);
        } else {
          const item = reminders.find(item => item.id === reminder.id);
          if (!item) return;
          document.querySelector('#home-reminder-status').textContent = `${ReminderModel.isCompleted(item) ? '已完成' : '已恢复'}：${item.content}`;
        }
      });
      const detail = document.createElement('div');
      detail.className = 'today-copy';
      detail.append(document.createElement('strong'),document.createElement('time'));
      row.append(toggle, detail);
    }
    const done = ReminderModel.isCompleted(reminder, now);
    row.classList.toggle('done',done);
    const toggle = row.querySelector('button');
    toggle.disabled = reminderSavePending;
    toggle.setAttribute('aria-label',`${done ? '恢复' : '完成'} ${reminder.content}`);
    toggle.setAttribute('aria-pressed',String(done));
    row.querySelector('strong').textContent = reminder.content;
    const time = row.querySelector('time');
    time.dateTime = `${homeReminderDay}T${reminder.time}`;
    time.textContent = reminder.time;
    row.title = `${reminder.content} · ${reminder.time}${reminder.daily ? ' · 每天' : ''}${!done && getReminderMeta(reminder,now).expired ? ' · 已到期' : ''}`;
    // Keep the focused DOM node and its check transition across save broadcasts.
    if (container.children[index] !== row) container.insertBefore(row,container.children[index] || null);
  }
  if (focusedId && !list.some(item => item.id === focusedId)) reminderHeading.focus({preventScroll:true});
}
document.addEventListener('visibilitychange', () => {
  // Invalidate the originating click even when its save has not resolved yet.
  if (document.hidden) { resetHomeReminderSession();renderWorkbenchReminders(); }
});
homeReducedMotion.addEventListener('change', () => {
  if (homeReducedMotion.matches && homeFallAnimations.length) { resetHomeReminderSession();renderWorkbenchReminders(); }
});
let applyingPetId = null;
function syncHomePetState(previewId, appliedId) {
  const buttons = [...document.querySelectorAll('.home-portrait')];
  const previous = buttons.find(button => button.hasAttribute('aria-current'));
  const current = buttons.find(button => button.dataset.operatorId === appliedId && button.getAttribute('aria-checked') === 'true')
    || buttons.find(button => button.dataset.operatorId === appliedId);
  // Measure the names before switching, including the height difference for skins.
  if (previous && previous !== current) {
    previous.classList.remove('pet-confirmed', 'pet-switched');
    if (current && document.body.dataset.view === 'home' && !homeReducedMotion.matches) {
      const from = previous.querySelector('.home-portrait-label').getBoundingClientRect();
      const to = current.querySelector('.home-portrait-label').getBoundingClientRect();
      const dx = from.x + from.width / 2 - to.x - to.width / 2;
      current.style.setProperty('--pet-start', `${dx}px ${from.y - to.y}px`);
      current.classList.add('pet-confirmed', 'pet-switched');
    }
  }
  for (const button of buttons) {
    if (button === current) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
    button.setAttribute('aria-label', button.dataset.label + (button === current ? '，当前桌宠' : ''));
  }
  // Rebuilding the strip to preview another operator should not replay the blink.
  if (current && appliedId === applyingPetId) current.classList.add('pet-confirmed');
  const apply = document.querySelector('#home-show-pet');
  const applied = previewId && previewId === appliedId;
  apply.disabled = !previewId || applied || !!applyingPetId;
  apply.classList.toggle('applied', !!applied);
  apply.textContent = applied ? '✓ 当前桌宠' : applyingPetId === previewId ? '正在设置…' : '设为桌宠';
  syncDetailPetState();
}

function renderHomeScene(operator) {
  ArtworkLayout.renderArtwork(document.querySelector('.home-art'), operator);
  const notice = document.querySelector('#home-resource-notice');
  notice.textContent = operator.resourceNotice;
  notice.hidden = !operator.resourceNotice;
  document.querySelector('#home-name').textContent = getAvatarTitle(operator);
  const skin = document.querySelector('#home-skin');
  skin.textContent = operator.avatarSubtitle || '';
  skin.hidden = !skin.textContent;
  document.querySelector('#home-name').classList.toggle('long', getAvatarTitle(operator).length > 5);
  renderEnglishName(document.querySelector('#home-english'), operator);
  document.querySelector('#home-quote').textContent = operator.introduction || '';
}

function renderWorkbench() {
  const hour = new Date().getHours();
  document.querySelector('#home-greeting').textContent = hour < 12 ? '早上好，' : hour < 18 ? '下午好，' : '晚上好，';
  if (!operators.length) return;
  const savedOperator = homeOperatorId ? homeOperator() : null;
  homeQuickChoices = updateHomeQuickChoices(operators, savedOperator?.id, homeQuickChoices);
  homeOperatorId = homeQuickChoices.slots[homeQuickChoices.activeSlot];
  const operator = homeOperator();
  if (!operator) return;
  homeOperatorId = operator.id;
  localStorage.setItem(homeOperatorKey, homeOperatorId);
  renderHomeScene(operator);
  const portraits = document.querySelector('#home-portraits');
  portraits.replaceChildren();
  localStorage.setItem(homeQuickChoicesKey, JSON.stringify(homeQuickChoices));
  const choices = homeQuickChoices.slots.map(id => operators.find(item => item.id === id));
  const labelUnits = choices.reduce((sum, item) =>
    sum + Math.max(getAvatarTitle(item).length, item.avatarSubtitle?.length || 0), 0);
  portraits.style.setProperty('--label-units', labelUnits);
  for (const [index, item] of choices.entries()) {
    const selected = index === homeQuickChoices.activeSlot;
    const button = document.createElement('button');
    button.className = 'home-portrait';
    button.dataset.operatorId = item.id;
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(selected));
    button.dataset.label = [getAvatarTitle(item), item.avatarSubtitle].filter(Boolean).join(' · ');
    button.tabIndex = selected ? 0 : -1;
    const label = document.createElement('span');
    label.className = 'home-portrait-label';
    label.innerHTML = `<svg class="home-pet-ears" aria-hidden="true" viewBox="0 0 20 20" fill="currentColor">
      <path d="M2 9 2.6 2.9Q2.7 1.5 4 2.5L7.9 5.4Q10 4.9 12.1 5.4L16 2.5Q17.3 1.5 17.4 2.9L18 9C20 15 15 18 10 18S0 15 2 9Z"/>
      <g fill="var(--wb-bg)"><rect x="5.6" y="9" width="2" height="4" rx="1"/><rect x="12.4" y="9" width="2" height="4" rx="1"/></g>
    </svg>`;
    label.append(getAvatarTitle(item));
    button.append(label);
    if (item.avatarSubtitle) {
      const skin = document.createElement('small');
      skin.className = 'home-portrait-skin';
      skin.textContent = item.avatarSubtitle;
      button.append(skin);
    }
    button.addEventListener('click', () => {
      homeQuickChoices.activeSlot = index;
      homeOperatorId = item.id;
      renderWorkbench();
      document.querySelector('.home-portrait[aria-checked="true"]').focus();
    });
    portraits.append(button);
  }
  document.querySelector('#home-browse').disabled = !choices.length;
  syncHomePetState(homeOperatorId, appliedOperatorId);
  renderWorkbenchReminders();
}
const homePicker = document.querySelector('#home-picker');
const homePickerSearch = document.querySelector('#home-picker-search');
const homePickerOptions = document.querySelector('#home-picker-options');
const homePickerClose = document.querySelector('#home-picker-close');
const dockZone = document.querySelector('.home-dock-zone');
const autoHideDock = document.querySelector('#settings-dock-auto-hide');
const dockPreference = 'desktop-lappland:dock-auto-hide';
autoHideDock.checked = localStorage.getItem(dockPreference) === 'true';
dockZone.classList.toggle('auto-hide', autoHideDock.checked);
autoHideDock.addEventListener('change', () => {
  dockZone.classList.remove('pointer-near');
  dockZone.classList.toggle('auto-hide', autoHideDock.checked);
  localStorage.setItem(dockPreference, String(autoHideDock.checked));
});
let dockHideTimeout;
function scheduleDockHide() {
  clearTimeout(dockHideTimeout);
  if (!autoHideDock.checked || homePicker.open || dockZone.matches(':hover')) return;
  dockHideTimeout = setTimeout(() => dockZone.classList.remove('pointer-near'), 450);
}
dockZone.addEventListener('pointerenter', () => {
  if (!autoHideDock.checked) return;
  clearTimeout(dockHideTimeout);
  dockZone.classList.add('pointer-near');
});
dockZone.addEventListener('pointerleave', scheduleDockHide);

function updatePickerEdges() {
  const { scrollLeft, scrollWidth, clientWidth } = homePickerOptions;
  homePickerOptions.classList.toggle('more-left', scrollLeft > 1);
  homePickerOptions.classList.toggle('more-right', scrollLeft + clientWidth < scrollWidth - 1);
}
homePickerOptions.addEventListener('scroll', updatePickerEdges);
new ResizeObserver(updatePickerEdges).observe(homePickerOptions);

// Let Chromium handle horizontal trackpad momentum and snapping. Translate
// vertical wheel ticks into columns, retaining the destination during a glide.
let wheelTarget = 0;
let lastWheelTime = -Infinity;
homePickerOptions.addEventListener('wheel', event => {
  const row = homePickerOptions;
  const limit = row.scrollWidth - row.clientWidth;
  if (event.ctrlKey || limit <= 1) return;
  const horizontal = Math.abs(event.deltaX) >= Math.abs(event.deltaY);
  const delta = horizontal ? event.deltaX : event.deltaY;
  if (!delta) return;
  const fresh = event.timeStamp - lastWheelTime > 180;
  lastWheelTime = event.timeStamp;
  if (fresh && !homeReducedMotion.matches &&
      (delta < 0 ? row.scrollLeft <= 1 : row.scrollLeft >= limit - 1)) {
    row.animate([{translate:'0'}, {translate:Math.sign(delta) * -5 + 'px'}, {translate:'0'}],
      {duration:200, easing:'ease-out'});
  }
  if (horizontal) {
    wheelTarget = row.scrollLeft;
    return;
  }
  event.preventDefault();
  const step = row.firstElementChild.getBoundingClientRect().width;
  const pixels = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? delta : Math.sign(delta) * step;
  if (fresh) wheelTarget = row.scrollLeft;
  const distance = fresh && Math.abs(pixels) < step ? Math.sign(delta) * step : pixels;
  wheelTarget = Math.max(0, Math.min(limit, wheelTarget + distance));
  row.scrollTo({left:Math.round(wheelTarget / step) * step, behavior:homeReducedMotion.matches ? 'instant' : 'smooth'});
}, {passive:false});

// Only a confirmed click changes homeOperatorId or the saved quick slots.
let pickerPreview;
let pickerHoverTimer;
function clearPickerPreview({ restore = true } = {}) {
  clearTimeout(pickerHoverTimer);
  if (!pickerPreview) return;
  const { button, video } = pickerPreview;
  pickerPreview = null;
  button.classList.remove('previewing');
  if (video) {
    video.pause();
    video.remove();
  }
  if (restore) renderHomeScene(homeOperator());
}

function previewPickerChoice(button) {
  clearTimeout(pickerHoverTimer);
  if (pickerPreview?.button === button) return;
  pickerHoverTimer = setTimeout(() => {
    if (!homePicker.open || !button.isConnected) return;
    const operator = operators.find(item => item.id === button.dataset.operatorId);
    const idle = operator.actions.find(item => item.id === 'relax');
    const frame = button.querySelector('.picker-sprite');
    clearPickerPreview({ restore:false });
    pickerPreview = { button };
    button.classList.add('previewing');
    renderHomeScene(operator);
    const action = operator.actions.find(item => item.id === 'interact');
    if (homeReducedMotion.matches || !action || !idle.previewLayout) return;
    const video = document.createElement('video');
    pickerPreview.video = video;
    video.muted = true;
    video.playsInline = true;
    // Use the idle crop for both frames so the feet stay on the glass edge.
    positionActionVideo(video, idle.previewLayout);
    video.onplaying = () => video.classList.add('playing');
    video.onended = video.onerror = () => video.remove();
    video.src = action.src;
    frame.append(video);
    video.play().catch(() => video.remove());
  }, 140);
}

function createPickerActor(button, operator) {
  const idle = operator.actions.find(item => item.id === 'relax');
  const stage = document.createElement('span');
  stage.className = 'picker-stage';
  stage.setAttribute('aria-hidden', 'true');
  const frame = document.createElement('span');
  frame.className = 'picker-sprite';
  const crop = idle.previewLayout;
  if (crop) frame.style.setProperty('--sprite-ratio', crop.width / crop.height);
  const img = document.createElement('img');
  img.src = idle.previewSrc;
  img.alt = '';
  img.draggable = false;
  frame.append(img);
  stage.append(frame);
  button.append(stage);
  button.dataset.operatorId = operator.id;
  const preview = () => previewPickerChoice(button);
  button.addEventListener('pointerenter', preview);
  button.addEventListener('pointerleave', event => {
    if (!event.relatedTarget?.closest?.('.home-picker-choice')) clearPickerPreview();
  });
  button.addEventListener('focus', () => { if (button.matches(':focus-visible')) preview(); });
  button.addEventListener('blur', clearPickerPreview);
}

homePickerOptions.addEventListener('scroll', clearPickerPreview);
homePickerOptions.addEventListener('scrollend', () => {
  const target = homePickerOptions.querySelector('.home-picker-choice:focus-visible, .home-picker-choice:hover');
  if (target && homePicker.open) previewPickerChoice(target);
});
window.addEventListener('blur', clearPickerPreview);

function renderHomePicker() {
  clearPickerPreview();
  const keyword = normalizeOperatorSearch(homePickerSearch.value.trim());
  const matches = operators.filter(operator => matchesOperatorSearch(operator, keyword));
  const options = homePickerOptions;
  options.replaceChildren();
  for (const operator of matches) {
    const button = document.createElement('button');
    button.className = 'home-picker-choice';
    button.setAttribute('aria-pressed', String(operator.id === homeOperatorId));
    createPickerActor(button, operator);
    const label = document.createElement('span');
    label.textContent = getAvatarTitle(operator);
    button.append(label);
    if (operator.avatarSubtitle) {
      const skin = document.createElement('small');
      skin.textContent = operator.avatarSubtitle;
      button.append(skin);
    }
    button.addEventListener('click', () => {
      clearPickerPreview({ restore:false });
      homeOperatorId = operator.id;
      renderWorkbench();
      homePicker.close('selected');
    });
    options.append(button);
  }
  if (!matches.length) {
    const empty = document.createElement('p');
    empty.className = 'home-picker-empty';
    empty.textContent = '没有找到这位干员';
    options.append(empty);
  }
  lastWheelTime = -Infinity;
  options.scrollTo({left:0, behavior:'instant'});
  updatePickerEdges();
  homePickerClose.setAttribute('aria-label', homePickerSearch.value ? '清空搜索' : '关闭');
  document.querySelector('#home-picker-status').textContent = `找到 ${matches.length} 位干员`;
}
document.querySelector('#home-browse').addEventListener('click', () => {
  const active = document.querySelector('.home-portrait[aria-checked=true]');
  if (!active) return;
  document.querySelector('#home-picker-title').textContent = '替换 ' + active.dataset.label;
  homePickerSearch.value = '';
  homePicker.returnValue = '';
  homePicker.showModal();
  renderHomePicker();
  clearTimeout(dockHideTimeout);
  document.querySelector('#home-browse').setAttribute('aria-expanded', 'true');
  homePickerSearch.focus();
});
homePickerSearch.addEventListener('input', renderHomePicker);
// Search inputs otherwise consume the first Escape to clear their query.
homePicker.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  homePicker.close();
});
homePickerClose.addEventListener('click', () => {
  if (!homePickerSearch.value) return homePicker.close();
  homePickerSearch.value = '';
  renderHomePicker();
  homePickerSearch.focus();
});
homePicker.addEventListener('close', () => {
  clearPickerPreview();
  const browse = document.querySelector('#home-browse');
  browse.setAttribute('aria-expanded', 'false');
  const target = homePicker.returnValue === 'selected'
    ? document.querySelector('.home-portrait[aria-checked="true"]') : browse;
  target.focus();
  scheduleDockHide();
});
homePicker.addEventListener('click', event => {
  const rect = homePicker.getBoundingClientRect();
  if (event.target === homePicker && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) homePicker.close();
});
dockZone.addEventListener('pointermove', () => {
  if (document.body.dataset.input === 'keyboard') document.body.dataset.input = 'pointer';
});
document.querySelector('#home-portraits').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const buttons = [...document.querySelectorAll('.home-portrait')];
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
    : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
  buttons[next].click();
});
document.querySelector('#home-all-reminders').addEventListener('click', () => setActiveView('reminders'));
document.querySelector('#home-detail').addEventListener('click', () => {
  if (homeOperator()) showOperatorDetail(homeOperator().id);
});
async function applyPet(operator, actionId) {
  if (!operator || applyingPetId) return;
  applyingPetId = operator.id;
  syncHomePetState(homeOperatorId, appliedOperatorId);
  try {
    await window.desktopPet.showPet({ operatorId: operator.id, actionId });
    workbenchFeedback(operator.resourceNotice ? `已设置桌宠 · ${operator.resourceNotice}` : `${getAvatarTitle(operator)}已设为桌宠`);
  } catch {
    workbenchFeedback('桌宠启动失败，请重试。');
  } finally {
    applyingPetId = null;
    syncHomePetState(homeOperatorId, appliedOperatorId);
  }
}
document.querySelector('#home-show-pet').addEventListener('click', () => applyPet(homeOperator(), 'relax'));
hideExpiredToggle.addEventListener('change', renderWorkbenchReminders);

const homeView = document.querySelector('#home-view');
const focusCard = homeView.querySelector('.home-focus-card');
const startFocus = document.querySelector('#focus-start');
const dailyFocus = document.querySelector('#focus-settings');
const expandFocus = document.querySelector('#focus-expand');
const immerseFocus = document.querySelector('#focus-immerse');
const exitFocus = document.querySelector('#focus-exit');
const homeDuration = document.querySelector('#home-duration');
const focusScale = document.querySelector('.focus-scale');
const scaleMarks = focusScale.querySelector('.focus-scale-marks');
const focusClock = document.querySelector('#focus-clock');

// Select 15–60 minutes before starting. A collapsed session counts down to zero.
function renderFocusScale(remaining, preview = homeDuration.matches(':active')) {
  const active = ['running','paused'].includes(focusTimer.status);
  const min = active ? 0 : Number(homeDuration.min);
  const max = active ? Math.ceil(focusTimer.duration / 60 / 15) * 15 : Number(homeDuration.max);
  const range = `${min}-${max}`;
  if (scaleMarks.dataset.range !== range) {
    const marks = [];
    const step = max > 60 ? 5 : 1;
    for (let minute = min; minute <= max; minute += step) {
      const mark = document.createElement('span');
      mark.style.bottom = `${(minute - min) / (max - min) * 100}%`;
      if (minute % 5 === 0) mark.className = 'major';
      if (minute % (max > 60 ? 30 : 15) === 0 || minute === max) mark.textContent = minute;
      marks.push(mark);
    }
    scaleMarks.replaceChildren(...marks);
    scaleMarks.dataset.range = range;
  }
  homeDuration.disabled = active;
  const duration = focusTimer.duration / 60;
  let minutes = remaining / 60;
  if (!active) {
    if (!preview) homeDuration.value = duration;
    minutes = preview ? homeDuration.valueAsNumber : duration;
    if (preview) focusClock.textContent = formatFocusClock(minutes * 60);
    homeDuration.setAttribute('aria-valuetext', `${minutes} 分钟`);
  }
  // Older timers can exceed today's picker bounds. Never mark 90 minutes as 60.
  focusScale.querySelector('.focus-scale-hand').hidden = minutes < min || minutes > max;
  focusScale.style.setProperty('--position', `${(minutes - min) / (max - min) * 100}%`);
}
homeDuration.addEventListener('input', () => renderFocusScale(focusTimer.remaining(), true));
homeDuration.addEventListener('change', () => setFocusDuration(homeDuration.valueAsNumber));
homeDuration.addEventListener('click', () => {
  // Reselecting the clamped endpoint of a legacy timer fires no change event.
  if (focusTimer.duration !== homeDuration.valueAsNumber * 60) setFocusDuration(homeDuration.valueAsNumber);
});

let hideControlsTimeout;
function showFocusControls() {
  clearTimeout(hideControlsTimeout);
  homeView.classList.remove('controls-idle');
  if (homeView.dataset.focusLayout !== 'immersive' || document.hidden) return;
  hideControlsTimeout = setTimeout(() => {
    if (!homeView.querySelector('button:focus') && !document.querySelector('dialog[open]')) {
      homeView.classList.add('controls-idle');
    }
  }, 3000);
}

// Measure the controls, not the artwork. A reversal starts at the live on-screen position.
let layoutAnimations = [];
for (const type of ['animationend','animationcancel']) {
  expandFocus.addEventListener(type, event => {
    if (event.animationName === 'focus-drop') focusCard.classList.remove('splitting');
  });
}
function prepareFocusMotion(event) {
  const animate = document.body.dataset.view === 'home' && document.body.dataset.input !== 'keyboard'
    && !homeReducedMotion.matches;
  const travel = animate && (event === 'expand' || event === 'collapse');
  const controls = [focusClock, startFocus];
  const before = travel && controls.map(el => el.getBoundingClientRect());
  for (const animation of layoutAnimations) animation.cancel();
  layoutAnimations = [];
  focusCard.classList.toggle('splitting',animate && event === 'start');
  if (!travel) return;
  return () => {
    const timing = {duration:410, easing:'cubic-bezier(.32,0,.16,1)'};
    controls.forEach((el, i) => {
      const from = before[i];
      const to = el.getBoundingClientRect();
      const dx = from.left - to.left + (from.width - to.width) / 2;
      const dy = from.top - to.top + (from.height - to.height) / 2;
      const scale = el === focusClock ? from.height / to.height : 1;
      layoutAnimations.push(el.animate([
        {translate:`${dx}px ${dy}px`,scale}, {translate:'0 0',scale:1}
      ], timing));
    });
    const expanded = event === 'expand';
    const ruler = expanded ? homeFocusTimeline.element : focusScale;
    layoutAnimations.push(ruler.animate([
      {opacity:0, transform:expanded ? 'scaleX(.18)' : 'scaleY(.35)'},
      {opacity:1, transform:'none'}
    ], {...timing, duration:300, delay:expanded ? 110 : 0, fill:'backwards'}));
    // The moving pause button crosses both destinations before it settles.
    const reveal = (el,delay) => layoutAnimations.push(
      el.animate([{opacity:0},{opacity:1}],{duration:125,delay,fill:'backwards'})
    );
    reveal(expandFocus,expanded ? 130 : 295);
    reveal(dailyFocus,expanded ? 165 : 280);
    if (expanded) {
      reveal(focusCard.querySelector('header'),165);
      reveal(document.querySelector('#focus-end'),345);
    }
  };
}

function changeFocusLayout(event) {
  cancelFocusHold();
  const previousFocus = document.activeElement.id;
  const mode = nextFocusLayout(homeView.dataset.focusLayout,event);
  const immersive = mode === 'immersive';
  const playMotion = event === 'resume' ? null : prepareFocusMotion(event);
  homeView.dataset.focusLayout = mode;
  homeFocusTimeline.element.hidden = mode === 'compact';
  homeFocusTimeline.update(focusTimer);
  const active = ['running','paused'].includes(focusTimer.status);
  expandFocus.hidden = !active;
  expandFocus.inert = immersive;
  expandFocus.textContent = mode === 'compact' ? '展开' : '收起';
  expandFocus.title = mode === 'compact' ? '展开专注' : '收起专注';
  expandFocus.setAttribute('aria-expanded',String(mode === 'expanded'));
  immerseFocus.hidden = mode === 'compact';
  exitFocus.hidden = !immersive;
  for (const el of document.querySelectorAll('.sidebar,.theme-control,.home-top,.home-focus-card header')) el.inert = immersive;
  for (const el of homeView.querySelectorAll('.home-dock,.home-actions')) el.inert = mode !== 'compact';
  playMotion?.();
  showFocusControls();
  if (event === 'immerse') {
    // Pointer entry leaves the controls free to fade. Keyboard users keep focus.
    if (document.body.dataset.input === 'keyboard') exitFocus.focus();
  } else if (event === 'exit') immerseFocus.focus();
  else if (event === 'end' || (event === 'finish' &&
    ['focus-end','focus-page-end','focus-expand','focus-immerse','focus-exit'].includes(previousFocus))) {
    if (document.body.dataset.view === 'home') document.querySelector('#focus-start').focus();
    if (document.body.dataset.view === 'focus') document.querySelector('#focus-page-start').focus();
  }
}
expandFocus.onclick = () => changeFocusLayout(homeView.dataset.focusLayout === 'compact' ? 'expand' : 'collapse');
immerseFocus.onclick = () => changeFocusLayout('immerse');
exitFocus.onclick = () => changeFocusLayout('exit');
for (const name of ['pointermove','focusin','focusout','visibilitychange','keydown']) {
  document.addEventListener(name, event => {
    if (homeView.dataset.focusLayout !== 'immersive') return;
    showFocusControls();
    if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      changeFocusLayout('exit');
    }
  });
}

function saveFocus() {
  localStorage.setItem('desktop-lappland:focus', JSON.stringify({ timer: focusTimer, totals: focusTotals, goal: focusGoal }));
  window.desktopPet.publishFocus(focusTimer);
}
function creditFocus(seconds) {
  const day = formatDateValue(new Date());
  focusTotals = { [day]: (Number(focusTotals[day]) || 0) + seconds };
  saveFocus();
}
let focusTick;
function renderFocus() {
  clearTimeout(focusTick);
  const completed = focusTimer.finish();
  if (completed) {
    if (endDialog.open) endDialog.close('finished');
    changeFocusLayout('finish');
    creditFocus(completed);
    workbenchFeedback('本次专注已完成，休息一下吧。');
  }
  const remaining = focusTimer.remaining();
  const progress = Math.round((1 - remaining / focusTimer.duration) * 100);
  document.querySelectorAll('.focus-timeline').forEach(ring => {
    ring.style.setProperty('--focus-progress', `${progress}%`);
    ring.setAttribute('aria-valuenow', String(progress));
    ring.setAttribute('aria-valuetext', `${progress}%，${{ ready: '准备开始', running: '专注中', paused: '已暂停', finished: '已完成' }[focusTimer.status]}`);
  });
  focusClock.textContent = formatFocusClock(remaining);
  renderFocusScale(remaining);
  const status = focusTimer.status;
  const statusText = { ready: '准备开始', running: '专注中', paused: '已暂停', finished: '已完成' }[status];
  const statusNode = document.querySelector('#focus-status');
  if (statusNode.textContent !== statusText) statusNode.textContent = statusText;
  focusCard.dataset.focusState = status;
  document.querySelector('#focus-start-label').textContent = { ready: '开始', running: '暂停', paused: '继续', finished: '再次开始' }[status];
  const action = { ready: '开始专注', running: '暂停专注', paused: '继续专注', finished: '再次开始' }[status];
  startFocus.setAttribute('aria-label', action);
  startFocus.title = ['running','paused'].includes(status) ? `${action}，长按结束专注` : action;
  homeFocusTimeline.update(focusTimer);
  document.querySelector('#focus-end').hidden = status !== 'running' && status !== 'paused';
  renderFocusPage();
  document.querySelector('#home-focus-goal').textContent = focusGoal;
  document.querySelector('#focus-total').textContent = ((Number(focusTotals[formatDateValue(new Date())]) || 0) / 3600).toFixed(1).replace(/\.0$/, '');
  focusTick = setTimeout(renderFocus, focusTimer.nextTick());
}
function toggleFocus() {
  // A stale pause click after wake must not start another session.
  if (focusTimer.status === 'running' && focusTimer.remaining() === 0) {
    renderFocus();
    return;
  }
  if (focusTimer.status === 'running') focusTimer.pause();
  else {
    const resume = focusTimer.status === 'paused';
    focusTimer.start();
    changeFocusLayout(resume ? 'resume' : 'start');
  }
  saveFocus();
  renderFocus();
}
dailyFocus.addEventListener('click', () => setActiveView('focus'));
const endDialog = document.querySelector('#focus-end-dialog');
const endHandle = document.querySelector('#focus-end-handle');
const endTrack = endHandle.parentElement;
let endDrag = null;
let endProgress = 0;
function paintEndProgress(progress) {
  endProgress = Math.max(0, Math.min(1, progress));
  const distance = endTrack.clientWidth - endHandle.offsetWidth - 12;
  endHandle.style.transform = `translateX(${endProgress * distance}px)`;
  endHandle.setAttribute('aria-valuenow', String(Math.round(endProgress * 100)));
  endHandle.setAttribute('aria-valuetext', endProgress >= .85 ? '松手确认结束' : '向右滑动结束专注');
  endTrack.classList.toggle('is-ready', endProgress >= .85);
}
function resetEndSlide() {
  const pointer = endDrag?.id;
  endDrag = null;
  if (pointer !== undefined && endHandle.hasPointerCapture(pointer)) endHandle.releasePointerCapture(pointer);
  endTrack.classList.remove('is-dragging');
  paintEndProgress(0);
}
function openFocusEndDialog() {
  endDialog.returnValue = '';
  endDialog.showModal();
  resetEndSlide();
}
endHandle.addEventListener('pointerdown', event => {
  if (endDrag || event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  endHandle.focus({preventScroll:true});
  endDrag = {id:event.pointerId, x:event.clientX, progress:endProgress};
  endHandle.setPointerCapture(event.pointerId);
  endTrack.classList.add('is-dragging');
});
endHandle.addEventListener('pointermove', event => {
  if (endDrag?.id !== event.pointerId) return;
  const distance = endTrack.clientWidth - endHandle.offsetWidth - 12;
  paintEndProgress(endDrag.progress + (event.clientX - endDrag.x) / distance);
});
endHandle.addEventListener('pointerup', event => {
  if (endDrag?.id !== event.pointerId) return;
  const confirmed = endProgress >= .85;
  resetEndSlide();
  if (confirmed) endDialog.close('end');
});
for (const name of ['pointercancel', 'lostpointercapture']) endHandle.addEventListener(name, resetEndSlide);
endHandle.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || endDrag) return;
  if (!['ArrowRight','ArrowLeft','Home','End','Enter',' '].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'Enter' || event.key === ' ') {
    if (endProgress >= .85) endDialog.close('end');
  } else paintEndProgress(event.key === 'Home' ? 0 : event.key === 'End' ? 1 : endProgress + (event.key === 'ArrowRight' ? .1 : -.1));
});
endHandle.addEventListener('blur', resetEndSlide);
endDialog.addEventListener('close', resetEndSlide);
window.addEventListener('blur', resetEndSlide);
document.addEventListener('visibilitychange', () => { if (document.hidden) resetEndSlide(); });
document.querySelector('#focus-end').addEventListener('click', () => openFocusEndDialog());
function endFocusSession() {
  renderFocus();
  if (!['running','paused'].includes(focusTimer.status)) return;
  creditFocus(focusTimer.end());
  changeFocusLayout('end');
  renderFocus();
  workbenchFeedback('已结束本次专注');
}
endDialog.addEventListener('close', () => {
  if (endDialog.returnValue === 'end') endFocusSession();
});

const cancelFocusHold = bindFocusHold(startFocus, {
  canHold: () => document.body.dataset.view === 'home' && ['running','paused'].includes(focusTimer.status),
  onTap: toggleFocus,
  onEnd: endFocusSession
});
window.desktopPet.onFocusCommand(command => {
  if (command === 'expired') return renderFocus();
  if (command === 'end') {
    if (endDialog.open) endDialog.close('cancel');
    endFocusSession();
  } else if ((command === 'pause' && focusTimer.status === 'running') ||
             (command === 'resume' && focusTimer.status === 'paused')) {
    toggleFocus();
  }
});
changeFocusLayout(['running','paused'].includes(focusTimer.status) ? 'restore' : 'ready');
setActiveView('home');
renderFocus();
window.desktopPet.publishFocus(focusTimer);
setInterval(renderWorkbenchReminders, 30000);

function renderFocusPage() {
  const status = focusTimer.status;
  const active = ['running','paused'].includes(status);
  const ready = status === 'ready';
  document.querySelector('.focus-page').dataset.focusState = status;
  document.querySelector('#focus-duration').hidden = !ready;
  document.querySelector('#focus-page-timeline').hidden = ready;
  focusDurationPicker.update(focusTimer.duration / 60, active);
  pageFocusTimeline.update(focusTimer);
  const clock = document.querySelector('#focus-page-clock');
  clock.textContent = ready ? String(Number(focusDurationPicker.previewMinutes.toFixed(2))) : document.querySelector('#focus-clock').textContent;
  clock.setAttribute('aria-label', ready ? '本次时长' : '剩余时间');
  document.querySelector('#focus-page-unit').hidden = !ready;
  const statusText = {ready:'准备开始',running:'专注中',paused:'已暂停',finished:'已完成'}[status];
  const statusNode = document.querySelector('#focus-page-status');
  if (statusNode.textContent !== statusText) statusNode.textContent = statusText;
  document.querySelector('#focus-duration-hint').textContent = ready ? '拖动刻度选择时长' : status === 'finished' ? '选择下一段时光' : '';
  document.querySelector('#focus-page-end').hidden = !active;
  document.querySelector('#focus-page-start').setAttribute('aria-label', document.querySelector('#focus-start').getAttribute('aria-label'));
  document.querySelector('#focus-page-start-label').textContent = {ready:'开始专注',running:'暂停',paused:'继续',finished:'再次开始'}[status];
  document.querySelector('#focus-page-total').textContent = ((Number(focusTotals[formatDateValue(new Date())]) || 0) / 3600).toFixed(1).replace(/\.0$/, '');
  document.querySelector('#focus-page-goal').textContent = focusGoal;
  document.querySelector('#focus-goal').innerHTML = `${focusGoal} 小时 <span class="focus-goal-chevron" aria-hidden="true"></span>`;
  document.querySelectorAll('#focus-goal-menu button').forEach(button => button.setAttribute('aria-checked', String(Number(button.dataset.hours) === focusGoal)));
}
document.querySelector('#focus-page-start').addEventListener('click', () => document.querySelector('#focus-start').click());
document.querySelector('#focus-page-end').addEventListener('click', () => openFocusEndDialog());
function setFocusDuration(minutes) {
  if (['running','paused'].includes(focusTimer.status)) return;
  focusTimer = new FocusTimer(minutes * 60); saveFocus(); renderFocus();
}
const goalMenu = document.querySelector('#focus-goal-menu');
const goalTrigger = document.querySelector('#focus-goal');
goalMenu.addEventListener('toggle', event => {
  const open = event.newState === 'open';
  goalTrigger.setAttribute('aria-expanded', String(open));
  if (open) {
    const rect = goalTrigger.getBoundingClientRect();
    goalMenu.style.left = `${Math.min(rect.left, innerWidth - 184)}px`;
    goalMenu.style.top = `${Math.max(12, rect.top - goalMenu.offsetHeight - 8)}px`;
    goalMenu.querySelector('[aria-checked="true"]')?.focus();
  }
});
goalMenu.addEventListener('click', event => {
  const button = event.target.closest('[data-hours]');
  if (!button) return;
  focusGoal = Number(button.dataset.hours);
  saveFocus(); renderFocus(); goalMenu.hidePopover(); goalTrigger.focus();
});
goalMenu.addEventListener('keydown', event => {
  const buttons = [...goalMenu.querySelectorAll('button')];
  const index = buttons.indexOf(document.activeElement);
  if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
    event.preventDefault();
    buttons[event.key === 'Home' ? 0 : event.key === 'End' ? 7 : (index + (event.key === 'ArrowDown' ? 1 : 7)) % 8].focus();
  }
});

document.querySelector('#focus-back').addEventListener('click', () => {
  setActiveView('home');
  document.querySelector('#focus-settings').focus();
});
