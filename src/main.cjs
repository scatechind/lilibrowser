const {app, BrowserWindow, WebContentsView, session, ipcMain, clipboard, Menu} = require('electron');
const {randomUUID} = require('node:crypto');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {canNavigate, resolveAddress} = require('./navigation.cjs');

const shellPath = path.join(__dirname, 'index.html');
const shellURL = pathToFileURL(shellPath).href;
const tabs = new Map();
const maxTabs = 12;
const dockHeight = 56;
let active;
let browserSession;
let window;
let resetting = false;

function sendState() {
  if (!window || window.isDestroyed()) return;
  window.webContents.send('browser:state', snapshot());
}

function snapshot() {
  return {
    active,
    resetting,
    tabs: [...tabs.values()].map(({id, title, url, loading, error, view}) => ({
      id, title, url, loading, error,
      back: view?.webContents.navigationHistory.canGoBack() ?? false,
      forward: view?.webContents.navigationHistory.canGoForward() ?? false
    }))
  };
}

function layout() {
  if (!window || window.isDestroyed()) return;
  const tab = tabs.get(active);
  if (!tab?.view) return;
  const [width, height] = window.getContentSize();
  tab.view.setBounds({x: 0, y: 0, width, height: height - dockHeight});
}

function selectTab(id) {
  if (!tabs.has(id)) return;
  for (const tab of tabs.values()) tab.view?.setVisible(tab.id === id && !tab.error && !tab.pending);
  active = id;
  layout();
  sendState();
}

function addTab() {
  if (resetting || tabs.size >= maxTabs) return null;
  const id = randomUUID();
  tabs.set(id, {id, title: 'New tab', url: '', loading: false, pending: false, error: '', view: null});
  selectTab(id);
  return id;
}

function disposeView(tab) {
  if (!tab.view) return;
  window.contentView.removeChildView(tab.view);
  tab.view.webContents.close({waitForBeforeUnload: false});
  tab.view = null;
}

function closeTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  const positions = [...tabs.keys()];
  disposeView(tab);
  tabs.delete(id);
  if (active !== id) {
    sendState();
    return;
  }
  const index = positions.indexOf(id);
  const next = positions[index + 1] ?? positions[index - 1];
  if (next) selectTab(next);
  else addTab();
}

function createSession() {
  const current = session.fromPartition('private-' + randomUUID(), {cache: false});
  current.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  current.setPermissionCheckHandler(() => false);
  current.setDevicePermissionHandler(() => false);
  current.on('will-download', event => event.preventDefault());
  return current;
}

function createView(tab) {
  const view = new WebContentsView({
    webPreferences: {
      session: browserSession, sandbox: true, contextIsolation: true,
      nodeIntegration: false, webSecurity: true, spellcheck: false,
      navigateOnDragDrop: false
    }
  });
  tab.view = view;
  view.setVisible(false);
  window.contentView.addChildView(view);
  const contents = view.webContents;
  contents.setWindowOpenHandler(() => ({action: 'deny'}));
  const guard = (event, url) => {
    if (canNavigate(url)) return;
    event.preventDefault();
    fail(tab, 'Navigation blocked. Use HTTPS or a loopback HTTP address.');
  };
  contents.on('will-navigate', event => guard(event, event.url));
  contents.on('will-redirect', event => {
    if (event.isMainFrame) guard(event, event.url);
  });
  contents.on('did-start-loading', () => {
    tab.loading = true;
    sendState();
  });
  contents.on('did-stop-loading', () => {
    tab.loading = false;
    sendState();
  });
  function updateAddress(_event, url) {
    tab.url = url;
    tab.pending = false;
    tab.error = '';
    if (active === tab.id) view.setVisible(true);
    sendState();
  }
  contents.on('did-navigate', updateAddress);
  contents.on('did-navigate-in-page', (event, url, isMainFrame) => {
    if (isMainFrame) updateAddress(event, url);
  });
  contents.on('page-title-updated', (_event, title) => {
    tab.title = title.slice(0, 160);
    sendState();
  });
  contents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) fail(tab, description);
  });
  contents.on('render-process-gone', () => fail(tab, 'The page process stopped. Reload to try again.'));
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (handleShortcut(input)) event.preventDefault();
  });
  return view;
}

function fail(tab, message) {
  tab.error = message;
  tab.pending = false;
  tab.loading = false;
  tab.view?.setVisible(false);
  sendState();
}

function navigate(tab, input) {
  const url = resolveAddress(input);
  if (!url) return {ok: false, message: 'Enter an HTTPS address, localhost port, or search terms.'};
  const view = tab.view ?? createView(tab);
  tab.url = url;
  tab.title = new URL(url).hostname;
  tab.pending = true;
  tab.error = '';
  view.setVisible(false);
  layout();
  view.webContents.loadURL(url).catch(() => {
    // did-fail-load reports main frame errors and ignores superseded requests.
  });
  sendState();
  return {ok: true};
}

async function resetSession() {
  resetting = true;
  sendState();
  const previous = browserSession;
  for (const tab of tabs.values()) disposeView(tab);
  tabs.clear();
  active = undefined;
  browserSession = createSession();
  try {
    await previous.closeAllConnections();
    await previous.clearData();
  } finally {
    resetting = false;
    if (window && !window.isDestroyed()) addTab();
  }
  return {ok: true};
}

function handleShortcut(input) {
  const primary = input.control || input.meta;
  const key = input.key.toLowerCase();
  if (primary && key === 'l') {
    window.webContents.focus();
    window.webContents.send('browser:focus-address');
  } else if (primary && key === 't') {
    if (addTab()) {
      window.webContents.focus();
      window.webContents.send('browser:focus-address');
    }
  } else if (primary && key === 'w') {
    closeTab(active);
  } else if (key === 'f12' || (primary && input.shift && key === 'i')) {
    const contents = tabs.get(active)?.view?.webContents;
    contents?.openDevTools({mode: 'detach'});
  } else {
    return false;
  }
  return true;
}

ipcMain.handle('browser:action', (event, action, value) => {
  if (!window || event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== shellURL) {
    throw new Error('Untrusted browser command');
  }
  if (action === 'state') return snapshot();
  if (resetting) return {ok: false, message: 'Session reset in progress.'};
  const tab = tabs.get(active);
  const contents = tab?.view?.webContents;
  switch (action) {
    case 'add': return {ok: Boolean(addTab()), message: 'Up to 12 tabs per session.'};
    case 'select': selectTab(value); break;
    case 'close': closeTab(value); break;
    case 'navigate': return tab && navigate(tab, value);
    case 'back': if (contents?.navigationHistory.canGoBack()) contents.navigationHistory.goBack(); break;
    case 'forward': if (contents?.navigationHistory.canGoForward()) contents.navigationHistory.goForward(); break;
    case 'reload':
      if (tab?.error && tab.url) return navigate(tab, tab.url);
      contents?.reload();
      break;
    case 'devtools': contents?.openDevTools({mode: 'detach'}); break;
    case 'copy': if (tab?.url) return clipboard.writeText(tab.url).then(() => ({ok: true})); break;
    case 'reset': return resetSession();
  }
  return {ok: true};
});

const ready = app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  browserSession = createSession();
  window = new BrowserWindow({
    title: 'Lilibrowser', width: 1440, height: 920, minWidth: 880, minHeight: 660,
    backgroundColor: '#f7f6f2', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      spellcheck: false, devTools: false
    }
  });
  window.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && handleShortcut(input)) event.preventDefault();
  });
  window.on('resize', layout);
  window.on('close', () => {
    for (const tab of tabs.values()) disposeView(tab);
  });
  addTab();
  await window.loadFile(shellPath);
  return window;
});

app.on('window-all-closed', () => app.quit());
module.exports = {ready};
