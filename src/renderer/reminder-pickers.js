/* App-owned popovers keep reminder controls on the same frosted surface. */
(() => {
  const form = document.querySelector('#reminder-form');
  const pad = value => String(value).padStart(2, '0');
  const dateValue = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const icons = {
    time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    date: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/>',
    repeat: '<path d="m6 9 6 6 6-6"/>'
  };
  const pickers = [];
  function button(text, action, className = '') {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = text;
    element.className = className;
    element.addEventListener('click', action);
    return element;
  }

  for (const kind of ['time', 'date', 'repeat']) {
    const input = document.querySelector(`#reminder-${kind}`);
    const wrapper = document.createElement('span');
    wrapper.className = 'reminder-picker-field';
    if (kind === 'repeat') input.closest('.reminder-select').replaceWith(wrapper);
    else input.replaceWith(wrapper);
    wrapper.append(input);
    const trigger = button('', event => {
      event.preventDefault();
      menu.matches(':popover-open') ? menu.hidePopover() : open();
    });
    trigger.id = `reminder-${kind}-trigger`;
    trigger.className = kind === 'repeat' ? 'reminder-picker-value' : 'reminder-picker-icon';
    trigger.innerHTML = `${kind === 'repeat' ? '<span></span>' : ''}<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[kind]}</svg>`;
    trigger.setAttribute('aria-label', { time: '选择提醒时间', date: '选择提醒日期', repeat: '重复类型' }[kind]);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    wrapper.append(trigger);
    if (kind === 'repeat') {
      input.hidden = true;
    } else {
      input.type = 'text';
      input.placeholder = kind === 'time' ? 'HH:mm' : 'YYYY-MM-DD';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.addEventListener('click', () => { if (!menu.matches(':popover-open')) open(false); });
      input.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); open(); }
      });
      input.addEventListener('input', () => { if (menu.matches(':popover-open')) menu.hidePopover(); });
    }
    const menu = document.createElement('div');
    menu.id = `reminder-${kind}-menu`;
    menu.className = `reminder-picker-menu reminder-picker-menu--${kind}`;
    menu.setAttribute('popover', 'auto');
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', trigger.getAttribute('aria-label'));
    trigger.setAttribute('aria-controls', menu.id);
    trigger.setAttribute('popovertarget', menu.id);
    // Top-layer popovers escape the form's rounded clipping and backdrop layer.
    document.querySelector('#reminder-form').append(menu);
    function position() {
      if (!menu.matches(':popover-open')) return;
      const rect = wrapper.getBoundingClientRect();
      const bounds = menu.getBoundingClientRect();
      const below = innerHeight - rect.bottom - 16;
      const above = rect.top - 16;
      const useAbove = below < bounds.height && above > below;
      menu.style.maxHeight = `${Math.max(80, useAbove ? above : below)}px`;
      menu.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - bounds.width - 8))}px`;
      menu.style.top = `${useAbove ? Math.max(8, rect.top - menu.offsetHeight - 8) : rect.bottom + 8}px`;
    }
    function commit(value, close = true) {
      if (input.disabled) return;
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
      if (close) { menu.hidePopover(); trigger.focus({ preventScroll: true }); }
    }
    function sync() {
      if (kind === 'repeat') trigger.querySelector('span').textContent = input.value === 'daily' ? '每天' : '单次';
    }
    function list(values, value, label, select) {
      const column = document.createElement('div');
      column.className = 'reminder-picker-list';
      column.setAttribute('role', 'listbox');
      column.setAttribute('aria-label', label);
      for (const [key, text] of values) {
        const option = button(text, () => select(key));
        option.dataset.value = key;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(key === value));
        option.tabIndex = key === value ? 0 : -1;
        column.append(option);
      }
      column.addEventListener('keydown', event => {
        const options = [...column.children];
        const index = options.indexOf(document.activeElement);
        const delta = { ArrowDown: 1, ArrowUp: -1, Home: -index, End: options.length - index - 1 }[event.key];
        if (delta === undefined) return;
        event.preventDefault();
        const next = options[(index + delta + options.length) % options.length];
        for (const option of options) option.tabIndex = option === next ? 0 : -1;
        next.focus();
      });
      return column;
    }
    function renderTime() {
      const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(input.value);
      const parts = valid ? input.value.split(':') : [pad(new Date().getHours()), '00'];
      const columns = document.createElement('div');
      columns.className = 'reminder-time-columns';
      for (const [index, count, label] of [[0, 24, '时'], [1, 60, '分']]) {
        const section = document.createElement('div');
        const title = document.createElement('span');
        title.className = 'reminder-picker-caption';
        title.textContent = label;
        const column = list(Array.from({ length: count }, (_, value) => [pad(value), pad(value)]), parts[index], label, value => {
          parts[index] = value;
          commit(parts.join(':'), false);
          for (const option of column.children) {
            option.setAttribute('aria-selected', String(option.dataset.value === value));
            option.tabIndex = option.dataset.value === value ? 0 : -1;
          }
        });
        section.append(title, column);
        columns.append(section);
      }
      menu.replaceChildren(columns);
    }
    function renderDate(shown, focused) {
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(input.value) ? new Date(`${input.value}T12:00:00`) : new Date();
      const selected = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
      const month = shown || new Date(selected.getFullYear(), selected.getMonth(), 1);
      const header = document.createElement('div');
      header.className = 'reminder-calendar-header';
      const title = document.createElement('strong');
      title.textContent = `${month.getFullYear()}年${month.getMonth() + 1}月`;
      title.setAttribute('aria-live', 'polite');
      const previous = button('‹', () => { renderDate(new Date(month.getFullYear(), month.getMonth() - 1, 1)); menu.querySelector('[aria-label="上个月"]').focus(); });
      const next = button('›', () => { renderDate(new Date(month.getFullYear(), month.getMonth() + 1, 1)); menu.querySelector('[aria-label="下个月"]').focus(); });
      previous.setAttribute('aria-label', '上个月');
      next.setAttribute('aria-label', '下个月');
      header.append(title, previous, next);
      const weekdays = document.createElement('div');
      weekdays.className = 'reminder-calendar-weekdays';
      weekdays.setAttribute('aria-hidden', 'true');
      for (const day of ['日', '一', '二', '三', '四', '五', '六']) {
        const label = document.createElement('span'); label.textContent = day; weekdays.append(label);
      }
      const grid = document.createElement('div');
      grid.className = 'reminder-calendar-grid';
      const first = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
      const focusValue = focused || (selected.getFullYear() === month.getFullYear() && selected.getMonth() === month.getMonth() ? dateValue(selected) : dateValue(month));
      for (let index = 0; index < 42; index++) {
        const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + index);
        const value = dateValue(date);
        const day = button(String(date.getDate()), () => commit(value));
        day.dataset.date = value;
        day.setAttribute('aria-label', `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`);
        day.setAttribute('aria-pressed', String(value === input.value));
        if (value === dateValue(new Date())) day.setAttribute('aria-current', 'date');
        day.classList.toggle('outside-month', date.getMonth() !== month.getMonth());
        day.tabIndex = value === focusValue ? 0 : -1;
        grid.append(day);
      }
      grid.addEventListener('keydown', event => {
        const current = event.target.dataset.date;
        if (!current) return;
        const date = new Date(`${current}T12:00:00`);
        const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -date.getDay(), End: 6 - date.getDay() }[event.key];
        if (delta !== undefined) date.setDate(date.getDate() + delta);
        else if (['PageUp', 'PageDown'].includes(event.key)) {
          const day = date.getDate();
          date.setDate(1); date.setMonth(date.getMonth() + (event.key === 'PageUp' ? -1 : 1));
          date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
        } else return;
        event.preventDefault();
        renderDate(new Date(date.getFullYear(), date.getMonth(), 1), dateValue(date));
        menu.querySelector(`[data-date="${dateValue(date)}"]`).focus();
      });
      menu.replaceChildren(header, weekdays, grid, button('今天', () => commit(dateValue(new Date())), 'reminder-picker-done'));
    }
    function open(focus = true) {
      if (input.disabled) return;
      menu.style.maxHeight = '';
      if (kind === 'time') renderTime();
      else if (kind === 'date') renderDate();
      else menu.replaceChildren(list([['once', '单次'], ['daily', '每天']], input.value, '重复类型', value => commit(value)));
      menu.showPopover();
      position();
      for (const option of menu.querySelectorAll('[aria-selected="true"]')) option.parentElement.scrollTop = option.offsetTop - option.parentElement.offsetTop - 72;
      if (focus) menu.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
    }
    menu.addEventListener('toggle', () => trigger.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); menu.hidePopover(); trigger.focus({ preventScroll: true }); }
    });
    document.addEventListener('focusin', event => {
      if (menu.matches(':popover-open') && !menu.contains(event.target) && !wrapper.contains(event.target)) menu.hidePopover();
    });
    input.addEventListener('change', sync);
    window.addEventListener('resize', position);
    document.addEventListener('scroll', event => { if (!menu.contains(event.target)) position(); }, true);
    pickers.push({ sync, menu, input });
    sync();
  }
  window.syncReminderPickers = () => {
    for (const picker of pickers) { picker.sync(); if (picker.menu.matches(':popover-open')) picker.menu.hidePopover(); }
  };
  form.addEventListener('reset', () => queueMicrotask(window.syncReminderPickers));
  new MutationObserver(() => {
    if (document.body.dataset.view !== 'reminders') window.syncReminderPickers();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
})();
