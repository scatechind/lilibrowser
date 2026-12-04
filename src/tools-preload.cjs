const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('toolsClipboard', {
  copy: value => ipcRenderer.invoke('tools:copy', value),
  downloads: (name, id) => ipcRenderer.invoke('tools:downloads', name, id),
  onSelect: callback => ipcRenderer.on('tools:select', (_event, name) => callback(name))
});
