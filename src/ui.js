const find = id => document.getElementById(id);
const address = find('address');
const tabList = find('tabs');
const feedback = find('feedback');
const commands = find('open-palette');
const sidePanelHeader = find('side-panel-header');
const resetView = find('reset-view');
const findBar = find('find-bar');
const findInput = find('find-input');
const findCount = find('find-count');
const workspaceSelect = find('workspace-select');
const titleWorkspaces = find('title-bar-workspaces');
const workspaceButtons = new Map();
const workspaceModifier = navigator.platform.startsWith('Mac') ? 'Meta' : 'Control';
const activeWorkspace = find('active-workspace');
const workspaceColor = find('workspace-color');
const activeWorkspaceName = find('active-workspace-name');
const responsiveBar = find('responsive-bar');
const viewportSize = find('viewport-size');
const viewportWidth = find('viewport-width');
const viewportHeight = find('viewport-height');
const divider = find('side-panel-divider');
const splitView = find('split-view');
const paneNames = ['left', 'right'];
let splitTabs;
let viewport;
let dividerPosition;
const renameForm = find('rename-form');
const workspaceName = find('workspace-name');
const renameError = find('rename-error');
let renameId;
let site;
let confirmation;
const workspaceActions = ['workspace-select', 'new-workspace', 'rename-workspace', 'workspace-color-field', 'reset-site', 'end-workspace'];
const tabItems = new Map();
let displayedTab;
let displayedURL;
let feedbackTimer;

function notify(message) {
  clearTimeout(feedbackTimer);
  feedback.textContent = message;
  feedbackTimer = setTimeout(() => { feedback.textContent = ''; }, 2400);
}

async function action(name, value, report = notify) {
  try {
    const response = await window.browser.action(name, value);
    if (response?.ok === false) report(response.message);
    return response;
  } catch {
    report('The browser could not complete that action.');
    return null;
  }
}

function focusAddress() {
  address.focus();
  address.select();
}

function newTabItem(tab) {
  const row = document.createElement('li');
  const select = document.createElement('button');
  const icon = document.createElement('span');
  const title = document.createElement('span');
  const close = document.createElement('button');
  select.type = close.type = 'button';
  select.className = 'tab-select';
  close.className = 'tab-close';
  icon.setAttribute('aria-hidden', 'true');
  close.textContent = '×';
  select.append(icon, title);
  row.append(select, close);
  select.addEventListener('click', () => action('select', tab.id));
  close.addEventListener('click', async () => {
    await action('close', tab.id);
    if (document.activeElement === document.body) find('new-tab').focus();
  });
  tabList.append(row);
  return {row, select, icon, title, close};
}

function renderSplit(state) {
  splitTabs = state.split;
  splitView.hidden = !splitTabs;
  document.body.classList.toggle('split-mode', Boolean(splitTabs));
  if (!splitTabs) return;

  splitView.style.setProperty('--split-width', state.splitWidth + 'px');
  for (const [index, side] of paneNames.entries()) {
    const tab = state.tabs.find(item => item.id === splitTabs[index]);
    const heading = find('split-' + side);
    const message = find('split-' + side + '-message');
    heading.textContent = tab?.title ?? 'New tab';
    heading.setAttribute('aria-label', side + ' pane: ' + heading.textContent);
    heading.setAttribute('aria-pressed', String(tab?.id === state.active));
    const emptyText = !tab?.url
      ? 'Select this pane and enter an address.'
      : tab.error ? tab.error : tab.pending ? 'Loading…' : !tab.hasPage ? 'Select this pane to reload.' : '';
    message.hidden = !emptyText;
    message.textContent = emptyText;
  }
}

function renderWorkspaceButtons(state) {
  for (const [id, button] of workspaceButtons) {
    if (state.workspaces.some(item => item.id === id)) continue;
    button.remove();
    workspaceButtons.delete(id);
  }

  for (const [index, {id, name}] of state.workspaces.entries()) {
    let button = workspaceButtons.get(id);
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      const number = document.createElement('span');
      number.className = 'workspace-number';
      number.setAttribute('aria-hidden', 'true');
      button.append(number, document.createElement('span'));
      button.addEventListener('click', () => action('switch-workspace', id));
      workspaceButtons.set(id, button);
      titleWorkspaces.append(button);
    }
    const key = String((index + 1) % 10);
    button.firstElementChild.textContent = String(index + 1);
    button.lastElementChild.textContent = name;
    button.title = name + ' (' + (workspaceModifier === 'Meta' ? '⌘' : 'Ctrl') + '+Shift+' + key + ')';
    button.setAttribute('aria-keyshortcuts', workspaceModifier + '+Shift+' + key);
    if (id === state.workspaceId) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
    button.disabled = state.resetting;
  }
}

function render(state) {
  const active = state.tabs.find(tab => tab.id === state.active);
  const liveIds = new Set(state.tabs.map(tab => tab.id));
  for (const [id, item] of tabItems) {
    if (liveIds.has(id)) continue;
    item.row.remove();
    tabItems.delete(id);
  }
  for (const tab of state.tabs) {
    const item = tabItems.get(tab.id) ?? newTabItem(tab);
    tabItems.set(tab.id, item);
    const selected = tab.id === state.active;
    item.row.classList.toggle('selected', selected);
    item.select.setAttribute('aria-current', selected ? 'true' : 'false');
    item.select.title = tab.title;
    item.title.textContent = tab.title;
    item.icon.textContent = tab.loading ? '◌' : '';
    item.icon.hidden = !tab.loading;
    if (selected && displayedTab !== active.id) item.row.scrollIntoView({block: 'nearest', inline: 'nearest'});
    item.close.setAttribute('aria-label', 'Close ' + tab.title);
  }

  if (state.viewport && (displayedTab !== active?.id || viewport?.width !== state.viewport.width ||
      viewport?.height !== state.viewport.height)) {
    viewportWidth.value = state.viewport.width;
    viewportHeight.value = state.viewport.height;
    const preset = state.viewport.width + 'x' + state.viewport.height;
    viewportSize.value = [...viewportSize.options].some(option => option.value === preset) ? preset : 'custom';
  }
  viewport = state.viewport;
  responsiveBar.hidden = !viewport;
  document.body.classList.toggle('responsive-mode', Boolean(viewport));
  document.body.classList.toggle('utility-panel-open', Boolean(state.utilityPanel));
  if (state.utilityPanel) {
    document.body.style.setProperty('--utility-page-width', state.divider + 'px');
  }
  dividerPosition = state.divider;
  divider.hidden = dividerPosition === null;
  sidePanelHeader.hidden = divider.hidden;
  if (!divider.hidden) {
    const label = {tools: 'Tools', authenticator: 'Authenticator', workspace: 'Workspace Settings'}[state.utilityPanel] ?? 'DevTools';
    find('side-panel-title').textContent = label;
    find('close-side-panel').setAttribute('aria-label', 'Close ' + label);
    document.documentElement.style.setProperty('--divider-left', dividerPosition + 'px');
    divider.setAttribute('aria-valuemin', '300');
    divider.setAttribute('aria-valuemax', String(state.dividerMax));
    divider.setAttribute('aria-label', 'Resize ' + label);
    divider.setAttribute('aria-valuenow', String(dividerPosition));
  }

  if (displayedTab !== active?.id || displayedURL !== active?.url) {
    address.value = active?.url ?? '';
    displayedTab = active?.id;
    displayedURL = active?.url;
  }
  find('address-icon').textContent = active?.loading ? '◌' : '';
  find('new-tab').disabled = state.resetting || state.tabs.length >= 12;
  for (const [id, enabled] of Object.entries({
    back: active?.back, forward: active?.forward,
    reload: active?.url, copy: active?.url
  })) find(id).disabled = !enabled;

  address.disabled = state.resetting;
  commands.disabled = state.resetting;
  site = state.site;
  const finding = Boolean(state.find);
  if (findBar.hidden === finding) {
    findBar.hidden = !finding;
    for (const selector of ['.navigation', '.tabs', '.address-slot', '.tools']) {
      document.querySelector(selector).inert = finding;
    }
    if (!finding) findInput.value = '';
  }
  findCount.textContent = findInput.value && state.find
    ? state.find.count ? state.find.current + ' / ' + state.find.count : 'No matches'
    : '';
  for (const {id, name} of state.workspaces) {
    const option = [...workspaceSelect.options].find(item => item.value === id);
    if (option) option.textContent = name;
    else workspaceSelect.add(new Option(name, id));
  }
  for (const option of [...workspaceSelect.options]) {
    if (!state.workspaces.some(item => item.id === option.value)) option.remove();
  }
  workspaceSelect.value = state.workspaceId;
  document.documentElement.dataset.workspaceColor = state.workspaceColor;
  workspaceColor.value = state.workspaceColor;
  const workspaceSettingsOpen = state.utilityPanel === 'workspace';
  if (resetView.hidden === workspaceSettingsOpen) {
    updateConfirmation(null);
    resetView.hidden = !workspaceSettingsOpen;
    activeWorkspace.setAttribute('aria-expanded', String(workspaceSettingsOpen));
    renameId = undefined;
    renameError.textContent = '';
    if (workspaceSettingsOpen) workspaceSelect.focus();
  }
  const workspaceNameInDock = workspaceSelect.selectedOptions[0]?.textContent ?? '';
  if (activeWorkspaceName.textContent !== workspaceNameInDock) {
    activeWorkspaceName.textContent = workspaceNameInDock;
    activeWorkspace.title = workspaceNameInDock ? 'Workspace settings for ' + workspaceNameInDock : '';
    activeWorkspace.hidden = !workspaceNameInDock;
  }
  renderWorkspaceButtons(state);
  find('new-workspace').disabled = state.workspaces.length >= state.maxWorkspaces;
  find('reset-site').disabled = !site;
  renderSplit(state);
  const isNewTab = Boolean(active && !active.url && !state.resetting && !splitTabs);
  document.body.classList.toggle('new-tab', isNewTab);
  find('start').hidden = !isNewTab;
  find('error').hidden = Boolean(splitTabs) || !active?.error;
  find('error-message').textContent = active?.error ?? '';
}

address.addEventListener('input', () => { feedback.textContent = ''; });

find('address-form').addEventListener('submit', async event => {
  event.preventDefault();
  const result = await action('navigate', address.value);
  if (result?.ok && document.activeElement === address) address.blur();
});

for (const id of ['back', 'forward', 'reload']) {
  find(id).addEventListener('click', () => action(id));
}
commands.addEventListener('click', () => action('open-palette'));
activeWorkspace.addEventListener('click', () => {
  if (resetView.hidden) action('open-workspace-settings');
  else closeWorkspaceSettings();
});
find('close-side-panel').addEventListener('click', async () => {
  if (!resetView.hidden) await closeWorkspaceSettings();
  else if ((await action('close-side-panel'))?.ok) commands.focus();
});
findInput.addEventListener('input', () => {
  findCount.textContent = '';
  action('find-text', {query: findInput.value});
});
findBar.addEventListener('submit', event => {
  event.preventDefault();
  action('find-text', {query: findInput.value});
});
find('find-previous').addEventListener('click', () => action('find-text', {query: findInput.value, forward: false}));
async function dismissFind() {
  await action('close-find');
  commands.focus();
}
find('find-close').addEventListener('click', dismissFind);
findBar.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    dismissFind();
  } else if (event.key === 'Enter' && event.shiftKey && event.target === findInput) {
    event.preventDefault();
    action('find-text', {query: findInput.value, forward: false});
  }
});

for (const [index, side] of paneNames.entries()) {
  find('split-' + side).addEventListener('click', async () => {
    if (!splitTabs) return;
    const result = await action('select', splitTabs[index]);
    if (result?.ok && !address.value) focusAddress();
  });
}
viewportSize.addEventListener('change', () => {
  if (viewportSize.value === 'custom') {
    viewportWidth.focus();
    return;
  }
  const [width, height] = viewportSize.value.split('x').map(Number);
  action('set-viewport', {width, height});
});
responsiveBar.addEventListener('submit', event => {
  event.preventDefault();
  action('set-viewport', {width: viewportWidth.valueAsNumber, height: viewportHeight.valueAsNumber});
});
find('rotate-viewport').addEventListener('click', () => {
  if (viewport) action('set-viewport', {width: viewport.height, height: viewport.width});
});

let dragOffset = 0;
let pendingDividerPosition;
let dividerFrame;
divider.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  dragOffset = event.clientX - dividerPosition;
  divider.setPointerCapture(event.pointerId);
});
divider.addEventListener('pointermove', event => {
  if (!divider.hasPointerCapture(event.pointerId)) return;
  pendingDividerPosition = event.clientX - dragOffset;
  if (!dividerFrame) {
    dividerFrame = requestAnimationFrame(() => {
      dividerFrame = undefined;
      action('resize-side-panel', pendingDividerPosition);
    });
  }
});
divider.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  const delta = event.key === 'ArrowLeft' ? -20 : 20;
  action('resize-side-panel', dividerPosition + delta);
});

find('copy').addEventListener('click', async () => {
  if ((await action('copy'))?.ok) notify('Address copied');
});
find('retry').addEventListener('click', () => action('reload'));
find('new-tab').addEventListener('click', async () => {
  if ((await action('add'))?.ok) focusAddress();
});

function updateConfirmation(mode) {
  confirmation = mode === 'site' ? site : null;
  for (const id of workspaceActions) find(id).hidden = Boolean(mode);
  workspaceSelect.labels[0].hidden = Boolean(mode);
  const message = find('privacy-confirmation');
  message.hidden = mode !== 'site' && mode !== 'workspace';
  renameForm.hidden = mode !== 'rename';
  message.textContent = mode === 'site'
    ? 'Clear data for ' + confirmation.origin + '?'
    : 'Close all tabs and discard data in this workspace?';
  find('confirm-site').hidden = mode !== 'site';
  find('confirm-reset').hidden = mode !== 'workspace';
  find('cancel-reset').hidden = !mode;
}

async function closeWorkspaceSettings() {
  if (!resetView.hidden && (await action('close-side-panel'))?.ok) activeWorkspace.focus();
}

find('cancel-reset').addEventListener('click', () => {
  updateConfirmation(null);
  workspaceSelect.focus();
});
resetView.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeWorkspaceSettings();
  }
});
workspaceSelect.addEventListener('change', async () => {
  if ((await action('switch-workspace', workspaceSelect.value))?.ok) activeWorkspace.focus();
});
workspaceColor.addEventListener('change', () => {
  action('set-workspace-color', {id: workspaceSelect.value, color: workspaceColor.value});
});
find('new-workspace').addEventListener('click', async () => {
  await closeWorkspaceSettings();
  if ((await action('new-workspace'))?.ok) focusAddress();
});
find('rename-workspace').addEventListener('click', () => {
  renameId = workspaceSelect.value;
  workspaceName.value = workspaceSelect.selectedOptions[0].textContent;
  updateConfirmation('rename');
  workspaceName.focus();
  workspaceName.select();
});
workspaceName.addEventListener('input', () => { renameError.textContent = ''; });
renameForm.addEventListener('submit', async event => {
  event.preventDefault();
  const save = find('save-workspace-name');
  if (save.disabled) return;
  save.disabled = true;
  try {
    const result = await action('rename-workspace', {id: renameId, name: workspaceName.value},
      message => { renameError.textContent = message; });
    if (result?.ok && !renameForm.hidden) closeWorkspaceSettings();
  } finally {
    save.disabled = false;
  }
});
find('reset-site').addEventListener('click', () => {
  if (!site) return;
  updateConfirmation('site');
  find('cancel-reset').focus();
});
find('end-workspace').addEventListener('click', () => {
  updateConfirmation('workspace');
  find('cancel-reset').focus();
});
find('confirm-site').addEventListener('click', async () => {
  const expected = confirmation;
  await closeWorkspaceSettings();
  if ((await action('reset-site', expected))?.ok) notify('Site data cleared');
});
find('confirm-reset').addEventListener('click', async () => {
  await closeWorkspaceSettings();
  if ((await action('reset'))?.ok) notify('Workspace ended');
});

if (navigator.platform.startsWith('Mac')) {
  document.body.classList.add('mac-title-bar');
  find('address-key').textContent = '⌘ L';
  find('command-key').textContent = '⌘ K';
  find('back').title = 'Go back (⌘ + [)';
  find('forward').title = 'Go forward (⌘ + ])';
  find('reload').title = 'Reload (⌘ + R / F5). Hard reload (⌘ + Shift + R).';
}

window.browser.onState(render);
window.browser.onNotice(notify);
window.browser.onFocusAddress(focusAddress);
window.browser.onFocusFind(() => {
  findInput.focus();
  findInput.select();
});
action('state').then(state => { if (state) render(state); });
