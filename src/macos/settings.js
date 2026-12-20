{
  const panel = document.querySelector('#settings-dock-auto-hide').closest('section');
  panel.insertAdjacentHTML('beforeend', `
    <label class="setting-row"><span><strong>隐藏 Dock 图标，常驻菜单栏</strong></span><input id="settings-menu-bar-only" type="checkbox" role="switch"></label>
  `);
  const toggle = panel.querySelector('#settings-menu-bar-only');
  const sync = preferences => { toggle.checked = preferences.menuBarOnly; };
  window.desktopPet.onPreferences(sync);
  window.desktopPet.getPreferences().then(sync).catch(() => workbenchFeedback('无法读取菜单栏设置。'));
  toggle.addEventListener('change', async () => {
    const menuBarOnly = toggle.checked;
    try {
      await window.desktopPet.setPreferences({menuBarOnly});
    } catch {
      toggle.checked = !menuBarOnly;
      workbenchFeedback('菜单栏设置未能保存，请重试。');
    }
  });
}
