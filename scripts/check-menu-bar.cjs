// Run with node on macOS or Windows. Only the test profile survives relaunch.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');

const windows = process.platform === 'win32';
if (!windows && process.platform !== 'darwin') process.exit(0);

if (!process.versions.electron) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lappy-menu-bar-'));
  const phases = windows ? ['default', 'relaunch'] : ['default', 'enabled', 'disabled'];
  for (const phase of phases) {
    const result = spawnSync(require('electron'), [__filename, profile, phase], {stdio:'inherit', timeout:20000});
    assert.equal(result.status, 0, phase);
  }
} else {
  const { app, BrowserWindow, screen, Tray } = require('electron');
  const [, , profile, phase] = process.argv;
  app.setPath('userData', profile);
  os.homedir = () => profile;
  const trays = [];
  const setToolTip = Tray.prototype.setToolTip;
  Tray.prototype.setToolTip = function (label) {
    trays.push(this);
    return setToolTip.call(this, label);
  };
  require('../src/main.js');

  app.whenReady().then(async () => {
    const win = BrowserWindow.getAllWindows()[0];
    const run = code => win.webContents.executeJavaScript(code);
    if (win.webContents.isLoading()) await once(win.webContents, 'did-finish-load');
    await run("document.querySelector('.nav-item[data-view=settings]').click()");
    const toggle = "document.querySelector('#settings-menu-bar-only')";
    if (windows) {
      assert.equal(await run(toggle), null);
      const saved = await run('window.desktopPet.setPreferences({menuBarOnly:true})');
      assert.ok(!Object.hasOwn(saved, 'menuBarOnly'));
    } else {
      assert.ok(await run(toggle + '.checkVisibility()'));
    }

    async function check(enabled) {
      const preferences = await run('window.desktopPet.getPreferences()');
      assert.equal(preferences.menuBarOnly, enabled);
      assert.equal(await run(toggle + '.checked'), enabled);
      assert.equal(app.dock.isVisible(), !enabled);
      assert.equal(trays.filter(icon => !icon.isDestroyed()).length, Number(enabled));
      assert.ok(win.isVisible());
    }

    if (!windows) await check(phase === 'enabled');
    const area = windows ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
      : screen.getPrimaryDisplay().workArea;
    const bounds = {
      x: area.x + Math.min(40, Math.max(0, area.width - 1180)),
      y: area.y + Math.min(32, Math.max(0, area.height - 790)),
      width: Math.min(area.width, 1180),
      height: Math.min(area.height, 790)
    };
    const expectedPath = path.join(profile, 'expected-window.json');
    if (phase !== 'default') {
      assert.deepEqual(win.getBounds(), JSON.parse(fs.readFileSync(expectedPath)), 'restore after relaunch');
    }
    if (phase === 'default') {
      assert.deepEqual(win.getSize(), [Math.min(1020, area.width), Math.min(740, area.height)]);
      win.setBounds(bounds);
      await wait(650);
      // Native borders and DPI scaling can round the requested bounds.
      const actual = win.getBounds();
      fs.writeFileSync(expectedPath, JSON.stringify(actual));
      const saved = JSON.parse(fs.readFileSync(path.join(profile, 'manager-window.json'), 'utf8'));
      assert.deepEqual(saved, actual, 'save before the app quits');
    }
    if (windows) {
      const normal = win.getNormalBounds();
      win.close();
      await wait(200);
      assert.ok(!win.isDestroyed() && !win.isVisible());
      trays[0].emit('double-click', {});
      assert.ok(win.isVisible());
      assert.deepEqual(win.getBounds(), normal, 'restore after hiding to the Windows tray');
      if (phase === 'default') {
        const maximized = once(win, 'maximize');
        win.maximize();
        await maximized;
      }
    } else if (phase === 'default') {
      for (const enabled of [true, false, true]) {
        await run(toggle + '.click()');
        await check(enabled);
      }
      await run('window.desktopPet.setPreferences({petAlwaysOnTop:false})');
      await check(true);
    } else if (phase === 'enabled') {
      assert.ok(trays[0].getBounds().width > 0);
      win.close();
      await wait(200);
      assert.ok(!win.isDestroyed() && !win.isVisible());
      trays[0].emit('click', {});
      await check(true);
      assert.deepEqual(win.getBounds(), bounds, 'restore after hiding to menu bar');
      await run(toggle + '.click()');
      await check(false);
    } else {
      const closed = once(win, 'closed');
      win.close();
      await closed;
      assert.ok(app.dock.isVisible());
      app.emit('activate');
      const reopened = BrowserWindow.getAllWindows()[0];
      assert.deepEqual(reopened.getBounds(), bounds, 'restore after closing in Dock mode');
    }
    console.log('PASS menu bar:', phase);
    app.quit();
  }).catch(error => { console.error(error); app.exit(1); });
}
