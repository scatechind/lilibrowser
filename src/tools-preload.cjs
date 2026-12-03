const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('toolsClipboard', {
  copy: value => ipcRenderer.invoke('tools:copy', value)
});
