const find = id => document.getElementById(id);
const list = find('accounts');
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
  const label = document.createElement('strong');
  const code = document.createElement('span');
  const remaining = document.createElement('span');
  const controls = document.createElement('div');
  label.textContent = account.label;
  code.className = 'code';
  remaining.className = 'remaining';
  controls.className = 'controls';

  const copy = button('Copy', async () => {
    const result = await action('copy', account.id);
    find('message').textContent = result.ok ? 'Code copied.' : result.message;
  });
  const remove = button('Remove', () => {
    copy.hidden = remove.hidden = true;
    confirmRemove.hidden = cancel.hidden = false;
    cancel.focus();
  });
  const confirmRemove = button('Confirm removal', async () => {
    confirmRemove.disabled = true;
    const result = await action('remove', account.id);
    find('message').textContent = result.ok ? 'Account removed.' : result.message;
    if (result.ok) {
      await refresh();
      find('add-account').querySelector('summary').focus();
    } else {
      confirmRemove.disabled = false;
    }
  });
  const cancel = button('Cancel', () => {
    confirmRemove.hidden = cancel.hidden = true;
    copy.hidden = remove.hidden = false;
    remove.focus();
  });
  confirmRemove.hidden = cancel.hidden = true;
  controls.append(copy, remove, confirmRemove, cancel);
  row.append(label, document.createElement('br'), code, remaining, controls);
  list.append(row);
  return {row, code, remaining};
}

async function refresh() {
  const generation = ++refreshGeneration;
  const result = await action('list');
  if (generation !== refreshGeneration) return;
  find('availability').hidden = result.ok;
  find('availability').textContent = result.ok ? '' : result.message;
  find('add-account').hidden = !result.ok;
  const accounts = result.ok ? result.accounts : [];
  const active = new Set(accounts.map(account => account.id));
  for (const [id, item] of rows) {
    if (active.has(id)) continue;
    item.row.remove();
    rows.delete(id);
  }
  for (const account of accounts) {
    const item = rows.get(account.id) ?? createRow(account);
    rows.set(account.id, item);
    item.code.textContent = account.code;
    item.remaining.textContent = account.secondsLeft + ' s';
  }
}

find('setup').addEventListener('submit', async event => {
  event.preventDefault();
  const save = event.submitter;
  if (save?.disabled) return;
  if (save) save.disabled = true;
  const key = find('setup-key');
  const result = await action('add', {label: find('label').value, setup: key.value});
  key.value = '';
  find('message').textContent = result.ok ? 'Account added.' : result.message;
  if (result.ok) {
    event.target.reset();
    find('add-account').open = false;
    find('add-account').querySelector('summary').focus();
    await refresh();
  } else {
    key.focus();
  }
  if (save) save.disabled = false;
});

refresh();
setInterval(refresh, 1000);
