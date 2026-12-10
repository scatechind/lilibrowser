const element = id => document.getElementById(id);
const input = element('command-search');
const results = element('command-results');
const projectForm = element('project-form');
const status = element('palette-status');
const tools = [
  ['json', 'JSON Formatter'], ['password', 'Password Generator'], ['url', 'URL Encoder / Decoder'],
  ['timestamp', 'Timestamp Converter'], ['diff', 'Text & JSON Diff'], ['jwt', 'JWT Inspector'],
  ['base64', 'Base64 / Base64URL'], ['clock', 'Local Clock'], ['downloads', 'Downloads']
];
let data = {presets: [], workspaces: [], features: {}};
let matches = [];
let selected = 0;
let editing;
let busy = false;

async function invoke(name, value) {
  try {
    const response = await window.palette.action(name, value);
    if (!response.ok) status.textContent = response.message;
    return response;
  } catch {
    status.textContent = 'The command could not be completed.';
    return {ok: false};
  }
}

const quickActions = ['tools', 'devtools', 'split', 'responsive', 'find', 'private'];

function renderCommands() {
  const commands = [
    ...data.presets.map(item => ({title: item.name, kind: 'Open project', action: 'open-project', value: item.id})),
    ...tools.map(([value, title]) => ({title, kind: 'Tool', action: 'tool', value})),
    {title: data.features.tools ? 'Close Tools' : 'Open Tools', kind: 'Browser', action: 'tools'},
    {title: data.features.devtools ? 'Close DevTools' : 'Open DevTools', kind: 'Browser', action: 'devtools'},
    {title: data.features.split ? 'Exit Split View' : 'Open Split View', kind: 'Browser', action: 'split'},
    {title: data.features.responsive ? 'Exit Responsive Mode' : 'Responsive Mode', kind: 'Browser', action: 'responsive'},
    {title: 'Find in Page', kind: 'Browser', action: 'find'},
    {title: 'Reset Camera & Microphone Permissions', kind: 'Browser', action: 'reset-media'},
    {title: 'Workspace Settings', kind: 'Workspace', action: 'private',
      keywords: 'private workspace new workspace rename workspace end workspace clear site data background color'},
    {title: 'Authenticator (2FA)', kind: 'Browser', action: 'authenticator'},
    ...data.workspaces.map(item => ({title: item.name, kind: 'Switch workspace', action: 'switch-workspace', value: item.id})),
    {title: 'New project preset', kind: 'Project', edit: true},
    ...data.presets.map(item => ({title: 'Edit ' + item.name, kind: 'Project', edit: true, value: item}))
  ];
  const query = input.value.trim().toLowerCase();
  const groups = query ? [
    ['Browser', commands.filter(item => item.kind === 'Browser')],
    ['Tools', commands.filter(item => item.kind === 'Tool')],
    ['Projects', commands.filter(item => ['Open project', 'Project'].includes(item.kind))],
    ['Workspaces', commands.filter(item => ['Workspace', 'Switch workspace'].includes(item.kind))]
  ] : [['', commands.filter(item => quickActions.includes(item.action))]];
  matches = [];
  selected = 0;
  results.replaceChildren();
  input.removeAttribute('aria-activedescendant');
  for (const [label, items] of groups) {
    const visible = items.filter(item => [item.title, label, item.kind, item.keywords].join(' ').toLowerCase().includes(query));
    if (!visible.length) continue;
    let list = results;
    if (label) {
      const group = document.createElement('li');
      const heading = document.createElement('div');
      list = document.createElement('ul');
      group.setAttribute('role', 'presentation');
      heading.className = 'command-group-label';
      heading.textContent = label;
      heading.setAttribute('aria-hidden', 'true');
      list.setAttribute('role', 'group');
      list.setAttribute('aria-label', label);
      group.append(heading, list);
      results.append(group);
    }
    for (const command of visible) {
      const index = matches.push(command) - 1;
      const row = document.createElement('li');
      const button = document.createElement('button');
      row.setAttribute('role', 'presentation');
      button.type = 'button';
      button.id = 'command-' + index;
      if (command.action) button.dataset.action = command.action;
      if (typeof command.value === 'string') button.dataset.value = command.value;
      button.setAttribute('role', 'option');
      button.tabIndex = -1;
      button.setAttribute('aria-selected', String(index === selected));
      if (index === selected) input.setAttribute('aria-activedescendant', button.id);
      button.textContent = command.title;
      button.addEventListener('click', () => runCommand(command));
      row.append(button);
      list.append(row);
    }
  }
  results.scrollTop = 0;
  element('no-commands').hidden = matches.length > 0;
}

async function refresh() {
  const state = await invoke('state');
  if (!state.ok) return;
  data = state;
  renderCommands();
  status.textContent = state.storageError ?? '';
}

function showEditor(preset) {
  editing = preset?.id;
  element('commands').hidden = true;
  projectForm.hidden = false;
  element('project-title').textContent = editing ? 'Edit project preset' : 'New project preset';
  element('project-name').value = preset?.name ?? '';
  element('project-urls').value = preset?.urls.join('\n') ?? '';
  element('project-split').checked = Boolean(preset?.split);
  element('project-delete').hidden = !editing;
  element('project-confirm-delete').hidden = true;
  element('project-name').focus();
  status.textContent = '';
}

function showCommands() {
  element('commands').hidden = false;
  projectForm.hidden = true;
  input.value = '';
  input.focus();
}

async function runCommand(command) {
  if (busy || !command) return;
  if (command.edit) {
    showEditor(command.value);
    return;
  }
  busy = true;
  await invoke(command.action, command.value);
  busy = false;
}

input.addEventListener('input', renderCommands);
input.addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    runCommand(matches[selected]);
  } else if (matches.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault();
    const buttons = results.querySelectorAll('button');
    buttons[selected].setAttribute('aria-selected', 'false');
    selected = (selected + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
    buttons[selected].setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', buttons[selected].id);
    buttons[selected].scrollIntoView({block: 'nearest'});
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || busy) return;
  event.preventDefault();
  if (projectForm.hidden) invoke('close');
  else {
    showCommands();
    renderCommands();
    status.textContent = '';
  }
});

element('project-back').addEventListener('click', () => {
  if (busy) return;
  showCommands();
  renderCommands();
  status.textContent = '';
});
element('project-delete').addEventListener('click', () => {
  element('project-delete').hidden = true;
  element('project-confirm-delete').hidden = false;
  element('project-back').focus();
});
element('project-confirm-delete').addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  if ((await invoke('delete-preset', editing)).ok) {
    showCommands();
    await refresh();
  }
  busy = false;
});
projectForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  const response = await invoke('save-preset', {
    id: editing, name: element('project-name').value,
    urls: element('project-urls').value.split(/\r?\n/).map(url => url.trim()).filter(Boolean),
    split: element('project-split').checked
  });
  if (response.ok) {
    showCommands();
    await refresh();
  }
  busy = false;
});

refresh();
