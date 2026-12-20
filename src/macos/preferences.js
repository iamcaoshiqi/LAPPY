const { app, Tray } = require("electron");
const path = require("node:path");

function read(preferences, fallback = {}) {
  const value = preferences?.menuBarOnly;
  return { menuBarOnly: typeof value === "boolean" ? value : fallback.menuBarOnly === true };
}

function apply(next, previous, createTray, destroyTray) {
  if (next.menuBarOnly === previous.menuBarOnly) return;
  // Keep a way to reopen the panel throughout the switch.
  if (next.menuBarOnly) createTray();
  app.setActivationPolicy(next.menuBarOnly ? "accessory" : "regular");
  if (!next.menuBarOnly) destroyTray();
}

function createMenuBarItem(menu, showManagerWindow) {
  const tray = new Tray(path.join(__dirname, "../renderer/assets/LappyTemplate.png"));
  // A persistent context menu would also consume the primary click on macOS.
  tray.on("click", showManagerWindow);
  tray.on("right-click", () => tray.popUpContextMenu(menu));
  return tray;
}

module.exports = { read, apply, createMenuBarItem };
