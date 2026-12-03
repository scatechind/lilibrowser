const find = id => document.getElementById(id);
const address = find('address');
const tabList = find('tabs');
const feedback = find('feedback');
const reset = find('reset');
const resetView = find('reset-view');
const workspaceSelect = find('workspace-select');
let site;
let confirmation;
const workspaceActions = ['workspace-select', 'new-workspace', 'reset-site', 'end-workspace'];
const tabItems = new Map();
let displayedTab;
let displayedURL;
let feedbackTimer;

function notify(message) {
  clearTimeout(feedbackTimer);
  feedback.textContent = message;
  feedbackTimer = setTimeout(() => { feedback.textContent = ''; }, 2400);
}

async function action(name, value) {
  try {
    const response = await window.browser.action(name, value);
    if (response?.ok === false) notify(response.message);
    return response;
  } catch {
    notify('The browser could not complete that action.');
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
  for (const {id, name} of state.workspaces) {
    if (![...workspaceSelect.options].some(option => option.value === id)) {
      workspaceSelect.add(new Option(name, id));
    }
  }
  for (const option of [...workspaceSelect.options]) {
    if (!state.workspaces.some(item => item.id === option.value)) option.remove();
  }
  workspaceSelect.value = state.workspaceId;
  find('new-workspace').disabled = state.workspaces.length >= 6;
  find('reset-site').disabled = !site;
  const isNewTab = Boolean(active && !active.url && !state.resetting);
  document.body.classList.toggle('new-tab', isNewTab);
  find('start').hidden = !isNewTab;
  find('error').hidden = !active?.error;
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
  message.hidden = !mode;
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
  reset.setAttribute('aria-expanded', String(visible));
  for (const selector of ['.navigation', '.tabs', '.address-slot', '#devtools', '#reset']) {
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

if (navigator.platform.startsWith('Mac')) {
  find('address-key').textContent = '⌘ L';
}

window.browser.onState(render);
window.browser.onFocusAddress(focusAddress);
action('state').then(state => { if (state) render(state); });
