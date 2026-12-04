const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('palette', {
  action: (name, value) => ipcRenderer.invoke('palette:action', name, value)
});
