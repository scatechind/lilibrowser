const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('browser', {
  action: (name, value) => ipcRenderer.invoke('browser:action', name, value),
  onState: callback => ipcRenderer.on('browser:state', (_event, state) => callback(state)),
  onOpenPrivacy: callback => ipcRenderer.on('browser:open-privacy', () => callback()),
  onDownloadStatus: callback => ipcRenderer.on('browser:download-status', (_event, message) => callback(message)),
  onFocusFind: callback => ipcRenderer.on('browser:focus-find', () => callback()),
  onFocusAddress: callback => ipcRenderer.on('browser:focus-address', () => callback())
});
