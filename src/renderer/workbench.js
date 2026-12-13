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

function applyAppearance() {
  const dark = appearance === 'dark' || (appearance === 'system' && appearanceQuery.matches);
  document.documentElement.dataset.appearance = dark ? 'dark' : 'light';
  document.querySelectorAll('[data-theme-choice]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === appearance));
  });
}
document.querySelectorAll('[data-theme-choice]').forEach(button => button.addEventListener('click', () => {
  appearance = button.dataset.themeChoice;
  localStorage.setItem(appearanceKey, appearance);
  applyAppearance();
  window.desktopPet.setPreferences({appearance}).catch(() => workbenchFeedback('外观偏好保存失败，请重试。'));
}));
appearanceQuery.addEventListener('change', applyAppearance);
applyAppearance();
function syncPreferences(preferences) {
  appearance = preferences.appearance;
  localStorage.setItem(appearanceKey, appearance);
  applyAppearance();
  document.querySelector('#settings-top').checked = preferences.petAlwaysOnTop;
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
  if (reminderHeading.textContent !== label) reminderHeading.textContent = label;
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
  const current = buttons.find(button => button.dataset.operatorId === appliedId && button.getAttribute('aria-checked') === 'true')
    || buttons.find(button => button.dataset.operatorId === appliedId);
  for (const button of buttons) {
    button.querySelector('.home-avatar-check').hidden = button !== current;
    if (button === current) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
    button.setAttribute('aria-label', button.dataset.label + (button === current ? '，当前桌宠' : ''));
  }
  const apply = document.querySelector('#home-show-pet');
  const applied = previewId && previewId === appliedId;
  apply.disabled = !previewId || applied || !!applyingPetId;
  apply.classList.toggle('applied', !!applied);
  apply.textContent = applied ? '✓ 当前桌宠' : applyingPetId === previewId ? '正在设置…' : '设为桌宠';
  document.querySelector('#select-action').disabled = !!applyingPetId;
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
  ArtworkLayout.renderArtwork(document.querySelector('.home-art'), operator);
  const notice = document.querySelector('#home-resource-notice');
  notice.textContent = operator.resourceNotice;
  notice.hidden = !operator.resourceNotice;
  document.querySelector('#home-name').textContent = getAvatarTitle(operator);
  const skin = document.querySelector('#home-skin');
  skin.textContent = operator.avatarSubtitle || '';
  skin.hidden = !skin.textContent;
  document.querySelector('#home-name').classList.toggle('long', getAvatarTitle(operator).length > 5);
  document.querySelector('#home-english').textContent = operator.subtitle;
  document.querySelector('#home-quote').textContent = operator.introduction || '';
  const portraits = document.querySelector('#home-portraits');
  portraits.replaceChildren();
  localStorage.setItem(homeQuickChoicesKey, JSON.stringify(homeQuickChoices));
  const choices = homeQuickChoices.slots.map(id => operators.find(item => item.id === id));
  for (const [index, item] of choices.entries()) {
    const selected = index === homeQuickChoices.activeSlot;
    const button = document.createElement('button');
    button.className = 'home-portrait';
    button.dataset.operatorId = item.id;
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(selected));
    button.dataset.label = [getAvatarTitle(item), item.avatarSubtitle].filter(Boolean).join(' · ');
    button.tabIndex = selected ? 0 : -1;
    const img = document.createElement('img');
    img.src = item.portraitSrc;
    img.alt = '';
    const avatar = document.createElement('span');
    avatar.className = 'home-avatar';
    const check = document.createElement('span');
    check.className = 'home-avatar-check';
    check.setAttribute('aria-hidden', 'true');
    check.innerHTML = '<svg viewBox="0 0 16 16" fill="none"><path d="m3 8 3 3 7-7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    avatar.append(img, check);
    const label = document.createElement('span');
    label.className = 'home-portrait-label';
    label.textContent = getAvatarTitle(item);
    const tooltip = document.createElement('span');
    tooltip.className = 'dock-tooltip';
    tooltip.append(label);
    button.append(avatar, tooltip);
    if (item.avatarSubtitle) {
      const skin = document.createElement('small');
      skin.className = 'home-portrait-skin';
      skin.textContent = item.avatarSubtitle;
      tooltip.append(skin);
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
function renderHomePicker() {
  const keyword = homePickerSearch.value.trim().toLowerCase();
  const matches = operators.filter(operator => `${operator.name} ${operator.subtitle} ${operator.avatarSubtitle} ${operator.id}`.toLowerCase().includes(keyword));
  const options = document.querySelector('#home-picker-options');
  options.replaceChildren();
  for (const operator of matches) {
    const button = document.createElement('button');
    button.className = 'home-picker-choice';
    button.setAttribute('aria-pressed', String(operator.id === homeOperatorId));
    const img = document.createElement('img');
    img.src = operator.portraitSrc;
    img.alt = '';
    const label = document.createElement('span');
    label.textContent = getAvatarTitle(operator);
    button.append(img, label);
    if (operator.avatarSubtitle) {
      const skin = document.createElement('small');
      skin.textContent = operator.avatarSubtitle;
      button.append(skin);
    }
    button.addEventListener('click', () => {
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
  document.querySelector('#home-picker-status').textContent = `找到 ${matches.length} 位干员`;
}
function positionHomePicker() {
  const anchor = document.querySelector('#home-portraits').closest('.home-dock').getBoundingClientRect();
  homePicker.style.width = `${Math.min(440, Math.max(340, anchor.width))}px`;
  homePicker.style.left = `${Math.max(16, Math.min(anchor.left, innerWidth - homePicker.offsetWidth - 16))}px`;
  homePicker.style.top = `${Math.max(16, anchor.top - homePicker.offsetHeight - 12)}px`;
}
document.querySelector('#home-browse').addEventListener('click', () => {
  const active = document.querySelector('.home-portrait[aria-checked=true]');
  if (!active) return;
  document.querySelector('#home-picker-title').textContent = '替换 ' + active.dataset.label;
  homePickerSearch.value = '';
  renderHomePicker();
  homePicker.returnValue = '';
  homePicker.showModal();
  positionHomePicker();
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
document.querySelector('#home-picker-close').addEventListener('click', () => homePicker.close());
homePicker.addEventListener('close', () => {
  const browse = document.querySelector('#home-browse');
  browse.setAttribute('aria-expanded', 'false');
  const target = homePicker.returnValue === 'selected'
    ? document.querySelector('.home-portrait[aria-checked="true"]') : browse;
  target.focus();
});
homePicker.addEventListener('click', event => {
  const rect = homePicker.getBoundingClientRect();
  if (event.target === homePicker && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) homePicker.close();
});
window.addEventListener('resize', () => { if (homePicker.open) positionHomePicker(); });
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
  if (homeOperator()) showOperatorDetail(homeOperator().id, 'relax');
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
const expandFocus = document.querySelector('#focus-expand');
const immerseFocus = document.querySelector('#focus-immerse');
const exitFocus = document.querySelector('#focus-exit');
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

function changeFocusLayout(event) {
  const previousFocus = document.activeElement.id;
  const mode = nextFocusLayout(homeView.dataset.focusLayout,event);
  const immersive = mode === 'immersive';
  homeView.dataset.focusLayout = mode;
  const active = ['running','paused'].includes(focusTimer.status);
  expandFocus.hidden = !active || immersive;
  expandFocus.textContent = mode === 'compact' ? '展开' : '收起';
  expandFocus.setAttribute('aria-expanded',String(mode === 'expanded'));
  immerseFocus.hidden = mode !== 'expanded';
  exitFocus.hidden = !immersive;
  for (const el of document.querySelectorAll('.sidebar,.theme-control,.home-top,.home-focus-card header')) el.inert = immersive;
  for (const el of homeView.querySelectorAll('.home-dock,.home-actions')) el.inert = mode !== 'compact';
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
}
function creditFocus(seconds) {
  const day = formatDateValue(new Date());
  focusTotals = { [day]: (Number(focusTotals[day]) || 0) + seconds };
  saveFocus();
}
function renderFocus() {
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
  document.querySelector('#focus-clock').textContent = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  const status = focusTimer.status;
  const statusText = { ready: '准备开始', running: '专注中', paused: '已暂停', finished: '已完成' }[status];
  const statusNode = document.querySelector('#focus-status');
  if (statusNode.textContent !== statusText) statusNode.textContent = statusText;
  document.querySelector('.home-focus-card').dataset.focusState = status;
  document.querySelector('#focus-start-label').textContent = { ready: '开始', running: '暂停', paused: '继续', finished: '再次开始' }[status];
  document.querySelector('#focus-start').setAttribute('aria-label', { ready: '开始专注', running: '暂停专注', paused: '继续专注', finished: '再次开始' }[status]);
  homeFocusTimeline.update(focusTimer);
  document.querySelector('#focus-end').hidden = status !== 'running' && status !== 'paused';
  document.querySelector('#focus-settings').textContent = ['running','paused'].includes(status) ? '查看专注' : '设置时长';
  renderFocusPage();
  document.querySelector('#home-focus-goal').textContent = focusGoal;
  document.querySelector('#focus-total').textContent = ((Number(focusTotals[formatDateValue(new Date())]) || 0) / 3600).toFixed(1).replace(/\.0$/, '');
}
document.querySelector('#focus-start').addEventListener('click', () => {
  const wasRunning = focusTimer.status === 'running';
  renderFocus();
  // A stale pause click after wake must not start another session.
  if (wasRunning && focusTimer.status === 'finished') return;
  if (focusTimer.status === 'running') focusTimer.pause();
  else {
    const resume = focusTimer.status === 'paused';
    focusTimer.start();
    changeFocusLayout(resume ? 'resume' : 'start');
  }
  saveFocus();
  renderFocus();
});
document.querySelector('#focus-settings').addEventListener('click', () => {
  setActiveView('focus');
  renderFocusPage();
  document.querySelector('#focus-page-title').focus({preventScroll:true});
});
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
endDialog.addEventListener('close', () => {
  if (endDialog.returnValue !== 'end') return;
  renderFocus();
  if (!['running','paused'].includes(focusTimer.status)) return;
  creditFocus(focusTimer.end());
  changeFocusLayout('end');
  renderFocus();
  workbenchFeedback('已结束本次专注');
});
changeFocusLayout(['running','paused'].includes(focusTimer.status) ? 'restore' : 'ready');
setActiveView('home');
renderFocus();
setInterval(renderFocus, 1000);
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
