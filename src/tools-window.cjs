const {WebContentsView, clipboard, ipcMain, session} = require('electron');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const toolsPage = path.join(__dirname, 'tools.html');
const toolsURL = pathToFileURL(toolsPage).href;
let toolsContents;
let handleDownloads;

function isToolsSender(event) {
  return toolsContents && event.sender === toolsContents &&
    event.senderFrame === toolsContents.mainFrame && event.senderFrame.url === toolsURL;
}

ipcMain.handle('tools:downloads', (event, name, id) => {
  if (!isToolsSender(event)) throw new Error('Untrusted download request.');
  return handleDownloads(name, id);
});

ipcMain.handle('tools:copy', async (event, value) => {
  if (!isToolsSender(event)) throw new Error('Untrusted clipboard request.');
  if (typeof value !== 'string' || value.length > 10_000_000) throw new Error('Invalid clipboard content.');
  await clipboard.writeText(value);
});

function createToolsView(onFailure, downloads) {
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'tools-preload.cjs'),
      session: session.fromPartition('lili-local-tools', {cache: false}),
      sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false,
      spellcheck: false, navigateOnDragDrop: false
    }
  });
  const contents = view.webContents;
  toolsContents = contents;
  handleDownloads = downloads;
  view.setBackgroundColor('#f7f6f2');
  contents.setWindowOpenHandler(() => ({action: 'deny'}));
  contents.on('will-navigate', event => event.preventDefault());
  contents.once('destroyed', () => {
    if (toolsContents === contents) {
      toolsContents = undefined;
      handleDownloads = undefined;
    }
  });
  contents.once('render-process-gone', () => onFailure(view));
  contents.loadFile(toolsPage).catch(() => onFailure(view));
  return view;
}

function selectTool(view, section) {
  const contents = view.webContents;
  const choose = () => {
    if (!contents.isDestroyed()) contents.send('tools:select', section);
  };
  if (contents.isLoadingMainFrame() || !contents.getURL()) contents.once('did-finish-load', choose);
  else choose();
}

module.exports = {createToolsView, selectTool};
