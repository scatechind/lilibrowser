const find = id => document.getElementById(id);
const address = find('address');
const tabList = find('tabs');
const feedback = find('feedback');
const reset = find('reset');
const resetView = find('reset-view');
const findBar = find('find-bar');
const findInput = find('find-input');
const findCount = find('find-count');
const workspaceSelect = find('workspace-select');
const responsiveBar = find('responsive-bar');
const viewportSize = find('viewport-size');
const viewportWidth = find('viewport-width');
const viewportHeight = find('viewport-height');
const divider = find('side-panel-divider');
const splitView = find('split-view');
const splitToggle = find('split-toggle');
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
const workspaceActions = ['workspace-select', 'new-workspace', 'rename-workspace', 'reset-site', 'end-workspace'];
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
  splitToggle.disabled = state.resetting;
  splitToggle.setAttribute('aria-pressed', String(Boolean(splitTabs)));
  splitToggle.title = splitTabs ? 'Exit Split View' : 'Show two tabs side by side';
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
  find('responsive').setAttribute('aria-pressed', String(Boolean(viewport)));
  find('responsive').disabled = !active?.url || state.resetting;
  const toolsButton = find('open-tools');
  toolsButton.disabled = state.resetting;
  toolsButton.setAttribute('aria-pressed', String(state.toolsOpen));
  toolsButton.title = state.toolsOpen ? 'Close local developer tools' : 'Open local developer tools';
  document.body.classList.toggle('tools-open', state.toolsOpen);
  if (state.toolsOpen) {
    document.body.style.setProperty('--tools-page-width', state.toolsPageWidth + 'px');
  }
  dividerPosition = state.divider;
  divider.hidden = dividerPosition === null;
  if (!divider.hidden) {
    document.documentElement.style.setProperty('--divider-left', dividerPosition + 'px');
    divider.setAttribute('aria-valuemin', '300');
    divider.setAttribute('aria-valuemax', String(state.dividerMax));
    divider.setAttribute('aria-label', state.toolsOpen ? 'Resize Tools' : 'Resize DevTools');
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
    reload: active?.url, copy: active?.url, devtools: active?.url
  })) find(id).disabled = !enabled;

  find('devtools').setAttribute('aria-pressed', String(state.inspecting));
  address.disabled = state.resetting;
  reset.disabled = state.resetting;
  site = state.site;
  const finding = Boolean(state.find);
  if (finding && !resetView.hidden) showPrivacy(false);
  if (findBar.hidden === finding) {
    findBar.hidden = !finding;
    for (const selector of ['.navigation', '.tabs', '.address-slot', '.tools']) {
      document.querySelector(selector).inert = finding;
    }
    if (!finding) findInput.value = '';
  }
  find('find-page').disabled = !site || state.resetting;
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
  reset.title = 'Private workspace · ' + workspaceSelect.selectedOptions[0]?.textContent;
  find('new-workspace').disabled = state.workspaces.length >= 6;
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

for (const id of ['back', 'forward', 'reload', 'devtools']) {
  find(id).addEventListener('click', () => action(id));
}
find('open-palette').addEventListener('click', () => action('open-palette'));
find('open-tools').addEventListener('click', () => action('open-tools'));
find('authenticator').addEventListener('click', () => action('authenticator'));
find('find-page').addEventListener('click', () => action('open-find'));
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
  find('find-page').focus();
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

splitToggle.addEventListener('click', () => action('toggle-split'));
for (const [index, side] of paneNames.entries()) {
  find('split-' + side).addEventListener('click', async () => {
    if (!splitTabs) return;
    const result = await action('select', splitTabs[index]);
    if (result?.ok && !address.value) focusAddress();
  });
}
find('responsive').addEventListener('click', () => action('set-viewport', viewport ? null : {width: 360, height: 800}));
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
for (const button of document.querySelectorAll('[data-address]')) {
  button.addEventListener('click', () => action('navigate', button.dataset.address));
}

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
  find('cancel-reset').textContent = mode ? 'Cancel' : 'Close';
}

function showPrivacy(visible) {
  updateConfirmation(null);
  resetView.hidden = !visible;
  renameId = undefined;
  renameError.textContent = '';
  reset.setAttribute('aria-expanded', String(visible));
  for (const selector of ['.navigation', '.tabs', '.address-slot', '#open-palette', '#open-tools', '#authenticator', '#find-page', '#devtools', '#split-toggle', '#split-view', '#responsive', '#responsive-bar', '#side-panel-divider', '#reset']) {
    document.querySelector(selector).inert = visible;
  }
  (visible ? workspaceSelect : reset).focus();
}

reset.addEventListener('click', () => showPrivacy(true));
find('cancel-reset').addEventListener('click', () => showPrivacy(false));
resetView.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    showPrivacy(false);
  }
});
workspaceSelect.addEventListener('change', async () => {
  await action('switch-workspace', workspaceSelect.value);
  showPrivacy(false);
});
find('new-workspace').addEventListener('click', async () => {
  showPrivacy(false);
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
    if (result?.ok && !renameForm.hidden) showPrivacy(false);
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
  showPrivacy(false);
  if ((await action('reset-site', expected))?.ok) notify('Site data cleared');
});
find('confirm-reset').addEventListener('click', async () => {
  showPrivacy(false);
  if ((await action('reset'))?.ok) notify('Workspace ended');
});

if (!navigator.platform.startsWith('Mac')) find('open-palette').textContent = 'Ctrl K';
if (navigator.platform.startsWith('Mac')) {
  find('address-key').textContent = '⌘ L';
  find('back').title = 'Go back (⌘ + [)';
  find('forward').title = 'Go forward (⌘ + ])';
  find('reload').title = 'Reload (⌘ + R / F5). Hard reload (⌘ + Shift + R).';
}

window.browser.onState(render);
window.browser.onFocusAddress(focusAddress);
window.browser.onFocusFind(() => {
  findInput.focus();
  findInput.select();
});
action('state').then(state => { if (state) render(state); });
