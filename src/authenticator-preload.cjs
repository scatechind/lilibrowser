const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('authenticator', {
  action: (name, value) => ipcRenderer.invoke('authenticator:action', name, value)
});
