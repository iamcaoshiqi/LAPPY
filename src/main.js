const { app, BrowserWindow, ipcMain, screen, Menu, Tray, nativeTheme } = require("electron");
const fs = require("node:fs");
const { once } = require("node:events");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createReminderService } = require('./reminder-service');
const { createReminderWindow } = require('./reminder-window');
const { managerWindowBounds, managerContentZoom, fitManagerBounds, roundedPetMenuShape } = require('./windows-window');

const isWindows = process.platform === "win32";
const isMacOS = process.platform === "darwin";

const logDir = process.platform === 'win32'
  ? path.join(app.getPath('userData'), 'logs')
  : path.join(os.homedir(), "Library", "Logs", "Desktop Lappland");
const logFile = path.join(logDir, "main.log");

function writeLog(message, details) {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const suffix = details === undefined ? "" : ` ${typeof details === "string" ? details : JSON.stringify(details)}`;
    fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${message}${suffix}\n`);
  } catch {
    // Logging must never prevent app launch.
  }
}

writeLog("main:start", {
  packaged: app.isPackaged,
  argv: process.argv,
  resourcesPath: process.resourcesPath
});

process.on("uncaughtException", (error) => {
  writeLog("process:uncaughtException", error.stack || error.message);
});

process.on("unhandledRejection", (reason) => {
  writeLog("process:unhandledRejection", reason && reason.stack ? reason.stack : String(reason));
});

function getResourceDir(...segments) {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "app.asar.unpacked", "资源", ...segments);
  }

  return path.join(__dirname, "..", "资源", ...segments);
}

const { createOperatorCatalog } = require('./operator-catalog');
const operators = createOperatorCatalog(path.join(__dirname, '..'), getResourceDir());

let managerWindow;
let petWindow;
let activeFocus = null;
let petMenuWindow;
let petMenuReady = false;
let pendingMenuPosition;
let tray;
let reminderPresenter;
let reminderCheckTimer;
let selectedOperatorId = "lappland";
let selectedActionId = "relax";
const reminderService = createReminderService({
  filePath: path.join(app.getPath('userData'), 'reminders.json'),
  notify: showPetReminder,
  onChange: reminders => {
    if (managerWindow && !managerWindow.isDestroyed()) managerWindow.webContents.send('reminders:changed', reminders);
  },
  onError: error => writeLog('reminder:error', error.message)
});
const preferencesPath = path.join(app.getPath("userData"), "appearance.json");
let hasSavedPreferences = false;
const macPreferences = isMacOS ? require("./macos/preferences") : null;
let appPreferences = { appearance: "system", petAlwaysOnTop: true, ...macPreferences?.read() };
try {
  const saved = JSON.parse(fs.readFileSync(preferencesPath, "utf8"));
  hasSavedPreferences = true;
  if (["system", "light", "dark"].includes(saved.appearance)) appPreferences.appearance = saved.appearance;
  if (typeof saved.petAlwaysOnTop === "boolean") appPreferences.petAlwaysOnTop = saved.petAlwaysOnTop;
  Object.assign(appPreferences, macPreferences?.read(saved));
} catch { /* First launch or unreadable preferences: use defaults. */ }
nativeTheme.themeSource = appPreferences.appearance;
let petAlwaysOnTop = appPreferences.petAlwaysOnTop;
function preferencesSnapshot() {
  return { ...appPreferences, hasSavedPreferences, resolvedAppearance: nativeTheme.shouldUseDarkColors ? "dark" : "light" };
}
// Native backing color matches --wb-surface before Chromium presents a frame.
function petMenuSurfaceColor() {
  return nativeTheme.shouldUseDarkColors ? "#252525" : "#fcf9f5";
}

function broadcastPreferences() {
  if (isWindows && petMenuWindow && !petMenuWindow.isDestroyed()) {
    petMenuWindow.setBackgroundColor(petMenuSurfaceColor());
  }
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send("app:preferences", preferencesSnapshot());
}
function saveAppPreferences(update) {
  const next = { ...appPreferences };
  if (["system", "light", "dark"].includes(update?.appearance)) next.appearance = update.appearance;
  if (typeof update?.petAlwaysOnTop === "boolean") next.petAlwaysOnTop = update.petAlwaysOnTop;
  if (isMacOS) Object.assign(next, macPreferences.read(update, appPreferences));
  fs.mkdirSync(path.dirname(preferencesPath), { recursive: true });
  fs.writeFileSync(preferencesPath + ".tmp", JSON.stringify(next));
  try {
    macPreferences?.apply(next, appPreferences, createTray, destroyTray);
    fs.renameSync(preferencesPath + ".tmp", preferencesPath);
  } catch (error) {
    macPreferences?.apply(appPreferences, next, createTray, destroyTray);
    throw error;
  }
  appPreferences = next;
  hasSavedPreferences = true;
  nativeTheme.themeSource = next.appearance;
  petAlwaysOnTop = next.petAlwaysOnTop;
  applyPetAlwaysOnTop();
  broadcastPreferences();
  return preferencesSnapshot();
}
nativeTheme.on("updated", broadcastPreferences);
let petDragOffset = null;
let petDragTimer = null;
let isQuitting = false;

const petMenuBounds = {
  width: 268,
  height: 320,
  gap: 20
};

const petWindowSize = {
  width: 656,
  height: 547
};

const fallbackPetBodyBounds = {
  left: 138,
  top: 0,
  width: 168,
  height: 339
};

const gotSingleInstanceLock = app.requestSingleInstanceLock();
writeLog("singleInstanceLock", { gotSingleInstanceLock });

if (!gotSingleInstanceLock) {
  writeLog("singleInstanceLock:quit");
  app.quit();
}

function getSelectedOperator() {
  return operators.find((operator) => operator.id === selectedOperatorId) || operators[0];
}

function getCurrentSelection() {
  return {
    operatorId: selectedOperatorId,
    actionId: selectedActionId,
    petActive: Boolean(petWindow && !petWindow.isDestroyed())
  };
}

function getAppIconPath() {
  return getResourceDir("App icon.ico");
}

function sendPetSelection() {
  const selection = getCurrentSelection();
  if (managerWindow && !managerWindow.isDestroyed()) managerWindow.webContents.send("pet:selection", selection);
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send("pet:selection", selection);
  }
  if (petMenuWindow && !petMenuWindow.isDestroyed()) {
    petMenuWindow.webContents.send("pet:selection", selection);
  }
}

async function showPetReminder(reminder) {
  if (isQuitting) throw new Error('Application is closing');
  const started = performance.now();
  const coldPet = !petWindow || petWindow.isDestroyed();
  const due = Date.parse(`${reminder.date}T${reminder.time}:00`);
  writeLog('reminder:requested', {id:reminder.id, coldPet, dueLagMs:Number.isFinite(due) ? Date.now() - due : undefined});
  const operator = reminder.operatorId || selectedOperatorId;
  const action = reminder.actionId || selectedActionId;
  if (coldPet || operator !== selectedOperatorId || action !== selectedActionId) {
    createPetWindow(operator, action);
  } else if (!petWindow.isVisible() || petWindow.isMinimized()) {
    if (petWindow.isMinimized()) petWindow.restore();
    petWindow.showInactive();
  }
  await reminderPresenter.show(reminder);
  writeLog('reminder:shown', {id:reminder.id, time:reminder.time, waitMs:Math.round(performance.now() - started)});
}

function applyPetAlwaysOnTop() {
  reminderPresenter?.setAlwaysOnTop(petAlwaysOnTop);
  if (!petWindow || petWindow.isDestroyed()) {
    return;
  }

  if (petAlwaysOnTop) {
    petWindow.setAlwaysOnTop(true, "floating");
    if (petMenuWindow && !petMenuWindow.isDestroyed()) {
      petMenuWindow.setAlwaysOnTop(true, "floating");
    }
    return;
  }

  petWindow.setAlwaysOnTop(false);
  if (petMenuWindow && !petMenuWindow.isDestroyed()) {
    petMenuWindow.setAlwaysOnTop(false);
  }
}

function stopPetDragTimer() {
  if (petDragTimer) {
    clearInterval(petDragTimer);
    petDragTimer = null;
  }
}

function enforceWindowsPetSize() {
  if (!isWindows || !petWindow || petWindow.isDestroyed()) {
    return;
  }

  const bounds = petWindow.getBounds();
  if (bounds.width !== petWindowSize.width || bounds.height !== petWindowSize.height) {
    petWindow.setBounds({
      x: bounds.x,
      y: bounds.y,
      width: petWindowSize.width,
      height: petWindowSize.height
    }, false);
  }
}

function getPetBoundsInsideDisplay(bounds, petBodyBounds = fallbackPetBodyBounds) {
  const bodyBounds = petBodyBounds || fallbackPetBodyBounds;
  const { workArea } = screen.getDisplayMatching(bounds);
  const minX = workArea.x - bodyBounds.left;
  const maxX = workArea.x + workArea.width - bodyBounds.left - bodyBounds.width;
  const minY = workArea.y - bodyBounds.top;
  const maxY = workArea.y + workArea.height - bodyBounds.top - bodyBounds.height;

  return {
    ...bounds,
    x: Math.round(Math.min(Math.max(bounds.x, minX), maxX)),
    y: Math.round(Math.min(Math.max(bounds.y, minY), maxY))
  };
}

function keepPetInsideDisplay(petBodyBounds) {
  if ((!isMacOS && !activeFocus) || !petWindow || petWindow.isDestroyed()) {
    return;
  }

  const bounds = petWindow.getBounds();
  const nextBounds = getPetBoundsInsideDisplay(bounds, petBodyBounds);
  if (nextBounds.x !== bounds.x || nextBounds.y !== bounds.y) {
    petWindow.setPosition(nextBounds.x, nextBounds.y, false);
  }
}

function moveWindowsPetToCursor() {
  if (!isWindows || !petWindow || petWindow.isDestroyed() || !petDragOffset) {
    return;
  }

  const point = screen.getCursorScreenPoint();
  petWindow.setBounds({
    x: Math.round(point.x) - petDragOffset.x,
    y: Math.round(point.y) - petDragOffset.y,
    width: petWindowSize.width,
    height: petWindowSize.height
  }, false);
}

function getPetMenuPosition(petBodyBounds = fallbackPetBodyBounds) {
  if (!petWindow || petWindow.isDestroyed()) {
    return null;
  }

  const bounds = petWindow.getBounds();
  const { workArea } = screen.getDisplayMatching(bounds);
  const petVisual = {
    left: bounds.x + petBodyBounds.left,
    top: bounds.y + petBodyBounds.top,
    width: petBodyBounds.width,
    height: petBodyBounds.height
  };
  const petCenterX = petVisual.left + petVisual.width / 2;
  const petCenterY = petVisual.top + petVisual.height / 2;
  const workCenterX = workArea.x + workArea.width / 2;
  const workCenterY = workArea.y + workArea.height / 2;
  let x = petCenterX <= workCenterX
    ? petVisual.left + petVisual.width + petMenuBounds.gap
    : petVisual.left - petMenuBounds.width - petMenuBounds.gap;
  let y = petCenterY <= workCenterY
    ? petVisual.top + 48
    : petVisual.top + petVisual.height - petMenuBounds.height - 48;

  x = Math.min(Math.max(x, workArea.x), workArea.x + workArea.width - petMenuBounds.width);
  y = Math.min(Math.max(y, workArea.y), workArea.y + workArea.height - petMenuBounds.height);

  return {
    x: Math.round(x),
    y: Math.round(y)
  };
}

function hidePetMenuWindow(reason = "dismiss") {
  pendingMenuPosition = null;
  if (petMenuWindow && !petMenuWindow.isDestroyed() && petMenuWindow.isVisible()) {
    petMenuWindow.hide();
    if (isWindows) writeLog("pet-menu:hide", reason);
  }
}

function dismissMenuOnOutsideFocus() {
  const menu = petMenuWindow;
  if (!menu || menu.isDestroyed() || (!pendingMenuPosition && !menu.isVisible())) return;
  // blur precedes focus on the destination window. A press on the pet is
  // internal to this pair, even before its contextmenu event has arrived.
  setImmediate(() => {
    if (menu !== petMenuWindow || menu.isDestroyed()) return;
    const focused = BrowserWindow.getFocusedWindow();
    if (focused !== menu && focused !== petWindow) hidePetMenuWindow("outside-focus");
  });
}

function attachWindowDiagnostics(windowRef, label) {
  const contents = windowRef.webContents;
  contents.on("console-message", (_event, level, message, line, sourceId) => {
    writeLog(`${label}:console`, { level, message, line, sourceId });
  });
  contents.on("preload-error", (_event, preloadPath, error) => {
    writeLog(`${label}:preload-error`, {
      preloadPath,
      error: error.stack || error.message
    });
  });
  contents.on("did-fail-load", (_event, code, description, url) => {
    writeLog(`${label}:did-fail-load`, { code, description, url });
  });
  contents.on("render-process-gone", (_event, details) => {
    writeLog(`${label}:render-process-gone`, details);
  });
  contents.on("did-finish-load", () => {
    writeLog(`${label}:did-finish-load`);
    contents.executeJavaScript(`
      ({
        url: location.href,
        readyState: document.readyState,
        bodyText: document.body ? document.body.innerText.slice(0, 500) : "",
        childCount: document.body ? document.body.children.length : 0
      })
    `, true).then((snapshot) => {
      writeLog(`${label}:dom-snapshot`, snapshot);
    }).catch((error) => {
      writeLog(`${label}:dom-snapshot-error`, error.stack || error.message);
    });
  });
}

function revealPetMenu() {
  if (!petMenuReady || !pendingMenuPosition) return;
  const {x, y} = pendingMenuPosition;
  pendingMenuPosition = null;
  const keepPetFocus = isWindows && petWindow?.isFocused();
  if (petMenuWindow.isVisible()) {
    if (!keepPetFocus && !petMenuWindow.isFocused()) petMenuWindow.focus();
    return;
  }
  const [previousX, previousY] = petMenuWindow.getPosition();
  if (previousX !== x || previousY !== y) petMenuWindow.setPosition(x, y, false);
  if (keepPetFocus) petMenuWindow.showInactive();
  else petMenuWindow.show();
  if (isWindows) writeLog("pet-menu:show", {x, y, keepPetFocus});
}

function preparePetMenuWindow(position) {
  if (!position || (petMenuWindow && !petMenuWindow.isDestroyed())) return;
  const menu = new BrowserWindow({
    ...position,
    title: "Desktop Pet Menu",
    // Keep the popup above its pet throughout Windows activation changes.
    ...(isWindows ? {parent: petWindow, thickFrame: false} : {}),
    width: petMenuBounds.width,
    height: petMenuBounds.height,
    frame: false,
    transparent: !isWindows,
    resizable: false,
    hasShadow: false,
    alwaysOnTop: petAlwaysOnTop,
    skipTaskbar: true,
    show: false,
    backgroundColor: isWindows ? petMenuSurfaceColor() : "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js")
    }
  });

  if (isWindows) {
    // Chromium converts this region to device pixels for the current display.
    // Reapply after moving the hidden menu to a different DPI, before showing it.
    let shapeScale;
    const updateShape = () => {
      const scale = screen.getDisplayMatching(menu.getBounds()).scaleFactor;
      if (shapeScale === scale) return;
      menu.setShape(roundedPetMenuShape(petMenuBounds.width, petMenuBounds.height));
      shapeScale = scale;
    };
    updateShape();
    menu.on("move", updateShape);
    screen.on("display-metrics-changed", updateShape);
    menu.once("closed", () => screen.removeListener("display-metrics-changed", updateShape));
  }
  petMenuWindow = menu;
  petMenuReady = false;
  menu.on("blur", dismissMenuOnOutsideFocus);
  menu.on("closed", () => {
    if (petMenuWindow !== menu) return;
    petMenuWindow = null;
    petMenuReady = false;
    pendingMenuPosition = null;
  });
  attachWindowDiagnostics(menu, "pet-menu");
  // Reveal only after Electron has a frame and the menu has its actions and theme.
  Promise.all([once(menu, 'ready-to-show'), once(menu.webContents.ipc, 'pet:menu-ready')]).then(() => {
    if (petMenuWindow !== menu || menu.isDestroyed()) return;
    petMenuReady = true;
    revealPetMenu();
  });
  menu.loadFile(path.join(__dirname, "pet-menu", "menu.html")).catch(error => {
    writeLog("pet-menu:load-error", error.message);
    if (!menu.isDestroyed()) menu.destroy();
  });
}

function showPetMenuWindow(petBodyBounds) {
  pendingMenuPosition = getPetMenuPosition(petBodyBounds);
  preparePetMenuWindow(pendingMenuPosition);
  revealPetMenu();
}

function sendManagerDetailRequest() {
  if (managerWindow && !managerWindow.isDestroyed()) {
    writeLog("manager:detail-request");
    managerWindow.show();
    managerWindow.focus();
    managerWindow.webContents.send("manager:open-operator-detail", {
      operatorId: selectedOperatorId,
      actionId: selectedActionId
    });
  }
}

const managerBoundsPath = path.join(app.getPath("userData"), "manager-window.json");

function restoreManagerBounds() {
  try {
    const bounds = JSON.parse(fs.readFileSync(managerBoundsPath, "utf8"));
    const { x, y, width, height } = bounds;
    if ([x, y, width, height].every(n => Number.isInteger(n) && Math.abs(n) < 2 ** 31)
        && width > 0 && height > 0) {
      return fitManagerBounds(bounds, screen.getDisplayMatching(bounds).workArea);
    }
  } catch (error) {
    if (error.code !== "ENOENT") writeLog("manager:restore-error", error.message);
  }
  const display = isWindows
    ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    : screen.getPrimaryDisplay();
  return managerWindowBounds(display.workArea);
}

function rememberManagerBounds(window, fitToDisplay) {
  let displayId = isMacOS ? screen.getDisplayMatching(window.getBounds()).id : null;
  let timer;
  function save() {
    clearTimeout(timer);
    try {
      const bounds = window.getNormalBounds();
      fs.writeFileSync(managerBoundsPath + ".tmp", JSON.stringify(bounds));
      fs.renameSync(managerBoundsPath + ".tmp", managerBoundsPath);
    } catch (error) {
      writeLog("manager:save-error", error.message);
    }
  }
  function scheduleSave() {
    clearTimeout(timer);
    if (isWindows) {
      timer = setTimeout(save, 400);
      return;
    }
    // On macOS 'moved' fires continuously. Let the drag cross the display edge.
    timer = setTimeout(() => {
      const display = screen.getDisplayMatching(window.getBounds());
      if (display.id !== displayId) {
        displayId = display.id;
        fitToDisplay();
      }
      save();
    }, 400);
  }
  window.on("move", scheduleSave);
  window.on("resize", scheduleSave);
  window.on("close", save);
  window.once("closed", () => clearTimeout(timer));
}

function createManagerWindow() {
  writeLog("manager:create");
  managerWindow = new BrowserWindow({
    width: 1020,
    height: 740,
    minWidth: 1020,
    minHeight: 740,
    title: "Lappy",
    backgroundColor: "#f4f4f4",
    ...(isWindows || isMacOS ? restoreManagerBounds() : {}),
    ...(isWindows ? {icon: getAppIconPath()} : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.js")
    }
  });

  if (isWindows || isMacOS) {
    const window = managerWindow;
    if (isWindows) window.setMenu(null);
    const fitContent = () => {
      const [width, height] = window.getContentSize();
      if (width > 0 && height > 0) window.webContents.setZoomFactor(managerContentZoom(width, height));
    };
    const fitToDisplay = () => {
      if (window.isDestroyed() || window.isMinimized()) return;
      const bounds = window.getBounds();
      const {minWidth, minHeight, ...next} = fitManagerBounds(bounds, screen.getDisplayMatching(bounds).workArea);
      const minimum = window.getMinimumSize();
      if (minimum[0] !== minWidth || minimum[1] !== minHeight) window.setMinimumSize(minWidth, minHeight);
      if (!window.isMaximized() && !window.isFullScreen() && Object.keys(next).some(key => next[key] !== bounds[key])) {
        window.setBounds(next);
      }
      fitContent();
    };
    window.on('resize', fitContent);
    if (isWindows) window.on('moved', fitToDisplay);
    rememberManagerBounds(window, fitToDisplay);
    window.on('show', fitToDisplay);
    window.on('restore', fitToDisplay);
    window.on('unmaximize', fitToDisplay);
    window.webContents.on('did-finish-load', fitContent);
    screen.on('display-metrics-changed', fitToDisplay);
    screen.on('display-removed', fitToDisplay);
    window.once('closed', () => {
      screen.removeListener('display-metrics-changed', fitToDisplay);
      screen.removeListener('display-removed', fitToDisplay);
    });
    fitContent();
  }

  managerWindow.on("close", (event) => {
    // Keep the sole timer and its daily totals alive for the desktop controls.
    if ((tray || (activeFocus && petWindow)) && !isQuitting) {
      writeLog("manager:hide");
      event.preventDefault();
      managerWindow.hide();
    }
  });

  managerWindow.on("closed", () => {
    writeLog("manager:closed");
    managerWindow = null;
    activeFocus = null;
  });

  attachWindowDiagnostics(managerWindow, "manager");

  const managerHtml = path.join(__dirname, "renderer", "index.html");
  writeLog("manager:load-file", managerHtml);
  managerWindow.loadFile(managerHtml).catch((error) => {
    writeLog("manager:load-file-error", error.stack || error.message);
  });
}

function showManagerWindow() {
  writeLog("manager:show-request", {
    exists: Boolean(managerWindow),
    destroyed: managerWindow ? managerWindow.isDestroyed() : null
  });
  if (!managerWindow || managerWindow.isDestroyed()) {
    createManagerWindow();
    return;
  }

  if (managerWindow.isMinimized()) {
    managerWindow.restore();
  }
  managerWindow.show();
  managerWindow.focus();
  writeLog("manager:shown", {
    visible: managerWindow.isVisible(),
    bounds: managerWindow.getBounds()
  });
}

function destroyTray() {
  if (tray) {
    tray.destroy();
    tray = null;
  }
}

function quitApp() {
  isQuitting = true;
  destroyTray();
  app.quit();
}

function createTray() {
  if (tray) return;

  const menu = Menu.buildFromTemplate([
    {
      label: "打开主面板",
      click: showManagerWindow
    },
    {
      label: "退出",
      click: quitApp
    }
  ]);

  if (isMacOS) {
    tray = macPreferences.createMenuBarItem(menu, showManagerWindow);
  } else {
    tray = new Tray(getAppIconPath());
    tray.on("double-click", showManagerWindow);
    tray.setContextMenu(menu);
  }
  tray.setToolTip("Lappy");
}

function createPetWindow(operatorId = selectedOperatorId, actionId = selectedActionId) {
  writeLog("pet:create-request", { operatorId, actionId });
  selectedOperatorId = operatorId;
  selectedActionId = actionId;

  if (petWindow && !petWindow.isDestroyed()) {
    writeLog("pet:show-existing");
    petWindow.show();
    sendPetSelection();
    return;
  }

  petWindow = new BrowserWindow({
    width: petWindowSize.width,
    height: petWindowSize.height,
    frame: false,
    transparent: true,
    resizable: !isWindows,
    ...(isWindows ? {
      minWidth: petWindowSize.width,
      minHeight: petWindowSize.height,
      maxWidth: petWindowSize.width,
      maxHeight: petWindowSize.height
    } : {}),
    hasShadow: false,
    alwaysOnTop: petAlwaysOnTop,
    skipTaskbar: true,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js")
    }
  });

  // Move the transparent window's origin up instead of cropping the top
  // of the video. The pet stays in place with room for the capsule.
  const [x, y] = petWindow.getPosition();
  petWindow.setPosition(x, y - 120, false);
  petWindow.webContents.on('did-finish-load', () => {
    if (activeFocus) petWindow.webContents.send('focus:state', activeFocus);
  });
  applyPetAlwaysOnTop();
  petWindow.on("resize", enforceWindowsPetSize);
  petWindow.on("blur", dismissMenuOnOutsideFocus);
  petWindow.on("closed", () => {
    writeLog("pet:closed");
    stopPetDragTimer();
    hidePetMenuWindow("pet-closed");
    if (isWindows && petMenuWindow && !petMenuWindow.isDestroyed()) petMenuWindow.destroy();
    petWindow = null;
    sendPetSelection();
  });
  if (isWindows) {
    const owner = petWindow;
    // Pointer opens keep focus in the pet. Tab still enters the card and Escape dismisses it.
    owner.webContents.on("before-input-event", (event, input) => {
      const menu = petMenuWindow;
      if (input.type !== "keyDown" || !menu || menu.isDestroyed() || !menu.isVisible()) return;
      if (input.key === "Escape") {
        event.preventDefault();
        hidePetMenuWindow("escape");
      } else if (input.key === "Tab") {
        event.preventDefault();
        menu.focus();
        menu.webContents.sendInputEvent({type: "keyDown", keyCode: "Tab", modifiers: input.shift ? ["shift"] : []});
      }
    });
    owner.webContents.once("did-finish-load", () => {
      if (!isQuitting && petWindow === owner && !owner.isDestroyed()) preparePetMenuWindow(getPetMenuPosition());
    });
  }
  attachWindowDiagnostics(petWindow, "pet");
  const query = { operator: selectedOperatorId, action: selectedActionId };
  if (isMacOS && parseInt(process.getSystemVersion(), 10) >= 26) {
    try {
      require('./macos/pet-glass')(petWindow);
      query.glass = 'native';
    } catch (error) {
      writeLog('pet:glass-unavailable', error.message);
    }
  }
  petWindow.loadFile(path.join(__dirname, "pet", "pet.html"), {
    query
  });
  sendPetSelection();

}

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  if (isWindows) app.setAppUserModelId('com.caoshiqi.desktoplappland');
  writeLog("app:ready");
  reminderPresenter = createReminderWindow({
    getPetWindow: () => petWindow,
    fallbackPetBodyBounds,
    getAlwaysOnTop: () => petAlwaysOnTop,
    preload: path.join(__dirname, 'preload.js')
  });
  reminderCheckTimer = setInterval(() => reminderService.check(), 1000);
  reminderService.check();
  if (isWindows) createTray();
  if (isMacOS) {
    const defaults = macPreferences.read();
    try {
      macPreferences.apply(appPreferences, defaults, createTray, destroyTray);
    } catch (error) {
      writeLog("tray:create-error", error.message);
      macPreferences.apply(defaults, appPreferences, createTray, destroyTray);
      Object.assign(appPreferences, defaults);
    }
  }
  showManagerWindow();
  app.on("activate", showManagerWindow);
});

app.on("before-quit", () => {
  isQuitting = true;
  clearInterval(reminderCheckTimer);
  reminderPresenter?.destroy();
  stopPetDragTimer();
});

app.on("second-instance", () => {
  writeLog("app:second-instance");
  showManagerWindow();
});

app.on("window-all-closed", () => {
  writeLog("app:window-all-closed", { platform: process.platform });
  if (isWindows && !isQuitting) {
    return;
  }
  if (!isMacOS) {
    app.quit();
  }
});

ipcMain.handle("app:get-preferences", () => preferencesSnapshot());
ipcMain.handle("app:set-preferences", (_event, update) => saveAppPreferences(update));
ipcMain.handle('reminders:get', (_event, legacy) => reminderService.initialize(legacy));
ipcMain.handle('reminders:save', (_event, reminders) => reminderService.update(reminders));
ipcMain.on("manager:open-reminders", () => {
  showManagerWindow();
  const send = () => managerWindow.webContents.send("manager:open-reminders");
  if (managerWindow.webContents.isLoading()) managerWindow.webContents.once("did-finish-load", send);
  else send();
});
ipcMain.handle("operators:get", () => ({
  operators,
  assets: {
    avatarHover: pathToFileURL(getResourceDir("UI", "头像", "头像悬浮态.png")).toString(),
    xiaohongshu: pathToFileURL(getResourceDir("UI", "icon-小红书.png")).toString(),
    gmail: pathToFileURL(getResourceDir("UI", "icon-gmail.png")).toString(),
    github: pathToFileURL(getResourceDir("UI", "icon-github.png")).toString()
  },
  selectedOperatorId,
  selectedActionId,
  petActive: Boolean(petWindow && !petWindow.isDestroyed()),
  petAlwaysOnTop
}));
ipcMain.handle("pet:show", (_event, selection) => {
  createPetWindow(selection.operatorId, selection.actionId);
});
ipcMain.on('focus:state', (event, timer) => {
  if (event.sender !== managerWindow?.webContents) return;
  activeFocus = ['running', 'paused'].includes(timer?.status) ? timer : null;
  petWindow?.webContents.send('focus:state', timer);
});
ipcMain.on('focus:command', (event, command) => {
  if (event.sender !== petWindow?.webContents || !activeFocus) return;
  if (['pause', 'resume', 'end', 'expired'].includes(command)) {
    managerWindow?.webContents.send('focus:command', command);
  }
});
ipcMain.handle("reminder:show", (_event, reminder) => showPetReminder(reminder));
ipcMain.handle("pet:show-menu", (_event, petBodyBounds) => {
  showPetMenuWindow(petBodyBounds);
});
ipcMain.on("pet:keep-visible", (_event, petBodyBounds) => {
  keepPetInsideDisplay(petBodyBounds);
});
ipcMain.on("pet:hide-menu", () => {
  hidePetMenuWindow();
});
ipcMain.on("pet:set-selection", (_event, selection) => {
  selectedOperatorId = selection.operatorId;
  selectedActionId = selection.actionId;
  sendPetSelection();
});
ipcMain.on("pet:action-ended", (event, { operatorId, actionId }) => {
  if (event.sender !== petWindow?.webContents || operatorId !== selectedOperatorId || actionId !== selectedActionId) return;
  selectedActionId = "relax";
  sendPetSelection();
});
ipcMain.on("manager:open-current", () => {
  if (!managerWindow || managerWindow.isDestroyed()) {
    createManagerWindow();
    managerWindow.webContents.once("did-finish-load", sendManagerDetailRequest);
    return;
  }
  sendManagerDetailRequest();
});
ipcMain.on("pet:drag-start", (_event, point) => {
  if (!petWindow || petWindow.isDestroyed()) {
    return;
  }

  stopPetDragTimer();
  enforceWindowsPetSize();
  const bounds = petWindow.getBounds();
  const cursorPoint = isWindows ? screen.getCursorScreenPoint() : point;
  petDragOffset = {
    x: Math.round(cursorPoint.x) - bounds.x,
    y: Math.round(cursorPoint.y) - bounds.y
  };
  if (isWindows) {
    petDragTimer = setInterval(moveWindowsPetToCursor, 16);
  }
});
ipcMain.on("pet:drag-to", (_event, point, petBodyBounds) => {
  if (!petWindow || petWindow.isDestroyed() || !petDragOffset) {
    return;
  }
  if (isWindows) {
    moveWindowsPetToCursor();
    return;
  }
  const bounds = petWindow.getBounds();
  const proposedBounds = {
    ...bounds,
    x: Math.round(point.x) - petDragOffset.x,
    y: Math.round(point.y) - petDragOffset.y
  };
  const nextBounds = isMacOS ? getPetBoundsInsideDisplay(proposedBounds, petBodyBounds) : proposedBounds;
  petWindow.setPosition(nextBounds.x, nextBounds.y, false);
});
ipcMain.on("pet:drag-end", (_event, petBodyBounds) => {
  stopPetDragTimer();
  enforceWindowsPetSize();
  keepPetInsideDisplay(petBodyBounds);
  petDragOffset = null;
});
ipcMain.on("pet:set-always-on-top", (_event, enabled) => {
  try { saveAppPreferences({ petAlwaysOnTop: Boolean(enabled) }); }
  catch (error) { writeLog("preferences:save-error", error.message); }
});
ipcMain.on("pet:set-ignore-mouse-events", (_event, ignored) => {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.setIgnoreMouseEvents(Boolean(ignored), { forward: true });
  }
});
