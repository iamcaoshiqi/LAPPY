const {BrowserWindow, ipcMain, screen} = require('electron');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {placeReminderBubble} = require('./reminder-placement');

function createReminderWindow({getPetWindow, fallbackPetBodyBounds, getAlwaysOnTop, preload}) {
  let window;
  let loading;
  let active;
  let trackedPet;
  let petBody;
  let hideTimer;
  let deliveryTimer;
  const queue = [];

  function position() {
    const pet = getPetWindow();
    if (!active || !window || window.isDestroyed() || !pet || pet.isDestroyed()) return;
    const petWindow = pet.getBounds();
    const body = petBody || fallbackPetBodyBounds;
    const visual = {
      x:Math.round(petWindow.x+body.left),y:Math.round(petWindow.y+body.top),
      width:Math.max(1,Math.round(body.width)),height:Math.max(1,Math.round(body.height))
    };
    const {workArea} = screen.getDisplayMatching(visual);
    const {side,...bounds} = placeReminderBubble(visual,{width:336,height:active.height || 180},workArea);
    const previous = window.getBounds();
    if (Object.keys(bounds).some(key => bounds[key] !== previous[key])) window.setBounds(bounds,false);
  }

  // Position from the last reported frame immediately. A cold video reports
  // precise bounds on loadeddata, and an already playing pet can refine them.
  function refreshPetBounds() {
    const pet = trackedPet;
    if (!pet || pet.isDestroyed() || pet.webContents.isLoading()) return;
    pet.webContents.executeJavaScript('getPetVisibleBounds()').then(bounds => {
      if (getPetWindow() !== pet || pet.isDestroyed()) return;
      petBody = bounds;
      position();
    }).catch(() => {});
  }

  function dismiss() {
    clearTimeout(hideTimer);
    clearTimeout(deliveryTimer);
    if (window && !window.isDestroyed()) window.hide();
    if (active && !active.shown) active.reject(new Error('Reminder closed before display'));
    active = null;
    showNext();
  }

  function cancelAll() {
    for (const pending of queue.splice(0)) pending.reject(new Error('Desktop pet closed'));
    dismiss();
  }

  function trackPet(pet) {
    if (trackedPet === pet) return;
    if (trackedPet) {
      trackedPet.removeListener('move',position);
      trackedPet.removeListener('resize',refreshPetBounds);
      trackedPet.removeListener('closed',cancelAll);
    }
    trackedPet = pet;
    petBody = null;
    pet.on('move',position);
    pet.on('resize',refreshPetBounds);
    pet.on('closed',cancelAll);
  }

  function ensureWindow() {
    if (window && !window.isDestroyed()) return loading;
    window = new BrowserWindow({
      title:'Lappy Reminder',width:336,height:180,show:false,frame:false,transparent:true,
      resizable:false,hasShadow:false,skipTaskbar:true,alwaysOnTop:getAlwaysOnTop(),
      ...(process.platform === 'darwin' ? {vibrancy:'popover',visualEffectState:'active',roundedCorners:true} : {}),
      webPreferences:{preload,backgroundThrottling:false}
    });
    window.setAlwaysOnTop(getAlwaysOnTop(),'floating');
    const bubble = window;
    loading = bubble.loadFile(path.join(__dirname,'pet/reminder.html')).catch(error => {
      if (!bubble.isDestroyed()) bubble.destroy();
      throw error;
    });
    return loading;
  }

  async function showNext() {
    if (active || !queue.length) return;
    const request = queue.shift();
    active = request;
    try {
      const pet = getPetWindow();
      if (!pet || pet.isDestroyed()) throw new Error('Desktop pet window is unavailable');
      trackPet(pet);
      refreshPetBounds();
      await ensureWindow();
      if (active !== request) return;
      deliveryTimer = setTimeout(() => {
        request.reject(new Error('Reminder display timed out'));
        dismiss();
      },5000);
      window.webContents.send('pet:reminder',{...request.reminder,requestId:request.id});
    } catch (error) {
      request.reject(error);
      if (active === request) dismiss();
    }
  }

  ipcMain.handle('reminder:resize',(event,{requestId,height}) => {
    if (!window || event.sender !== window.webContents || !active || active.id !== requestId || !Number.isFinite(height)) return;
    active.height = Math.max(100,Math.ceil(height));
    position();
    if (!active.shown) {
      window.showInactive();
      active.shown = true;
      clearTimeout(deliveryTimer);
      active.resolve();
      hideTimer = setTimeout(dismiss,10000);
    }
  });
  const close = event => {
    if (window && event.sender === window.webContents) dismiss();
  };
  const updateBody = (event,bounds) => {
    const pet = getPetWindow();
    if (pet && event.sender === pet.webContents && ['left','top','width','height'].every(key => Number.isFinite(bounds?.[key]))) {
      trackPet(pet);
      petBody = bounds;
      position();
    }
  };
  ipcMain.on('reminder:close',close);
  ipcMain.on('pet:body-bounds',updateBody);
  screen.on('display-metrics-changed',position);
  screen.on('display-removed',position);

  return {
    show(reminder) {
      return new Promise((resolve,reject) => {
        queue.push({id:randomUUID(),reminder,resolve,reject});
        showNext();
      });
    },
    setAlwaysOnTop(enabled) {
      if (window && !window.isDestroyed()) window.setAlwaysOnTop(enabled,'floating');
    },
    destroy() {
      cancelAll();
      if (window && !window.isDestroyed()) window.destroy();
      if (trackedPet) {
        trackedPet.removeListener('move',position);
        trackedPet.removeListener('resize',refreshPetBounds);
        trackedPet.removeListener('closed',cancelAll);
      }
      ipcMain.removeHandler('reminder:resize');
      ipcMain.removeListener('reminder:close',close);
      ipcMain.removeListener('pet:body-bounds',updateBody);
      screen.removeListener('display-metrics-changed',position);
      screen.removeListener('display-removed',position);
    }
  };
}

module.exports = {createReminderWindow};
