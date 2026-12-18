document.addEventListener('pointerdown', () => { document.body.dataset.input = 'pointer'; });
document.addEventListener('keydown', () => { document.body.dataset.input = 'keyboard'; });
const categories = ['全部','先锋','近卫','狙击','重装','医疗','辅助','术士','特种'];
const storageKeys = { reminders:'desktop-lappland:reminders', hideExpired:'desktop-lappland:hide-expired' };
const $ = selector => document.querySelector(selector);
const views = Object.fromEntries(['home','operator','reminders','settings','focus'].map(name=>[name,$(`#${name}-view`)]));
const navItems = document.querySelectorAll('.nav-item');
const operatorListPage = $('#operator-list-page');
const operatorDetailPage = $('#operator-detail-page');
const operatorSearch = $('#operator-search');
const operatorGrid = $('#operator-grid');
const assetList = $('#asset-list');
const previewVideo = $('#preview-video');
let previewRequest = 0;
const operatorBanner = $('#operator-banner');
const hideExpiredToggle = $('#hide-expired-toggle');
let operators = [];
let uiAssets = {};
let selectedOperatorId;
let appliedOperatorId = null;
let appliedActionId = null;
let selectedActionId = 'relax';
let selectedCategory = '全部';
let listMode = 'large';
let reminders = loadJson(storageKeys.reminders, []);
if (!Array.isArray(reminders)) reminders = [];
let editingReminderId = null;
let deletingReminderId = null;
let persistedReminders = reminders;
let reminderSavePending = false;
let queuedReminderUpdate = null;

function loadJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function formatDateValue(date) { return ReminderModel.dayKey(date); }
function getSelectedOperator() { return operators.find(item=>item.id === selectedOperatorId) || operators[0]; }
function getSelectedAction() { return getSelectedOperator()?.actions.find(item=>item.id===selectedActionId) || getSelectedOperator()?.actions[0]; }
function getAvatarTitle(operator) { return operator.avatarTitle || operator.name; }
function renderEnglishName(element, { subtitle, signature }) {
  // Keep the catalog text available to assistive technology and as a fallback.
  element.textContent = subtitle;
  element.hidden = !subtitle;
  if (!subtitle || !signature) {
    element.classList.remove('has-signature');
    delete element.dataset.signature;
    return;
  }
  if (element.dataset.signature === signature.src) return;
  element.dataset.signature = signature.src;
  element.style.setProperty('--signature-image', `url("${signature.src}")`);
  element.style.setProperty('--signature-width', `${signature.width}px`);
  element.style.setProperty('--signature-ratio', `${signature.width} / ${signature.height}`);
  element.style.setProperty('--signature-color', signature.color);
  element.style.setProperty('--signature-light-color', signature.lightColor || '');
  element.style.setProperty('--signature-offset-x', `${signature.offsetX ?? 0}px`);
  element.classList.add('has-signature');

  const image = new Image();
  image.onerror = () => {
    if (element.dataset.signature === signature.src) element.classList.remove('has-signature');
  };
  image.src = signature.src;
}
function normalizeOperatorSearch(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}
function matchesOperatorSearch(op, keyword) {
  return !keyword || normalizeOperatorSearch(`${op.name} ${op.id} ${op.subtitle} ${op.avatarSubtitle}`).includes(keyword);
}
function getReminderMeta(item, now = new Date()) {
  const target = ReminderModel.targetDate(item, now);
  return {expired: !item.daily && Boolean(target && target < now),label:item.daily?'每天':item.date===formatDateValue(now)?'今天':item.date};
}
function refreshReminderViews() {
  localStorage.setItem(storageKeys.reminders, JSON.stringify(reminders));
  renderReminders();
  renderWorkbenchReminders();
}
async function saveReminders(nextItems = reminders) {
  if (reminderSavePending) return false;
  const focus = document.activeElement;
  const focusId = focus?.closest('[data-reminder-id]')?.dataset.reminderId;
  const focusClass = ['today-toggle','completion-toggle','reminder-edit','reminder-delete'].find(name => focus?.classList.contains(name));
  reminderSavePending = true;
  queuedReminderUpdate = null;
  reminders = nextItems.map(item => ({...item}));
  refreshReminderViews();
  let succeeded = false;
  try {
    const saved = await window.desktopPet.saveReminders(reminders);
    persistedReminders = queuedReminderUpdate || saved;
    succeeded = true;
  } catch {
    // Background delivery can still publish a newer authoritative snapshot.
    if (queuedReminderUpdate) persistedReminders = queuedReminderUpdate;
    workbenchFeedback('提醒保存失败，请重试。');
  } finally {
    reminders = persistedReminders;
    queuedReminderUpdate = null;
    reminderSavePending = false;
    refreshReminderViews();
    if (focusId && focusClass && !document.querySelector('dialog[open]') && (document.activeElement === document.body || document.activeElement === focus)) {
      const row = [...document.querySelectorAll('[data-reminder-id]')].find(row => row.dataset.reminderId === focusId && row.querySelector(`.${focusClass}`));
      row?.querySelector(`.${focusClass}`)?.focus({preventScroll:true});
    }
  }
  return succeeded;
}
async function setReminderCompleted(id) {
  const item = reminders.find(item => item.id === id);
  if (!item || reminderSavePending) return false;
  const completedOn = ReminderModel.isCompleted(item) ? null : formatDateValue(new Date());
  return saveReminders(reminders.map(previous => previous.id === id ? {...previous,completedOn} : previous));
}
function setActiveView(viewName) {
  if (viewName !== 'home' && views.home.dataset.focusLayout === 'immersive') changeFocusLayout('leave');
  if (document.body.dataset.view !== viewName) resetHomeReminderSession();
  resetAlbumTilt();
  honeycomb?.suspend();
  if (viewName !== 'operator') document.body.classList.remove('detail-visible');
  previewRequest++;
  previewVideo.pause();
  document.body.dataset.view = viewName;
  Object.entries(views).forEach(([name,view])=>view.classList.toggle('view-active',name===viewName));
  if (viewName === 'home') renderWorkbench();
  if (viewName === 'reminders') renderReminders();
  if (viewName === 'focus') {
    renderFocusPage();
    $('#focus-page-title').focus({preventScroll:true});
  }
  navItems.forEach(item => {
    const active = item.dataset.view === viewName;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
}
let catalogReturn = null;
let detailFromHome = false;
let honeycomb;
function showOperatorList() {
  setActiveView('operator');
  document.body.classList.remove('detail-visible');
  operatorBanner.hidden = true;
  operatorListPage.hidden = false; operatorDetailPage.hidden = true;
  if (catalogReturn) {
    views.operator.scrollTop = catalogReturn.scroll;
    catalogReturn.card.focus({preventScroll:true});
    catalogReturn = null;
  } else {
    renderOperatorGrid();
  }
}
function showOperatorDetail(id, actionId) {
  detailFromHome = document.body.dataset.view === 'home';
  const fromList = document.body.dataset.view === 'operator' && !operatorListPage.hidden;
  const card = fromList && [...operatorGrid.querySelectorAll('.operator-card')].find(el=>el.dataset.operatorId===id);
  catalogReturn = card ? {card,scroll:views.operator.scrollTop} : null;
  setActiveView('operator');
  document.body.classList.add('detail-visible');
  operatorBanner.hidden = false;
  operatorListPage.hidden=true; operatorDetailPage.hidden=false;
  renderDetail(id, actionId);
  $('#back-to-list').focus({preventScroll:true});
}
function renderCategoryTabs() {
  $('#category-tabs').replaceChildren(...categories.map(category=>{
    const button=document.createElement('button');button.textContent=category;
    button.className='category-tab';button.setAttribute('aria-pressed',String(category===selectedCategory));
    button.addEventListener('click',()=>{selectedCategory=category;renderCategoryTabs();renderOperatorGrid();});return button;
  }));
}
function updateCurrentPetBadges() {
  document.querySelectorAll('.operator-card').forEach(card => {
    const current = card.dataset.operatorId === appliedOperatorId;
    if (current) card.setAttribute('aria-current', 'true');
    else card.removeAttribute('aria-current');
    card.querySelector('.operator-current').hidden = !current;
  });
}
window.desktopPet.onPetSelection(selection => {
  appliedOperatorId = selection.petActive ? selection.operatorId : null;
  appliedActionId = selection.actionId;
  updateCurrentPetBadges();
  syncHomePetState(homeOperatorId, appliedOperatorId);
});
function bindAlbumTilt(grid) {
  let face;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  function reset() {
    if (!face) return;
    face.classList.remove('tilted');
    face = null;
  }
  grid.addEventListener('pointermove', event => {
    const card = event.target.closest('.large-mode .operator-card');
    if (!card || motion.matches || event.pointerType === 'touch') return reset();
    const next = card.querySelector('.album-face');
    if (face !== next) reset();
    face = next;
    const rect = card.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    face.style.setProperty('--pitch', `${(0.5-y)*13}deg`);
    face.style.setProperty('--yaw', `${(x-0.5)*13}deg`);
    face.style.setProperty('--glint', `${x*100}% ${y*100}%`);
    face.classList.add('tilted');
  });
  for (const event of ['pointerleave','pointercancel','focusout']) grid.addEventListener(event,reset);
  window.addEventListener('blur',reset);
  document.addEventListener('keydown',reset);
  motion.addEventListener('change',reset);
  return reset;
}
const resetAlbumTilt = bindAlbumTilt(operatorGrid);
function filteredOperators() {
  const keyword = normalizeOperatorSearch(operatorSearch.value.trim());
  return operators.filter(op =>
    (selectedCategory === '全部' || op.category === selectedCategory) && matchesOperatorSearch(op, keyword));
}
function renderOperatorGrid() {
  resetAlbumTilt();
  honeycomb?.destroy();
  honeycomb = null;
  $('#avatar-label').textContent = '';
  views.operator.scrollTop = 0;
  operatorGrid.scrollTo(0,0);
  const filtered = filteredOperators();
  operatorGrid.className=`operator-grid ${listMode}-mode`;
  operatorGrid.replaceChildren();
  if (!filtered.length) {
    const empty=document.createElement('section');empty.className='empty-state wb-panel';
    empty.innerHTML='<h2>没有找到这位干员</h2><p>试试其他名字，或清空当前筛选。你的现有桌宠不会受到影响。</p><button class="wb-button">清空筛选</button>';
    empty.querySelector('button').onclick=()=>{operatorSearch.value='';selectedCategory='全部';renderCategoryTabs();renderOperatorGrid();};
    operatorGrid.append(empty);return;
  }
  for (const op of filtered) {
    const card=document.createElement('button');card.className='operator-card';card.dataset.operatorId=op.id;
    const img=document.createElement('img');img.src=listMode==='avatar'?op.portraitSrc:op.largeSrc;img.alt='';img.loading='lazy';
    const art=document.createElement('span');art.className='operator-art';art.append(img);
    if (listMode === 'large' && !op.artworkMissing && op.artworkComposition) {
      const [left, top, right, bottom] = op.artworkComposition.focus;
      // Center the person, not the surrounding scenery; leave room for the label.
      const size = Math.min(0.84 / (right - left), (4 / 3) * 0.66 / (bottom - top));
      Object.assign(img.style, {
        width: `${size * 100}%`, height: 'auto',
        left: `${(0.5 - (left + right) / 2 * size) * 100}%`,
        top: `${(0.44 - (top + bottom) / 2 * size * 3 / 4) * 100}%`
      });
    }
    const copy=document.createElement('span');copy.className='operator-copy';
    const title=document.createElement('strong');title.textContent=getAvatarTitle(op);
    copy.append(title);
    if(op.avatarSubtitle){const subtitle=document.createElement('small');subtitle.textContent=op.avatarSubtitle;copy.append(subtitle);}
    card.classList.toggle('artwork-missing',op.artworkMissing);
    if(op.artworkMissing){const note=document.createElement('span');note.className='artwork-note';note.textContent='立绘待补充';copy.append(note);}
    const current = document.createElement('span');
    current.className = 'operator-current';
    current.innerHTML = '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3 8 3 3 7-7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>当前桌宠';
    if (listMode === 'large') {
      const face = document.createElement('span');
      face.className = 'album-face';
      // Blur the same crop inside the tilting surface. A transformed backdrop
      // can lose its gradient mask in Chromium and obscure the illustration.
      const frost = document.createElement('span');
      frost.className = 'album-frost';
      frost.append(img.cloneNode());
      face.append(art,frost,copy,current);
      card.append(face);
    } else {
      card.setAttribute('aria-label', [getAvatarTitle(op),op.avatarSubtitle].filter(Boolean).join(' · '));
      img.draggable = false;
      art.append(current);
      card.append(art);
    }
    card.onclick=()=>showOperatorDetail(op.id);
    operatorGrid.append(card);
  }
  updateCurrentPetBadges();
  if (listMode === 'avatar') honeycomb = bindHoneycomb(operatorGrid,$('#avatar-label'));
}
const previewStage = $('.detail-stage');
const previewFrame = $('.asset-frame');
const previewPoster = $('#preview-poster');
const previewRetry = $('#preview-retry');
const previewScale = .65;
const previewZoom = { interact: 1.12, sleep: 1.15 };

// Position the full transparent video canvas relative to a cropped poster.
function positionActionVideo(video, layout) {
  video.style.width = `${layout ? layout.videoWidth / layout.width * 100 : 100}%`;
  video.style.height = `${layout ? layout.videoHeight / layout.height * 100 : 100}%`;
  video.style.left = `${layout ? -layout.left / layout.width * 100 : 0}%`;
  video.style.top = `${layout ? -layout.top / layout.height * 100 : 0}%`;
}

function sizePreview() {
  if (!previewStage.clientHeight) return;
  const action = getSelectedAction();
  if (!action) return;
  const { width, height } = action.previewLayout || {width:1000, height:1000};
  // Measure the visible sprite, not its transparent video canvas. Keep breathing
  // room for the one-shot animation and the wider sleeping pose.
  const scale = Math.min(
    previewStage.clientHeight * .82 / Math.max(height, 390),
    previewStage.clientWidth * .84 / width,
    .68
  ) * previewScale * (previewZoom[action.id] || 1);
  previewFrame.style.width = width * scale + 'px';
  previewFrame.style.height = height * scale + 'px';
  previewStage.style.setProperty('--floor', (height * scale / 2 - 10) + 'px');
}
new ResizeObserver(sizePreview).observe(previewStage);

function actionTitle(action) {
  return action.id === 'relax' ? '休闲' : action.name;
}

function syncDetailPetState() {
  if (!document.body.classList.contains('detail-visible')) return;
  const action = getSelectedAction();
  if (!action) return;
  const button = $('#select-action');
  const current = appliedOperatorId === selectedOperatorId;
  const sameAction = current && appliedActionId === action.id && action.playback === 'Loop';
  button.disabled = !!applyingPetId || sameAction;
  if (applyingPetId === selectedOperatorId) button.textContent = '正在设置…';
  else if (sameAction) button.textContent = '✓ 当前桌宠';
  else if (current) button.textContent = action.id === 'interact' ? '播放互动' : '切换到' + actionTitle(action);
  else button.textContent = '设为桌宠';
}

function updatePreview() {
  const action = getSelectedAction();
  if (!action) return;
  selectedActionId = action.id;
  const request = ++previewRequest;
  previewVideo.pause();
  previewVideo.hidden = true;
  previewRetry.hidden = true;
  previewPoster.src = action.previewSrc;
  previewPoster.hidden = false;
  for (const row of assetList.children) {
    const active = row.dataset.actionId === action.id;
    row.classList.toggle('active', active);
    row.setAttribute('aria-pressed', String(active));
    row.tabIndex = active ? 0 : -1;
  }
  syncDetailPetState();
  sizePreview();
  positionActionVideo(previewVideo, action.previewLayout);
  const status = $('#preview-status');
  const title = actionTitle(action);
  status.textContent = `正在加载${title}动作`;
  const failed = () => {
    if (request !== previewRequest) return;
    previewVideo.hidden = true;
    previewPoster.hidden = false;
    previewRetry.hidden = false;
    status.textContent = `${title}加载失败，请重试。`;
  };
  previewVideo.onplaying = () => {
    if (request !== previewRequest) return;
    previewVideo.hidden = false;
    previewPoster.hidden = true;
    status.textContent = `正在播放${title}`;
  };
  previewVideo.onended = () => {
    if (request === previewRequest) status.textContent = `${title}播放完毕，可再次选择播放。`;
  };
  previewVideo.onerror = failed;
  previewVideo.src = action.src;
  previewVideo.loop = action.playback === 'Loop';
  previewVideo.play().catch(error => { if (error.name !== 'AbortError') failed(); });
}

function renderDetail(id, actionId) {
  selectedOperatorId = id;
  selectedActionId = actionId || (appliedOperatorId === id && appliedActionId) || 'relax';
  const op = getSelectedOperator();
  if (!op) return;
  $('#detail-name').textContent = getAvatarTitle(op);
  renderEnglishName($('#detail-english'), op);
  for (const [selector, value] of [
    ['#detail-skin', op.avatarSubtitle],
    ['#detail-quote', op.introduction], ['#detail-resource-notice', op.resourceNotice]
  ]) {
    $(selector).textContent = value || '';
    $(selector).hidden = !value;
  }
  if (operatorBanner.dataset.artwork !== op.id) operatorBanner.replaceChildren();
  ArtworkLayout.renderArtwork(operatorBanner, op);
  $('#detail-next').hidden = operators.length < 2;
  assetList.replaceChildren();
  for (const id of ['relax','interact','sit','sleep']) {
    const action = op.actions.find(item => item.id === id);
    if (!action) continue;
    const row = document.createElement('button');
    row.className = 'asset-row';
    row.dataset.actionId = id;
    row.textContent = actionTitle(action);
    row.onclick = () => { selectedActionId = id; updatePreview(); };
    assetList.append(row);
  }
  updatePreview();
  $('.detail-scroll').scrollTop = 0;
}

assetList.onkeydown = event => {
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const buttons = [...assetList.children];
  const offset = event.key === 'ArrowLeft' ? -1 : 1;
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
    : (buttons.indexOf(event.target) + offset + buttons.length) % buttons.length;
  buttons[index].focus();
  buttons[index].click();
};
previewRetry.onclick = () => {
  assetList.querySelector('.active').focus();
  updatePreview();
};

function showNextOperator() {
  const list = catalogReturn ? filteredOperators() : operators;
  const sequence = list.length > 1 ? list : operators;
  const index = sequence.findIndex(op => op.id === selectedOperatorId);
  renderDetail(sequence[(index + 1) % sequence.length].id);
}
$('#detail-next').onclick = showNextOperator;
document.addEventListener('keydown', event => {
  if (event.key !== 'ArrowDown' || event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!document.body.classList.contains('detail-visible') || $('#detail-next').hidden ||
      $('dialog[open]') || event.target.closest('input, textarea, select, [contenteditable]')) return;
  event.preventDefault();
  if (event.repeat) return;
  showNextOperator();
  $('#detail-name').focus({preventScroll:true});
});
$('#back-to-list').onclick = () => {
  if (detailFromHome) {
    setActiveView('home');
    $('#home-detail').focus({preventScroll:true});
  } else {
    showOperatorList();
  }
};
operatorSearch.addEventListener('input',renderOperatorGrid);
for (const mode of ['large','avatar']) {
  $(`#${mode}-list-mode`).onclick=()=>{
    if (mode === listMode) return;
    listMode=mode;
    for (const button of operatorListPage.querySelectorAll('.view-toggle button')) {
      const active = button.id === `${mode}-list-mode`;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',String(active));
    }
    renderOperatorGrid();
  };
}
navItems.forEach(item=>item.onclick=()=>item.dataset.view==='operator'?showOperatorList():setActiveView(item.dataset.view));
$('#select-action').onclick = () => applyPet(getSelectedOperator(), selectedActionId);

const reminderIconPaths = {
  once: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M16 3v4M8 3v4M4 11h16M9 16h2"/>',
  daily: '<path d="m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4M21 13v3a2 2 0 0 1-2 2H3"/>',
  completed: '<path d="m5 12 4 4L19 6"/>',
  edit: '<path d="m16 4 4 4M4 20l4-1L20 7a2.12 2.12 0 0 0-3-3L5 16l-1 4Z"/>',
  delete: '<path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6"/>'
};
function createReminderIcon(name) {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const attributes = {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
  };
  for (const [attribute, value] of Object.entries(attributes)) icon.setAttribute(attribute, value);
  icon.innerHTML = reminderIconPaths[name];
  return icon;
}
function renderReminders() {
  const now = new Date();
  const summary = ReminderModel.todaySummary(reminders, now);
  $('#pending-count').textContent = String(summary.pendingCount).padStart(2, '0');
  $('#completed-count').textContent = String(summary.completedCount).padStart(2, '0');
  document.querySelectorAll('#reminder-form input, #reminder-form textarea, #reminder-form select, #reminder-form button, #delete-reminder-dialog button').forEach(control => { control.disabled = reminderSavePending; });
  const visible = ReminderModel.sortByDate(
    reminders.filter(item => !hideExpiredToggle.checked || !getReminderMeta(item, now).expired), now
  );
  const list = $('#reminder-list');
  list.replaceChildren();
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = '<h2>今天还没有安排</h2>';
    list.append(empty);
  }
  for (const item of visible) {
    const done = ReminderModel.isCompleted(item, now);
    const row = document.createElement('article');
    row.className = `reminder-item ${done ? 'done' : ''}`;
    row.dataset.reminderId = item.id;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'completion-toggle';
    const box = document.createElement('span');
    box.className = 'reminder-check-box';
    box.append(createReminderIcon('completed'));
    toggle.append(box);
    toggle.setAttribute('aria-label', `${done ? '恢复' : '完成'} ${item.content}`);
    toggle.setAttribute('aria-pressed', String(done));
    toggle.disabled = reminderSavePending;
    toggle.onclick = () => setReminderCompleted(item.id);

    const target = ReminderModel.targetDate(item, now);
    const schedule = document.createElement('time');
    schedule.className = 'reminder-schedule';
    if (target) schedule.dateTime = `${formatDateValue(target)}T${item.time}`;
    const time = document.createElement('strong');
    time.className = 'reminder-time';
    time.textContent = item.time;
    const date = document.createElement('span');
    date.className = 'reminder-date';
    date.textContent = target ? formatDateValue(target).replaceAll('-', '/') : '日期无效';
    schedule.append(time, date);

    const content = document.createElement('div');
    content.className = 'reminder-copy';
    const title = document.createElement('strong');
    title.textContent = item.content;
    content.append(title);
    if (item.note) {
      const note = document.createElement('small');
      note.textContent = item.note;
      content.append(note);
    }
    const tags = document.createElement('div');
    tags.className = 'reminder-tags';
    const repeat = item.daily ? 'daily' : 'once';
    const badge = document.createElement('span');
    badge.className = `badge reminder-badge reminder-badge--${repeat}`;
    badge.append(createReminderIcon(repeat), item.daily ? '每天' : '单次');
    tags.append(badge);
    if (done || getReminderMeta(item, now).expired) {
      const status = document.createElement('span');
      status.className = `badge reminder-badge reminder-badge--${done ? 'completed' : 'expired'}`;
      if (done) status.append(createReminderIcon('completed'));
      status.append(done ? '已完成' : '已到期');
      tags.append(status);
    }
    const footer = document.createElement('div');
    footer.className = 'reminder-footer';
    footer.append(schedule, tags);
    content.append(footer);

    const actions = document.createElement('div');
    actions.className = 'reminder-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'reminder-icon-button reminder-edit';
    edit.title = '编辑提醒';
    edit.setAttribute('aria-label', `编辑 ${item.content}`);
    edit.append(createReminderIcon('edit'));
    edit.onclick = () => editReminder(item);
    edit.disabled = reminderSavePending;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'reminder-icon-button reminder-delete danger';
    remove.title = '删除提醒';
    remove.setAttribute('aria-label', `删除 ${item.content}`);
    remove.append(createReminderIcon('delete'));
    remove.disabled = reminderSavePending;
    remove.onclick = () => {
      deletingReminderId = item.id;
      $('#delete-reminder-description').textContent = `“${item.content}”将被删除${item.daily ? '，之后不会再每日提醒' : ''}。`;
      $('#delete-reminder-error').hidden = true;
      $('#delete-reminder-dialog').showModal();
    };
    actions.append(edit, remove);
    row.append(toggle, content, actions);
    list.append(row);
  }
}
function clearReminderErrors(){for(const field of ['content','time','date']){$(`#reminder-${field}-error`).textContent='';$(`#reminder-${field}`).removeAttribute('aria-invalid');}}
const reminderDialog = $('#home-reminder-dialog');
const reminderForm = $('#reminder-form');
let reminderDraft = false;
reminderForm.addEventListener('input', () => { reminderDraft = true; });
reminderForm.addEventListener('change', () => { reminderDraft = true; });
$('#home-add-reminder').onclick = () => {
  if (reminderSavePending) return;
  if (editingReminderId || reminderDraft) {
    setActiveView('reminders');
    $('#reminder-content').focus();
    workbenchFeedback('请先完成或取消当前编辑');
    $('#cancel-reminder-edit').hidden = false;
    return;
  }
  resetReminderForm();
  reminderDialog.querySelector('[role="alert"]').hidden = true;
  reminderDialog.prepend(reminderForm);
  $('#cancel-reminder-edit').hidden = false;
  $('#cancel-reminder-edit').textContent = '取消';
  reminderDialog.showModal();
  $('#reminder-content').focus();
};
reminderDialog.addEventListener('cancel', event => {
  if (reminderSavePending) event.preventDefault();
});
reminderDialog.addEventListener('close', () => {
  $('.reminder-columns').append(reminderForm);
  $('#cancel-reminder-edit').textContent = '取消编辑';
  resetReminderForm();
  $('#home-add-reminder').focus({preventScroll:true});
});
function resetReminderForm(){
  reminderDraft = false;
  editingReminderId=null;$('#reminder-form').reset();clearReminderErrors();
  const next=new Date(Date.now()+3600000);$('#reminder-date').value=formatDateValue(next);$('#reminder-time').value=`${String(next.getHours()).padStart(2,'0')}:${String(next.getMinutes()).padStart(2,'0')}`;
  $('#reminder-date-field').hidden=false;$('#reminder-form-title').textContent='新增事项';$('#save-reminder').textContent='添加提醒';$('#cancel-reminder-edit').hidden=true;
  window.syncReminderPickers();
}
function editReminder(item){
  editingReminderId=item.id;clearReminderErrors();$('#reminder-content').value=item.content;$('#reminder-note').value=item.note||'';$('#reminder-time').value=item.time;$('#reminder-date').value=item.date;
  $('#reminder-repeat').value=item.daily?'daily':'once';$('#reminder-date-field').hidden=item.daily;$('#reminder-form-title').textContent='编辑事项';$('#save-reminder').textContent='保存修改';$('#cancel-reminder-edit').hidden=false;$('#reminder-content').focus();
  window.syncReminderPickers();
}
$('#reminder-repeat').onchange=()=>{$('#reminder-date-field').hidden=$('#reminder-repeat').value==='daily';};
$('#cancel-reminder-edit').onclick=()=>reminderDialog.open ? reminderDialog.close() : resetReminderForm;
$('#reminder-form').onsubmit=async event=>{
  event.preventDefault();clearReminderErrors();
  if(reminderSavePending)return;
  const old=reminders.find(item=>item.id===editingReminderId);
  const item={...old,id:old?.id||crypto.randomUUID(),content:$('#reminder-content').value.trim(),note:$('#reminder-note').value.trim(),date:$('#reminder-date').value,time:$('#reminder-time').value,daily:$('#reminder-repeat').value==='daily'};
  const errors=ReminderModel.validateReminder(item);
  // Editing the text of an existing past reminder does not reschedule it.
  if(old && old.date===item.date && old.time===item.time && old.daily===item.daily && ReminderModel.targetDate(item)) delete errors.date;
  for(const [field,message] of Object.entries(errors)){$(`#reminder-${field}-error`).textContent=message;$(`#reminder-${field}`).setAttribute('aria-invalid','true');}
  if(Object.keys(errors).length){$(`#reminder-${Object.keys(errors)[0]}`).focus();return;}
  if(old && (old.date!==item.date||old.time!==item.time||old.daily!==item.daily)){delete item.notifiedOn;delete item.completedOn;}
  const next=old?reminders.map(r=>r.id===old.id?item:r):[...reminders,item];
  if (await saveReminders(next)) {
    if (reminderDialog.open) reminderDialog.close();
    else resetReminderForm();
    workbenchFeedback(old?'提醒已更新':'提醒已添加');
  } else if (reminderDialog.open) {
    reminderDialog.querySelector('[role="alert"]').hidden = false;
  }
};
$('#delete-reminder-dialog form').addEventListener('submit',async event=>{
  if(event.submitter?.value==='delete'){
    event.preventDefault();
    if(reminderSavePending)return;
    const id=deletingReminderId;
    $('#delete-reminder-error').hidden=true;
    if(await saveReminders(reminders.filter(item=>item.id!==id))){
      if(editingReminderId===id)resetReminderForm();
      $('#delete-reminder-dialog').close('delete');
      workbenchFeedback('提醒已删除');
    }else{
      $('#delete-reminder-error').textContent='删除失败，请重试。';
      $('#delete-reminder-error').hidden=false;
    }
  }
});
$('#delete-reminder-dialog').addEventListener('cancel',event=>{if(reminderSavePending)event.preventDefault();});
$('#delete-reminder-dialog').addEventListener('close',()=>{
  const row=[...document.querySelectorAll('.reminder-item')].find(row=>row.dataset.reminderId===deletingReminderId);
  (row?.querySelector('.reminder-delete')||document.querySelector('.reminder-delete')||$('#reminder-content')).focus({preventScroll:true});
  deletingReminderId=null;
});
hideExpiredToggle.checked=localStorage.getItem(storageKeys.hideExpired)==='true';
hideExpiredToggle.onchange=()=>{localStorage.setItem(storageKeys.hideExpired,String(hideExpiredToggle.checked));renderReminders();};
$('#about-open').onclick=()=>$('#about-dialog').showModal();
window.desktopPet.onOpenOperatorDetail(selection=>showOperatorDetail(selection.operatorId,selection.actionId));
window.desktopPet.onOpenReminders(()=>setActiveView('reminders'));
window.desktopPet.onRemindersChanged(items => {
  if (reminderSavePending) { queuedReminderUpdate = items; return; }
  persistedReminders = items;
  reminders = items;
  refreshReminderViews();
});
resetReminderForm();
Promise.all([window.desktopPet.getOperators(), window.desktopPet.getReminders(reminders)]).then(([data, savedReminders])=>{
  reminders = savedReminders;
  persistedReminders = savedReminders;
  localStorage.setItem(storageKeys.reminders, JSON.stringify(reminders));
  appliedActionId = data.selectedActionId;
  appliedOperatorId = data.petActive ? data.selectedOperatorId : null;
  operators=data.operators;uiAssets=data.assets||{};selectedOperatorId=data.selectedOperatorId;selectedActionId=data.selectedActionId||'relax';
  document.querySelectorAll('[data-about-icon]').forEach(icon => { icon.src = uiAssets[icon.dataset.aboutIcon]; });
  renderCategoryTabs();renderOperatorGrid();renderWorkbench();renderReminders();
  setInterval(renderReminders,30000);
}).catch(()=>workbenchFeedback('主面板数据加载失败，请重新打开主面板。'));
