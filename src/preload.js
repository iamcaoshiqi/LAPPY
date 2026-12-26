const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktopPet", {
  platform: process.platform,
  getPreferences: () => ipcRenderer.invoke("app:get-preferences"),
  setPreferences: (update) => ipcRenderer.invoke("app:set-preferences", update),
  openReminders: () => ipcRenderer.send("manager:open-reminders"),
  onOpenReminders: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("manager:open-reminders", listener);
    return () => ipcRenderer.removeListener("manager:open-reminders", listener);
  },
  onPreferences: (callback) => {
    const listener = (_event, preferences) => callback(preferences);
    ipcRenderer.on("app:preferences", listener);
    return () => ipcRenderer.removeListener("app:preferences", listener);
  },
  getOperators: () => ipcRenderer.invoke("operators:get"),
  showPet: (selection) => ipcRenderer.invoke("pet:show", selection),
  publishFocus: timer => ipcRenderer.send('focus:state', timer),
  controlFocus: command => ipcRenderer.send('focus:command', command),
  onFocusState: callback => {
    ipcRenderer.on('focus:state', (_event, timer) => callback(timer));
  },
  onFocusCommand: callback => {
    ipcRenderer.on('focus:command', (_event, command) => callback(command));
  },
  showReminder: (reminder) => ipcRenderer.invoke("reminder:show", reminder),
  getReminders: (legacy) => ipcRenderer.invoke("reminders:get", legacy),
  saveReminders: (reminders) => ipcRenderer.invoke("reminders:save", reminders),
  onRemindersChanged: (callback) => {
    const listener = (_event, reminders) => callback(reminders);
    ipcRenderer.on("reminders:changed", listener);
    return () => ipcRenderer.removeListener("reminders:changed", listener);
  },
  resizeReminderBubble: (size) => ipcRenderer.invoke("reminder:resize", size),
  closeReminderBubble: () => ipcRenderer.send("reminder:close"),
  reportPetBounds: (bounds) => ipcRenderer.send("pet:body-bounds", bounds),
  updatePetGlass: frames => ipcRenderer.send('pet:glass', frames),
  setPetSelection: (selection) => ipcRenderer.send("pet:set-selection", selection),
  reportPetActionEnded: (selection) => ipcRenderer.send("pet:action-ended", selection),
  setPetAlwaysOnTop: (enabled) => ipcRenderer.send("pet:set-always-on-top", enabled),
  setPetMouseIgnored: (ignored) => ipcRenderer.send("pet:set-ignore-mouse-events", ignored),
  openManager: () => ipcRenderer.send("manager:open-current"),
  startPetDrag: (point) => ipcRenderer.send("pet:drag-start", point),
  dragPetTo: (point, petBodyBounds) => ipcRenderer.send("pet:drag-to", point, petBodyBounds),
  endPetDrag: (petBodyBounds) => ipcRenderer.send("pet:drag-end", petBodyBounds),
  keepPetVisible: (petBodyBounds) => ipcRenderer.send("pet:keep-visible", petBodyBounds),
  showPetMenu: (petBodyBounds) => ipcRenderer.invoke("pet:show-menu", petBodyBounds),
  petMenuReady: () => ipcRenderer.send("pet:menu-ready"),
  hidePetMenu: () => ipcRenderer.send("pet:hide-menu"),
  onPetSelection: (callback) => {
    const listener = (_event, selection) => callback(selection);
    ipcRenderer.on("pet:selection", listener);
    return () => ipcRenderer.removeListener("pet:selection", listener);
  },
  onOpenOperatorDetail: (callback) => {
    const listener = (_event, selection) => callback(selection);
    ipcRenderer.on("manager:open-operator-detail", listener);
    return () => ipcRenderer.removeListener("manager:open-operator-detail", listener);
  },
  onReminder: (callback) => {
    const listener = (_event, reminder) => callback(reminder);
    ipcRenderer.on("pet:reminder", listener);
    return () => ipcRenderer.removeListener("pet:reminder", listener);
  }
});
