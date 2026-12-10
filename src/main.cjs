const {app, BrowserWindow, WebContentsView, session, ipcMain, clipboard, Menu, nativeImage, shell, dialog, systemPreferences} = require('electron');
const {randomUUID} = require('node:crypto');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {canNavigate, resolveAddress} = require('./navigation.cjs');
const {createAuthenticatorView} = require('./authenticator.cjs');
const {createToolsView, selectTool} = require('./tools-window.cjs');
const {openPalette} = require('./palette-window.cjs');
const {listPresets, savePreset, deletePreset} = require('./project-presets.cjs');

const shellPath = path.join(__dirname, 'index.html');
const shellURL = pathToFileURL(shellPath).href;
const workspaces = new Map();
const maxWorkspaces = 10;
let workspace;
let nextWorkspace = 1;
const maxTabs = 12;
const titleBarHeight = 36;
const dockHeight = 56;
const responsiveBarHeight = 40;
const splitBarHeight = 34;
const splitGap = 4;
const dividerWidth = 10;
const sidePanelHeaderHeight = 32;
const minPaneWidth = 300;
const workspaceColors = new Set(['ivory', 'sage', 'sky', 'lavender', 'sand']);
let inspectorWidth;
let utilityWidth;
let utilityPanel;
let window;
let inspector;
let pageFind;
let resetting = false;
let mediaPromptOpen = false;

function sendState() {
  if (!window || window.isDestroyed()) return;
  const title = 'Lilibrowser · ' + workspace.name;
  if (window.getTitle() !== title) window.setTitle(title);
  window.webContents.send('browser:state', snapshot());
}

function snapshot() {
  return {
    active: workspace.active,
    workspaceId: workspace.id,
    maxWorkspaces,
    workspaceColor: workspace.color,
    split: workspace.split,
    splitWidth: workspace.split ? pageAreaWidth() : null,
    workspaces: [...workspaces.values()].map(({id, name, color}) => ({id, name, color})),
    site: currentSite(),
    resetting,
    find: pageFind ? {count: pageFind.count, current: pageFind.current} : null,
    inspecting: Boolean(inspector && inspector.tabId === workspace.active),
    toolsOpen: utilityPanel?.kind === 'tools',
    utilityPanel: utilityPanel?.kind ?? null,
    divider: hasSidePanel() ? pageAreaWidth() : null,
    dividerMax: hasSidePanel() ? window.getContentSize()[0] - minimumPanelWidth() - dividerWidth : null,
    viewport: workspace.tabs.get(workspace.active)?.viewport ?? null,
    tabs: [...workspace.tabs.values()].map(({id, title, url, loading, pending, error, view}) => ({
      id, title, url, loading, pending, error, hasPage: Boolean(view),
      back: view?.webContents.navigationHistory.canGoBack() ?? false,
      forward: view?.webContents.navigationHistory.canGoForward() ?? false
    }))
  };
}

function hasSidePanel() {
  return Boolean(inspector || utilityPanel);
}

function minimumPanelWidth() {
  return utilityPanel ? 360 : minPaneWidth;
}

function pageAreaWidth() {
  const [width] = window.getContentSize();
  if (!hasSidePanel()) return width;
  const preferredWidth = utilityPanel
    ? (utilityWidth ?? Math.min(640, Math.round(width * 0.48)))
    : (inspectorWidth ?? Math.min(600, Math.round(width * 0.45)));
  const panelWidth = Math.max(minimumPanelWidth(), Math.min(width - minPaneWidth - dividerWidth, preferredWidth));
  return width - panelWidth - dividerWidth;
}

function layout() {
  if (!window || window.isDestroyed()) return;
  const [width, height] = window.getContentSize();
  const activeTab = workspace.tabs.get(workspace.active);
  const top = titleBarHeight + (activeTab?.viewport ? responsiveBarHeight : 0) + (workspace.split ? splitBarHeight : 0);
  const contentHeight = height - dockHeight - top;
  const pageWidth = pageAreaWidth();
  (inspector?.view ?? utilityPanel?.view)?.setBounds({
    x: pageWidth + dividerWidth, y: top + sidePanelHeaderHeight,
    width: width - pageWidth - dividerWidth, height: contentHeight - sidePanelHeaderHeight
  });

  if (!workspace.split) {
    layoutPage(activeTab, 0, top, pageWidth, contentHeight);
    return;
  }
  const [left, right] = workspace.split;
  const leftWidth = Math.floor((pageWidth - splitGap) / 2);
  layoutPage(workspace.tabs.get(left), 0, top, leftWidth, contentHeight);
  layoutPage(workspace.tabs.get(right), leftWidth + splitGap, top, pageWidth - leftWidth - splitGap, contentHeight);
}

function layoutPage(tab, x, top, pageWidth, contentHeight) {
  if (!tab?.view) return;
  if (!tab.viewport) {
    tab.view.setBounds({x, y: top, width: pageWidth, height: contentHeight});
    return;
  }
  const scale = Math.min(1, pageWidth / tab.viewport.width, contentHeight / tab.viewport.height);
  const previewWidth = Math.ceil(tab.viewport.width * scale);
  const previewHeight = Math.ceil(tab.viewport.height * scale);
  tab.view.setBounds({
    x: x + Math.floor((pageWidth - previewWidth) / 2),
    y: top + Math.floor((contentHeight - previewHeight) / 2),
    width: previewWidth,
    height: previewHeight
  });
  tab.view.webContents.enableDeviceEmulation({
    screenPosition: 'desktop', screenSize: {width: 0, height: 0},
    viewPosition: {x: 0, y: 0}, deviceScaleFactor: 0,
    viewSize: tab.viewport, scale
  });
}

function isDisplayed(id) {
  return workspace.split ? workspace.split.includes(id) : workspace.active === id;
}

function updatePageVisibility() {
  for (const tab of workspace.tabs.values()) {
    tab.view?.setVisible(isDisplayed(tab.id) && Boolean(tab.url) && !tab.error && !tab.pending);
  }
}

function selectTab(id) {
  const selected = workspace.tabs.get(id);
  if (!selected) return;
  if (id !== workspace.active) closeFind();
  if (inspector && inspector.tabId !== id) closeInspector();
  if (workspace.split && !workspace.split.includes(id)) {
    const index = workspace.split.indexOf(workspace.active);
    workspace.split[index] = id;
  }
  workspace.active = id;
  updatePageVisibility();
  if (!selected.view && selected.url) restorePage(selected);
  layout();
  sendState();
}

function addTab(select = true) {
  if (resetting || workspace.tabs.size >= maxTabs) return null;
  const id = randomUUID();
  workspace.tabs.set(id, {id, title: 'New tab', url: '', loading: false, pending: false, error: '', view: null, visitedOrigins: new Set(), viewport: null});
  if (select) selectTab(id);
  return id;
}

function toggleSplit() {
  if (workspace.split) {
    workspace.split = null;
    selectTab(workspace.active);
    return {ok: true};
  }
  const active = workspace.active;
  const ids = [...workspace.tabs.keys()];
  const index = ids.indexOf(active);
  const partner = ids[index + 1] ?? ids[index - 1] ?? addTab(false);
  if (!partner) return {ok: false, message: 'Open a tab before starting Split View.'};
  workspace.split = [active, partner];
  const second = workspace.tabs.get(partner);
  selectTab(second.url ? active : partner);
  if (!second.url) {
    window.webContents.focus();
    window.webContents.send('browser:focus-address');
  }
  return {ok: true};
}

function disposeView(tab) {
  if (!tab.view) return;
  if (pageFind?.target === tab.view.webContents) closeFind();
  if (inspector?.tabId === tab.id) closeInspector();
  const view = tab.view;
  tab.view = null;
  tab.visitedOrigins.clear();
  window.contentView.removeChildView(view);
  view.webContents.close({waitForBeforeUnload: false});
}

function closeTab(id) {
  const tab = workspace.tabs.get(id);
  if (!tab) return;
  const positions = [...workspace.tabs.keys()];
  const partner = workspace.split?.includes(id) ? workspace.split.find(member => member !== id) : null;
  if (partner) workspace.split = null;
  disposeView(tab);
  workspace.tabs.delete(id);
  if (partner) {
    selectTab(partner);
    return;
  }
  if (workspace.active !== id) {
    sendState();
    return;
  }
  const index = positions.indexOf(id);
  const next = positions[index + 1] ?? positions[index - 1];
  if (next) selectTab(next);
  else addTab();
}

function mediaOrigin(value) {
  if (!canNavigate(value)) return null;
  const url = new URL(value);
  const local = url.hostname === 'localhost' || url.hostname.endsWith('.localhost') ||
    /^127(?:\.\d+){3}$/.test(url.hostname) || url.hostname === '[::1]';
  return url.protocol === 'https:' || local ? url.origin : null;
}

function requestingMediaSite(sourceSession, contents, details) {
  if (resetting || workspace.session !== sourceSession || !details?.isMainFrame || !contents || contents.isDestroyed()) return null;
  const tab = workspace.tabs.get(workspace.active);
  if (tab?.view?.webContents !== contents || tab.pending || tab.error) return null;
  const origin = mediaOrigin(details.requestingUrl);
  if (!origin || origin !== mediaOrigin(contents.getURL()) ||
      (details.securityOrigin && mediaOrigin(details.securityOrigin) !== origin)) return null;
  return origin;
}

async function requestMedia(sourceSession, contents, permission, callback, details) {
  const origin = permission === 'media' && requestingMediaSite(sourceSession, contents, details);
  const types = details?.mediaTypes;
  if (!origin || !Array.isArray(types) || !types.length || !types.every(type => type === 'audio' || type === 'video')) {
    callback(false);
    return;
  }
  const owner = workspace;
  const allowed = owner.mediaPermissions.get(origin) ?? new Map();
  if (types.every(type => allowed.get(type) === true)) {
    callback(true);
    return;
  }
  if (mediaPromptOpen || types.some(type => allowed.get(type) === false)) {
    callback(false);
    return;
  }

  const requested = [...new Set(types)].filter(type => !allowed.has(type));
  const devices = requested.map(type => type === 'audio' ? 'microphone' : 'camera').join(' and ');
  const signal = new AbortController();
  mediaPromptOpen = true;
  const stopPrompt = () => signal.abort();
  contents.once('did-start-navigation', stopPrompt);
  contents.once('destroyed', stopPrompt);
  let granted = false;
  try {
    const result = await dialog.showMessageBox(window, {
      type: 'question',
      title: 'Site permissions',
      message: 'Allow ' + devices + ' access?',
      detail: origin + '\nThis choice applies to this private workspace.',
      buttons: ['Deny', 'Allow in workspace'],
      defaultId: 0, cancelId: 0, noLink: true, signal: signal.signal
    });
    const isCurrent = () => !signal.signal.aborted && owner === workspace &&
      requestingMediaSite(sourceSession, contents, details) === origin;
    if (isCurrent()) {
      granted = result.response === 1;
      if (granted && process.platform === 'darwin') {
        for (const type of requested) {
          if (!isCurrent() || !await systemPreferences.askForMediaAccess(type === 'audio' ? 'microphone' : 'camera')) {
            granted = false;
            break;
          }
        }
      }
      if (!isCurrent()) granted = false;
      else {
        for (const type of requested) allowed.set(type, granted);
        owner.mediaPermissions.set(origin, allowed);
      }
    }
  } catch {
    granted = false;
  } finally {
    mediaPromptOpen = false;
    if (!contents.isDestroyed()) {
      contents.removeListener('did-start-navigation', stopPrompt);
      contents.removeListener('destroyed', stopPrompt);
    }
    callback(granted);
  }
}

function createSession() {
  const current = session.fromPartition('private-' + randomUUID(), {cache: false});
  current.setPermissionRequestHandler((contents, permission, callback, details) =>
    requestMedia(current, contents, permission, callback, details));
  current.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => {
    if (permission !== 'media') return false;
    const origin = requestingMediaSite(current, contents, details);
    return Boolean(origin && origin === mediaOrigin(requestingOrigin) &&
      workspace.mediaPermissions.get(origin)?.get(details.mediaType) === true);
  });
  current.setDevicePermissionHandler(() => false);
  current.on('will-download', (event, item, contents) => handleDownload(current, event, item, contents));
  return current;
}

function handleDownload(sourceSession, event, item, contents) {
  const owner = workspace;
  const tab = contents && [...owner.tabs.values()].find(candidate => candidate.view?.webContents === contents);
  if (resetting || sourceSession !== owner.session || !tab || !isDisplayed(tab.id)) {
    event.preventDefault();
    return;
  }

  const originURL = contents.getURL() || item.getURL();
  const origin = new URL(originURL).hostname;
  const filename = item.getFilename().replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim();
  const safeName = filename && filename !== '.' && filename !== '..' ? filename : 'download';
  item.setSaveDialogOptions({
    title: origin ? 'Save download from ' + origin : 'Save download',
    defaultPath: path.join(app.getPath('downloads'), safeName)
  });
  const record = {id: randomUUID(), name: safeName, origin, item, status: 'progressing', savedPath: ''};
  owner.downloads.set(record.id, record);
  item.once('done', (_event, state) => {
    record.status = state;
    if (state === 'completed') record.savedPath = item.getSavePath();
    record.item = null;
    const finished = [...owner.downloads.values()].filter(entry => !entry.item);
    for (const entry of finished.slice(0, Math.max(0, finished.length - 50))) owner.downloads.delete(entry.id);
    if (owner !== workspace || resetting || !window || window.isDestroyed()) return;
    const labels = {completed: 'Download saved', interrupted: 'Download interrupted', cancelled: 'Download cancelled'};
    window.webContents.send('browser:notice', (labels[state] ?? 'Download finished') + ': ' + safeName);
  });

  // An attachment has no document commit, so keep the last page visible.
  if (tab.pending && item.getURLChain().includes(new URL(tab.url).href)) {
    const committed = contents.getURL();
    tab.url = canNavigate(committed) ? committed : '';
    tab.title = tab.url ? contents.getTitle() || new URL(tab.url).hostname : 'New tab';
    tab.pending = false;
    tab.loading = false;
    tab.view.setVisible(Boolean(tab.url));
    sendState();
  }
}

function downloadsAction(owner, name, id) {
  if (owner !== workspace || resetting) return {ok: false, message: 'Workspace changed.'};
  if (name === 'list') {
    const items = [...owner.downloads.values()].reverse().map(record => ({
      id: record.id,
      name: record.name,
      origin: record.origin,
      status: record.item ? record.item.getState() : record.status,
      received: record.item?.getReceivedBytes() ?? null,
      total: record.item?.getTotalBytes() ?? null,
      canCancel: Boolean(record.item),
      canReveal: Boolean(record.savedPath)
    }));
    return {ok: true, items};
  }
  const record = owner.downloads.get(id);
  if (name === 'cancel' && record?.item) {
    record.item.cancel();
    return {ok: true};
  }
  if (name === 'reveal' && record?.savedPath) {
    shell.showItemInFolder(record.savedPath);
    return {ok: true};
  }
  return {ok: false, message: 'That download action is unavailable.'};
}

function makeWorkspace(preferredName) {
  const id = randomUUID();
  let name = preferredName;
  if (name) {
    for (let number = 2; workspaceNameInUse(name); number++) {
      const suffix = ' (' + number + ')';
      name = preferredName.slice(0, 40 - suffix.length) + suffix;
    }
  } else {
    do {
      name = 'Workspace ' + nextWorkspace++;
    } while (workspaceNameInUse(name));
  }
  const item = {id, name, color: 'ivory', tabs: new Map(), active: undefined, split: null, downloads: new Map(), mediaPermissions: new Map(), session: createSession()};
  workspaces.set(id, item);
  return item;
}

function workspaceNameInUse(name, exceptId) {
  return [...workspaces.values()].some(item =>
    item.id !== exceptId && item.name.toLowerCase() === name.toLowerCase());
}

function renameWorkspace(value) {
  if (value?.id !== workspace.id) return {ok: false, message: 'The active workspace changed.'};
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) {
    return {ok: false, message: 'Enter a workspace name of 1–40 characters.'};
  }
  if (workspaceNameInUse(name, workspace.id)) return {ok: false, message: 'That workspace name is already in use.'};
  workspace.name = name;
  sendState();
  return {ok: true};
}

function switchWorkspace(id) {
  const next = workspaces.get(id);
  if (!next || next === workspace) return;
  closeFind();
  closeInspector();
  closeUtilityPanel();
  for (const tab of workspace.tabs.values()) tab.view?.setVisible(false);
  workspace = next;
  if (workspace.active) selectTab(workspace.active);
  else addTab();
}

function openProject(id) {
  const preset = listPresets().find(item => item.id === id);
  if (!preset) return {ok: false, message: 'Project preset not found.'};
  if (workspaces.size >= maxWorkspaces) return {ok: false, message: 'End a workspace before opening a new project.'};
  closeFind();
  closeInspector();
  closeUtilityPanel();
  for (const tab of workspace.tabs.values()) tab.view?.setVisible(false);
  workspace = makeWorkspace(preset.name);
  const ids = preset.urls.map(url => {
    const id = addTab(false);
    const tab = workspace.tabs.get(id);
    tab.url = url;
    tab.title = new URL(url).hostname;
    return id;
  });
  if (preset.split) workspace.split = ids.slice(0, 2);
  selectTab(ids[0]);
  if (preset.split) restorePage(workspace.tabs.get(ids[1]));
  return {ok: true, close: true};
}

function paletteAction(name, value) {
  if (resetting) return {ok: false, message: 'Session reset in progress.'};
  try {
    if (name === 'state') {
      const workspacesForPalette = [...workspaces.values()].map(({id, name}) => ({id, name}));
      const active = workspace.tabs.get(workspace.active);
      const features = {
        tools: utilityPanel?.kind === 'tools',
        devtools: Boolean(inspector),
        responsive: Boolean(active?.viewport),
        split: Boolean(workspace.split)
      };
      try {
        return {ok: true, presets: listPresets(), workspaces: workspacesForPalette, features};
      } catch (error) {
        return {ok: true, presets: [], workspaces: workspacesForPalette, features, storageError: error.message};
      }
    }
    if (name === 'save-preset') {
      savePreset(value);
      return {ok: true};
    }
    if (name === 'delete-preset') {
      deletePreset(value);
      return {ok: true};
    }
    if (name === 'open-project') return openProject(value);
    if (name === 'switch-workspace') {
      if (!workspaces.has(value)) return {ok: false, message: 'Workspace not found.'};
      switchWorkspace(value);
      return {ok: true, close: true};
    }
    if (name === 'tool' && ['json', 'password', 'url', 'timestamp', 'diff', 'jwt', 'base64', 'clock', 'downloads'].includes(value)) {
      toggleTools(value);
      return {ok: true, close: true};
    }
    const tab = workspace.tabs.get(workspace.active);
    if (name === 'tools') {
      toggleTools();
      return {ok: true, close: true};
    }
    if (name === 'devtools') {
      if (!tab?.view) return {ok: false, message: 'Open a page to use DevTools.'};
      toggleInspector();
      return {ok: true, close: true};
    }
    if (name === 'responsive') {
      const result = setViewport(tab, tab?.viewport ? null : {width: 360, height: 800});
      return {...result, close: result.ok};
    }
    if (name === 'find') {
      if (!currentSite()) return {ok: false, message: 'Open a page to find text.'};
      return {ok: true, close: true, afterClose: () => openFind(tab)};
    }
    if (name === 'reset-media') {
      const site = currentSite();
      if (!site || !workspace.mediaPermissions.has(site.origin)) {
        return {ok: false, message: 'No camera or microphone choice is saved for this site.'};
      }
      const owner = workspace;
      return {ok: true, close: true, afterClose: () => resetMediaPermissions(owner, site.origin)};
    }
    if (name === 'private') {
      return {ok: true, close: true, afterClose: openWorkspaceSettings};
    }
    if (name === 'authenticator') {
      return {ok: true, close: true, afterClose: toggleAuthenticator};
    }
    if (name === 'split') {
      const result = toggleSplit();
      return {...result, close: result.ok};
    }
  } catch (error) {
    return {ok: false, message: error.message};
  }
  return {ok: false, message: 'Unknown command.'};
}

function currentSite() {
  const tab = workspace.tabs.get(workspace.active);
  const url = tab?.view?.webContents.getURL();
  if (!url || !canNavigate(url) || tab.pending || tab.error) return null;
  return {tabId: tab.id, origin: new URL(url).origin};
}

async function resetMediaPermissions(owner, origin) {
  try {
    const result = await dialog.showMessageBox(window, {
      type: 'question',
      title: 'Reset site permissions',
      message: 'Reset camera and microphone permissions?',
      detail: origin + '\nOpen pages for this site will restart to stop active capture.',
      buttons: ['Cancel', 'Reset permissions'], defaultId: 0, cancelId: 0, noLink: true
    });
    if (result.response !== 1 || owner !== workspace || resetting || window.isDestroyed()) return;
    owner.mediaPermissions.delete(origin);
    for (const tab of owner.tabs.values()) {
      const contents = tab.view?.webContents;
      if (!contents || mediaOrigin(contents.getURL()) !== origin) continue;
      disposeView(tab);
      if (isDisplayed(tab.id)) restorePage(tab);
    }
    window.webContents.send('browser:notice', 'Camera and microphone permissions reset.');
  } catch {
    if (!window.isDestroyed()) window.webContents.send('browser:notice', 'Could not reset site permissions.');
  }
}

function openLinkInTab(url) {
  if (!canNavigate(url)) return;
  const id = addTab(false);
  if (!id) {
    window.webContents.send('browser:notice', 'Up to 12 tabs per workspace.');
    return;
  }
  loadPage(workspace.tabs.get(id), url).catch(() => {});
}

function createView(tab) {
  const view = new WebContentsView({
    webPreferences: {
      session: workspace.session, sandbox: true, contextIsolation: true,
      nodeIntegration: false, webSecurity: true, spellcheck: false,
      navigateOnDragDrop: false
    }
  });
  tab.view = view;
  view.setVisible(false);
  window.contentView.addChildView(view);
  const contents = view.webContents;
  let linkClickAt = 0;
  contents.setWindowOpenHandler(details => {
    const recentClick = linkClickAt && performance.now() - linkClickAt < 750;
    linkClickAt = 0;
    if (recentClick && details.disposition === 'background-tab' &&
        !details.postBody && !resetting && isDisplayed(tab.id) && tab.view === view) {
      // Route the clicked link through an isolated browser tab, without a window.opener.
      queueMicrotask(() => {
        if (!resetting && isDisplayed(tab.id) && tab.view === view) openLinkInTab(details.url);
      });
    }
    return {action: 'deny'};
  });
  contents.on('context-menu', (_event, {x, y, linkURL}) => {
    if (!isDisplayed(tab.id) || resetting) return;
    if (workspace.active !== tab.id) selectTab(tab.id);
    const entries = [];
    if (canNavigate(linkURL)) {
      entries.push({
        label: 'Open Link in New Tab',
        click: () => {
          if (isDisplayed(tab.id) && tab.view === view && !resetting) openLinkInTab(linkURL);
        }
      }, {type: 'separator'});
    }
    entries.push({
      label: 'Inspect element',
      click: () => {
        if (workspace.active !== tab.id || tab.view !== view || resetting) return;
        openInspector(tab);
        contents.inspectElement(x, y);
      }
    });
    Menu.buildFromTemplate(entries).popup({window});
  });
  const guard = (event, url) => {
    if (canNavigate(url)) return;
    event.preventDefault();
    fail(tab, 'Navigation blocked. Use an HTTP or HTTPS address.');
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
    if (isDisplayed(tab.id)) view.setVisible(true);
    sendState();
  }
  contents.on('did-frame-navigate', (_event, url) => {
    if (tab.view !== view) return;
    // Session storage can outlive a frame being removed or navigated away.
    tab.visitedOrigins.add(new URL(url).origin);
  });
  contents.on('did-navigate', (event, url) => {
    if (pageFind?.target === contents) closeFind();
    updateAddress(event, url);
  });
  contents.on('found-in-page', (_event, result) => {
    if (pageFind?.target !== contents || pageFind.requestId !== result.requestId) return;
    if (result.matches >= 0) pageFind.count = result.matches;
    if (result.activeMatchOrdinal >= 0) pageFind.current = result.activeMatchOrdinal;
    sendState();
  });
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
  const activatePane = () => {
    if (!resetting && tab.view === view && isDisplayed(tab.id) && workspace.active !== tab.id) selectTab(tab.id);
  };
  contents.on('focus', activatePane);
  contents.on('before-mouse-event', (_event, input) => {
    if (input.type === 'mouseDown' || input.type === 'mouseUp') {
      linkClickAt = input.button === 'left' || input.button === 'middle' ? performance.now() : 0;
    }
    if (input.type === 'mouseDown') activatePane();
  });
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    activatePane();
    if (handleShortcut(input)) event.preventDefault();
  });
  return view;
}

function fail(tab, message) {
  if (tab.view && pageFind?.target === tab.view.webContents) closeFind();
  tab.error = message;
  tab.pending = false;
  tab.loading = false;
  tab.view?.setVisible(false);
  sendState();
}

function navigate(tab, input) {
  const url = resolveAddress(input);
  if (!url) return {ok: false, message: 'Enter an HTTP or HTTPS address, localhost port, or search terms.'};
  loadPage(tab, url).catch(() => {
    // did-fail-load reports main frame errors and ignores superseded requests.
  });
  return {ok: true};
}

function loadPage(tab, url, options) {
  const view = tab.view ?? createView(tab);
  if (pageFind?.target === view.webContents) closeFind();
  tab.url = url;
  tab.title = new URL(url).hostname;
  tab.pending = true;
  tab.error = '';
  view.setVisible(false);
  layout();
  const loading = view.webContents.loadURL(url, options);
  tab.loadRequest = loading;
  sendState();
  return loading;
}

async function restorePage(tab, ignoreCache = false) {
  if (!canNavigate(tab.url)) {
    fail(tab, 'The saved page address is unavailable.');
    return false;
  }

  const options = ignoreCache ? {extraHeaders: 'Cache-Control: no-cache\nPragma: no-cache'} : undefined;
  const loading = loadPage(tab, tab.url, options);
  const view = tab.view;
  const contents = view.webContents;
  try {
    await loading;
    return true;
  } catch {
    if (tab.view === view && tab.loadRequest === loading && !tab.error && tab.pending &&
        !contents.isDestroyed() && !contents.isLoading()) {
      fail(tab, 'The page could not be reloaded.');
    }
    return false;
  }
}

async function resetSession() {
  closeUtilityPanel();
  resetting = true;
  sendState();
  const previous = workspace;
  for (const record of previous.downloads.values()) record.item?.cancel();
  for (const tab of previous.tabs.values()) disposeView(tab);
  workspaces.delete(previous.id);
  try {
    await previous.session.closeAllConnections();
    await previous.session.clearData();
  } finally {
    resetting = false;
    if (window && !window.isDestroyed()) {
      workspace = workspaces.values().next().value ?? makeWorkspace();
      if (workspace.active) selectTab(workspace.active);
      else addTab();
    }
  }
  return {ok: true};
}

async function resetSite(expected) {
  const site = currentSite();
  if (!site || expected?.origin !== site.origin || expected?.tabId !== site.tabId) {
    return {ok: false, message: 'The active site changed. Confirm the new site to continue.'};
  }

  resetting = true;
  sendState();
  const activeTab = workspace.tabs.get(site.tabId);
  let reloaded = false;
  try {
    // Recreate affected tabs to drop session storage for embedded origins too.
    for (const tab of workspace.tabs.values()) {
      const committed = tab.view?.webContents.getURL();
      const matchesPage = [committed, tab.url].some(url => url && new URL(url).origin === site.origin);
      if (!matchesPage && !tab.visitedOrigins.has(site.origin)) continue;
      disposeView(tab);
      tab.error = '';
      tab.loading = false;
      tab.pending = false;
    }
    await workspace.session.clearData({
      origins: [site.origin],
      originMatchingMode: 'origin-in-all-contexts'
    });
  } finally {
    resetting = false;
    if (window && !window.isDestroyed()) reloaded = await restorePage(activeTab);
  }
  return reloaded ? {ok: true} : {ok: false, message: 'Site data cleared, but the page could not be reloaded.'};
}

function closeUtilityPanel() {
  if (!utilityPanel) return;
  const {view} = utilityPanel;
  utilityPanel = null;
  if (view) {
    window.contentView.removeChildView(view);
    if (!view.webContents.isDestroyed()) view.webContents.close({waitForBeforeUnload: false});
  }
  layout();
  sendState();
}

function openUtilityPanel(kind, createView) {
  closeInspector();
  closeUtilityPanel();
  const view = createView(failedView => {
    if (utilityPanel?.view === failedView) closeUtilityPanel();
  });
  utilityPanel = {kind, view};
  window.contentView.addChildView(view);
  view.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && handleShortcut(input)) event.preventDefault();
  });
  layout();
  sendState();
  return view;
}

function openWorkspaceSettings() {
  if (utilityPanel?.kind === 'workspace') return;
  closeInspector();
  closeUtilityPanel();
  utilityPanel = {kind: 'workspace'};
  layout();
  sendState();
}

function toggleTools(section) {
  if (utilityPanel?.kind === 'tools') {
    if (section) selectTool(utilityPanel.view, section);
    else closeUtilityPanel();
    return;
  }
  const owner = workspace;
  const view = openUtilityPanel('tools', onFailure =>
    createToolsView(onFailure, (name, id) => downloadsAction(owner, name, id)));
  if (section) selectTool(view, section);
}

function toggleAuthenticator() {
  if (utilityPanel?.kind === 'authenticator') closeUtilityPanel();
  else openUtilityPanel('authenticator', createAuthenticatorView);
}

function closeInspector(closeTarget = true) {
  if (!inspector) return;
  const {view, target, onClosed} = inspector;
  inspector = null;
  window.contentView.removeChildView(view);
  if (!target.isDestroyed()) {
    target.removeListener('devtools-closed', onClosed);
    if (closeTarget) target.closeDevTools();
  }
  if (!view.webContents.isDestroyed()) view.webContents.close({waitForBeforeUnload: false});
  layout();
  sendState();
}

function toggleInspector() {
  if (inspector) closeInspector();
  else openInspector(workspace.tabs.get(workspace.active));
}

function openInspector(tab) {
  if (inspector) return;
  const target = tab?.view?.webContents;
  if (!target) return;
  closeUtilityPanel();
  const view = new WebContentsView({
    webPreferences: {
      session: workspace.session, sandbox: true, contextIsolation: true,
      nodeIntegration: false, spellcheck: false
    }
  });
  const tools = view.webContents;
  tools.setWindowOpenHandler(() => ({action: 'deny'}));
  tools.on('will-navigate', event => {
    if (!event.url.startsWith('devtools://devtools/')) event.preventDefault();
  });
  tools.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && handleShortcut(input)) event.preventDefault();
  });
  const onClosed = () => {
    if (inspector?.view === view) closeInspector(false);
  };
  inspector = {tabId: tab.id, view, target, onClosed};
  target.once('devtools-closed', onClosed);
  tools.once('render-process-gone', () => {
    if (inspector?.view === view) closeInspector();
  });
  window.contentView.addChildView(view);
  layout();
  target.setDevToolsWebContents(tools);
  target.openDevTools({mode: 'detach'});
  sendState();
}

function resizeSidePanel(position) {
  if (!hasSidePanel() || !Number.isFinite(position)) return;
  const [width] = window.getContentSize();
  const panelWidth = Math.max(minimumPanelWidth(), Math.min(width - minPaneWidth - dividerWidth,
    width - Math.round(position) - dividerWidth));
  if (utilityPanel) utilityWidth = panelWidth;
  else inspectorWidth = panelWidth;
  layout();
  sendState();
}

function setViewport(tab, size) {
  const contents = tab?.view?.webContents;
  if (!contents) return {ok: false, message: 'Open a page to check its layout.'};
  if (size !== null && ![size?.width, size?.height].every(value =>
    Number.isInteger(value) && value >= 200 && value <= 4000)) {
    return {ok: false, message: 'Enter viewport dimensions from 200 to 4000 pixels.'};
  }
  tab.viewport = size === null ? null : {width: size.width, height: size.height};
  if (!tab.viewport) contents.disableDeviceEmulation();
  layout();
  sendState();
  return {ok: true};
}

function openFind(tab) {
  const target = tab?.view?.webContents;
  if (!target || tab.pending || tab.error || !target.getURL()) return;
  if (!pageFind) pageFind = {target, query: '', requestId: null, count: 0, current: 0};
  sendState();
  window.webContents.focus();
  window.webContents.send('browser:focus-find');
}

function closeFind() {
  if (!pageFind) return;
  const {target, query} = pageFind;
  pageFind = null;
  if (query && !target.isDestroyed()) target.stopFindInPage('clearSelection');
  sendState();
}

function findText(query, forward = true) {
  if (!pageFind || typeof query !== 'string' || query.length > 512) return;
  const {target} = pageFind;
  const sameQuery = pageFind.query === query;
  pageFind.query = query;
  if (!sameQuery) {
    pageFind.count = 0;
    pageFind.current = 0;
  }
  if (!query) {
    pageFind.requestId = null;
    target.stopFindInPage('clearSelection');
    sendState();
    return;
  }
  pageFind.requestId = target.findInPage(query, {forward, findNext: sameQuery});
}

function reloadTab(tab, ignoreCache = false) {
  if (tab?.url && (tab.pending || tab.error || !tab.view)) {
    // Chromium's reload targets the current history entry until a new navigation commits.
    if (tab.pending) tab.view?.webContents.stop();
    return restorePage(tab, ignoreCache).then(ok => ({ok, message: 'The page could not be reloaded.'}));
  }
  const contents = tab?.view?.webContents;
  if (ignoreCache) contents?.reloadIgnoringCache();
  else contents?.reload();
  return {ok: true};
}

function moveHistory(tab, direction) {
  const history = tab?.view?.webContents.navigationHistory;
  if (direction === 'back' && history?.canGoBack()) history.goBack();
  if (direction === 'forward' && history?.canGoForward()) history.goForward();
}

function cycleTab(backward) {
  const ids = [...workspace.tabs.keys()];
  const index = ids.indexOf(workspace.active);
  const offset = backward ? -1 : 1;
  selectTab(ids[(index + offset + ids.length) % ids.length]);
}

function handleShortcut(input) {
  if (resetting) return false;
  const primary = input.control || input.meta;
  const key = input.key.toLowerCase();
  const tab = workspace.tabs.get(workspace.active);
  const digit = /^Digit([0-9])$/.exec(input.code)?.[1] ?? (/^[0-9]$/.test(key) ? key : null);
  if ((process.platform === 'darwin' ? input.meta : input.control) && input.shift && !input.alt && digit !== null) {
    const id = [...workspaces.keys()][(Number(digit) + 9) % 10];
    if (id) switchWorkspace(id);
  } else if (primary && !input.alt && !input.shift && key === 'k') {
    openPalette(window, paletteAction);
  } else if (!input.alt && (key === 'f5' || (primary && key === 'r'))) {
    reloadTab(tab, input.shift || (primary && key === 'f5'));
  } else if (input.alt && !primary && !input.shift && ['arrowleft', 'arrowright'].includes(key)) {
    moveHistory(tab, key === 'arrowleft' ? 'back' : 'forward');
  } else if (process.platform === 'darwin' && input.meta && !input.alt && !input.shift && ['[', ']'].includes(key)) {
    moveHistory(tab, key === '[' ? 'back' : 'forward');
  } else if (input.control && !input.alt && !input.meta && key === 'tab') {
    cycleTab(input.shift);
  } else if (primary && !input.alt && !input.shift && /^[1-9]$/.test(key)) {
    const ids = [...workspace.tabs.keys()];
    selectTab(key === '9' ? ids.at(-1) : ids[Number(key) - 1]);
  } else if (primary && key === 'f') {
    openFind(workspace.tabs.get(workspace.active));
  } else if (primary && key === 'l') {
    closeFind();
    window.webContents.focus();
    window.webContents.send('browser:focus-address');
  } else if (primary && key === 't') {
    if (addTab()) {
      window.webContents.focus();
      window.webContents.send('browser:focus-address');
    }
  } else if (primary && key === 'w') {
    closeTab(workspace.active);
  } else if (key === 'f12' || (primary && input.shift && key === 'i')) {
    toggleInspector();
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
  const tab = workspace.tabs.get(workspace.active);
  switch (action) {
    case 'add': return {ok: Boolean(addTab()), message: 'Up to 12 tabs per workspace.'};
    case 'select': selectTab(value); break;
    case 'close': closeTab(value); break;
    case 'navigate': return tab && navigate(tab, value);
    case 'back':
    case 'forward': moveHistory(tab, action); break;
    case 'reload': return reloadTab(tab);
    case 'devtools': toggleInspector(); break;
    case 'open-workspace-settings': openWorkspaceSettings(); break;
    case 'close-side-panel':
      if (utilityPanel) closeUtilityPanel();
      else closeInspector();
      break;
    case 'toggle-split': return toggleSplit();
    case 'authenticator': toggleAuthenticator(); break;
    case 'open-tools': toggleTools(); break;
    case 'open-palette': openPalette(window, paletteAction); break;
    case 'open-find': openFind(tab); break;
    case 'close-find': closeFind(); break;
    case 'find-text': findText(value?.query, value?.forward !== false); break;
    case 'resize-side-panel': resizeSidePanel(value); break;
    case 'set-viewport': return setViewport(tab, value);
    case 'copy': if (tab?.url) return clipboard.writeText(tab.url).then(() => ({ok: true})); break;
    case 'new-workspace':
      if (workspaces.size >= maxWorkspaces) return {ok: false, message: `Up to ${maxWorkspaces} workspaces.`};
      switchWorkspace(makeWorkspace().id);
      break;
    case 'switch-workspace': switchWorkspace(value); break;
    case 'rename-workspace': return renameWorkspace(value);
    case 'set-workspace-color':
      if (value?.id !== workspace.id) return {ok: false, message: 'The active workspace changed.'};
      if (!workspaceColors.has(value.color)) return {ok: false, message: 'Choose a supported workspace color.'};
      workspace.color = value.color;
      sendState();
      break;
    case 'reset-site': return resetSite(value);
    case 'reset': return resetSession();
  }
  return {ok: true};
});

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('class', 'Lilibrowser');
} else if (process.platform === 'win32') {
  app.setAppUserModelId('com.scatechind.lilibrowser');
}

// Keep the encrypted vault under one writer for each app profile.
const ownsProfile = app.requestSingleInstanceLock();
if (!ownsProfile) app.quit();
app.on('second-instance', () => {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.focus();
});

const ready = app.whenReady().then(async () => {
  if (!ownsProfile) return;
  Menu.setApplicationMenu(null);
  const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'lilibrowser.png'));
  app.dock?.setIcon(icon);
  workspace = makeWorkspace();
  window = new BrowserWindow({
    icon,
    title: 'Lilibrowser · ' + workspace.name,
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform === 'darwin' ? true : {
      color: '#00000000', symbolColor: '#242823', height: titleBarHeight
    },
    ...(process.platform === 'darwin' ? {trafficLightPosition: {x: 12, y: 11}} : {}),
    width: 1440, height: 920, minWidth: 880, minHeight: 660,
    backgroundColor: '#f7f6f2', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      spellcheck: false, devTools: false
    }
  });
  window.on('page-title-updated', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && handleShortcut(input)) event.preventDefault();
  });
  window.on('resize', () => {
    layout();
    if (hasSidePanel() || workspace.split) sendState();
  });
  window.on('close', () => {
    closeUtilityPanel();
    for (const item of workspaces.values()) {
      for (const record of item.downloads.values()) record.item?.cancel();
      for (const tab of item.tabs.values()) disposeView(tab);
    }
  });
  addTab();
  await window.loadFile(shellPath);
  return window;
});

app.on('window-all-closed', () => app.quit());
module.exports = {ready};
