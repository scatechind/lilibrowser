const find = id => document.getElementById(id);
const list = find('accounts');
const addAccount = find('add-account');
const dialog = find('setup-dialog');
const setupMessage = find('setup-message');
const saveAccount = find('save-account');
const cancelSetup = find('cancel-setup');
const rows = new Map();
let refreshGeneration = 0;

async function action(name, value) {
  try {
    return await window.authenticator.action(name, value);
  } catch {
    return {ok: false, message: 'The authenticator could not complete that action.'};
  }
}

function button(label, handler) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.addEventListener('click', handler);
  return element;
}

function createRow(account) {
  const row = document.createElement('li');
  row.className = 'account';
  const heading = document.createElement('div');
  heading.className = 'account-heading';
  const identity = document.createElement('div');
  identity.className = 'identity';
  const name = document.createElement('h2');
  name.className = 'account-name';
  const separator = account.label.indexOf(':');
  const detailText = separator > 0 ? account.label.slice(separator + 1).trim() : '';
  name.textContent = detailText ? account.label.slice(0, separator).trim() : account.label;
  identity.append(name);
  if (detailText) {
    const detail = document.createElement('span');
    detail.className = 'account-detail';
    detail.textContent = detailText;
    identity.append(detail);
  }

  const options = document.createElement('details');
  options.className = 'account-options';
  options.name = 'account-options';
  const summary = document.createElement('summary');
  summary.textContent = '⋯';
  summary.setAttribute('aria-label', 'Options for ' + account.label);
  const menu = document.createElement('div');
  menu.className = 'option-menu';

  const remove = button('Remove account', () => {
    remove.hidden = true;
    confirmRemove.hidden = cancel.hidden = false;
    cancel.focus();
  });
  const confirmRemove = button('Confirm removal', async () => {
    confirmRemove.disabled = cancel.disabled = true;
    const result = await action('remove', account.id);
    find('message').textContent = result.ok ? 'Account removed.' : result.message;
    if (result.ok) {
      await refresh();
      addAccount.focus();
    } else {
      confirmRemove.disabled = cancel.disabled = false;
    }
  });
  const cancel = button('Cancel', () => {
    options.open = false;
    summary.focus();
  });
  confirmRemove.hidden = cancel.hidden = true;
  options.addEventListener('toggle', () => {
    if (options.open) return;
    remove.hidden = false;
    confirmRemove.hidden = cancel.hidden = true;
  });
  menu.append(remove, confirmRemove, cancel);
  options.append(summary, menu);
  heading.append(identity, options);

  const codeRow = document.createElement('div');
  codeRow.className = 'code-row';
  const code = document.createElement('span');
  code.className = 'code';
  let copyFeedback;
  const copy = button('Copy', async () => {
    const result = await action('copy', account.id);
    find('message').textContent = result.ok ? 'Code copied.' : result.message;
    clearTimeout(copyFeedback);
    copy.textContent = result.ok ? 'Copied' : 'Copy';
    if (result.ok) copyFeedback = setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
  });
  copy.className = 'copy';
  copy.setAttribute('aria-label', 'Copy code for ' + account.label);
  codeRow.append(code, copy);

  const timeRow = document.createElement('div');
  timeRow.className = 'time-row';
  const progress = document.createElement('progress');
  progress.max = account.period;
  progress.setAttribute('aria-hidden', 'true');
  const remaining = document.createElement('span');
  remaining.className = 'remaining';
  timeRow.append(progress, remaining);
  row.append(heading, codeRow, timeRow);
  list.append(row);
  return {row, code, progress, remaining};
}

async function refresh() {
  const generation = ++refreshGeneration;
  const result = await action('list');
  if (generation !== refreshGeneration) return;
  find('availability').hidden = result.ok;
  find('availability').textContent = result.ok ? '' : result.message;
  addAccount.hidden = !result.ok;
  const accounts = result.ok ? result.accounts : [];
  find('empty').hidden = !result.ok || accounts.length > 0;
  const active = new Set(accounts.map(account => account.id));
  for (const [id, item] of rows) {
    if (active.has(id)) continue;
    item.row.remove();
    rows.delete(id);
  }
  for (const account of accounts) {
    const item = rows.get(account.id) ?? createRow(account);
    rows.set(account.id, item);
    const half = account.code.length / 2;
    const code = account.code.slice(0, half) + ' ' + account.code.slice(half);
    if (item.code.textContent !== code) item.code.textContent = code;
    item.progress.value = account.secondsLeft;
    item.remaining.textContent = account.secondsLeft + 's';
  }
}

addAccount.addEventListener('click', () => dialog.showModal());
cancelSetup.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', event => {
  if (saveAccount.disabled) event.preventDefault();
});
dialog.addEventListener('close', () => {
  find('setup').reset();
  setupMessage.textContent = '';
});

find('setup').addEventListener('submit', async event => {
  event.preventDefault();
  if (saveAccount.disabled) return;
  saveAccount.disabled = cancelSetup.disabled = true;
  try {
    const key = find('setup-key');
    const result = await action('add', {label: find('label').value, setup: key.value});
    key.value = '';
    if (result.ok) {
      dialog.close();
      find('message').textContent = 'Account added.';
      await refresh();
    } else {
      setupMessage.textContent = result.message;
      key.focus();
    }
  } finally {
    saveAccount.disabled = cancelSetup.disabled = false;
  }
});

refresh();
setInterval(refresh, 1000);
