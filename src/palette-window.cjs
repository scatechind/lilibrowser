const {BrowserWindow, ipcMain} = require('electron');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const page = path.join(__dirname, 'palette.html');
const pageURL = pathToFileURL(page).href;
let palette;
let dispatch;

ipcMain.handle('palette:action', (event, name, value) => {
  if (!palette || event.sender !== palette.webContents || event.senderFrame !== palette.webContents.mainFrame ||
      event.senderFrame.url !== pageURL) throw new Error('Untrusted palette command.');
  if (name === 'close') {
    palette.close();
    return {ok: true};
  }
  const {afterClose, ...response} = dispatch(name, value);
  if (response.close) {
    if (afterClose) palette.once('closed', afterClose);
    palette.close();
  }
  return response;
});

function openPalette(parent, handler) {
  if (palette && !palette.isDestroyed()) {
    palette.focus();
    return;
  }
  const window = new BrowserWindow({
    parent, modal: true, show: false, width: 540, height: 470, minWidth: 400, minHeight: 330,
    title: 'Lilibrowser Commands', backgroundColor: '#f7f6f2', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'palette-preload.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false,
      spellcheck: false, navigateOnDragDrop: false
    }
  });
  palette = window;
  dispatch = handler;
  window.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.on('closed', () => { palette = undefined; dispatch = undefined; });
  window.loadFile(page).then(() => {
    if (!window.isDestroyed()) window.show();
  }).catch(() => { if (!window.isDestroyed()) window.close(); });
}

module.exports = {openPalette};
