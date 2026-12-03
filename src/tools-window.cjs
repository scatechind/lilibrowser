const {BrowserWindow, clipboard, ipcMain, session} = require('electron');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const toolsPage = path.join(__dirname, 'tools.html');
const toolsURL = pathToFileURL(toolsPage).href;
let toolsWindow;

ipcMain.handle('tools:copy', async (event, value) => {
  if (!toolsWindow || event.sender !== toolsWindow.webContents ||
      event.senderFrame !== toolsWindow.webContents.mainFrame || event.senderFrame.url !== toolsURL) {
    throw new Error('Untrusted clipboard request.');
  }
  if (typeof value !== 'string' || value.length > 10_000_000) throw new Error('Invalid clipboard content.');
  await clipboard.writeText(value);
});

function openTools(parent) {
  if (toolsWindow && !toolsWindow.isDestroyed()) {
    toolsWindow.focus();
    return;
  }

  const window = new BrowserWindow({
    parent, title: 'Lilibrowser Tools', width: 840, height: 620, minWidth: 460, minHeight: 420,
    autoHideMenuBar: true, backgroundColor: '#f7f6f2',
    icon: path.join(__dirname, 'assets', 'lilibrowser.png'),
    webPreferences: {
      preload: path.join(__dirname, 'tools-preload.cjs'),
      session: session.fromPartition('lili-local-tools', {cache: false}),
      sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false,
      spellcheck: false, navigateOnDragDrop: false
    }
  });
  toolsWindow = window;
  window.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.on('closed', () => { toolsWindow = undefined; });
  window.loadFile(toolsPage).catch(() => { if (!window.isDestroyed()) window.close(); });
}

module.exports = {openTools};
