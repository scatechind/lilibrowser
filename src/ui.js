const find = id => document.getElementById(id);
const address = find('address');
const tabList = find('tabs');
const feedback = find('feedback');
const reset = find('reset');
const resetView = find('reset-view');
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

  address.disabled = state.resetting;
  reset.disabled = state.resetting;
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

function confirmReset(visible) {
  resetView.hidden = !visible;
  reset.hidden = visible;
  reset.setAttribute('aria-expanded', String(visible));
  (visible ? find('cancel-reset') : reset).focus();
}

reset.addEventListener('click', () => confirmReset(true));
find('cancel-reset').addEventListener('click', () => confirmReset(false));
find('confirm-reset').addEventListener('click', async () => {
  confirmReset(false);
  if ((await action('reset'))?.ok) {
    focusAddress();
    notify('New private session started');
  }
});

if (navigator.platform.startsWith('Mac')) {
  find('address-key').textContent = '⌘ L';
}

window.browser.onState(render);
window.browser.onFocusAddress(focusAddress);
action('state').then(state => { if (state) render(state); });
