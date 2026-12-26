const { app } = require('electron');
const path = require('node:path');

const directory = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '../../output/native');
const updateGlass = require(path.join(directory, 'pet-glass.node'));

module.exports = function attachPetGlass(window) {
  const contents = window.webContents;
  contents.ipc.on('pet:glass', (event, frames) => {
    if (event.senderFrame !== contents.mainFrame || window.isDestroyed()) return;
    if (!(frames instanceof Float64Array) || frames.length !== 15 || !frames.every(Number.isFinite)) return;
    updateGlass(window.getNativeWindowHandle(), frames);
  });
  function clear() {
    if (!window.isDestroyed()) updateGlass(window.getNativeWindowHandle(), new Float64Array(15));
  }
  contents.on('did-start-loading', clear);
  contents.on('render-process-gone', clear);
};
