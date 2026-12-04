const get = id => document.getElementById(id);
const status = get('status');
const toolButtons = [...document.querySelectorAll('[data-tool]')];
const copyButtons = [...document.querySelectorAll('[data-copy]')];

function report(message, error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

function setOutput(id, value) {
  get(id).value = value;
  const copy = copyButtons.find(button => button.dataset.copy === id);
  copy.disabled = !value;
}

function run(id, transform) {
  try {
    setOutput(id, transform());
    report('');
  } catch (error) {
    setOutput(id, '');
    report(error.message, true);
  }
}

for (const button of toolButtons) {
  button.addEventListener('click', () => {
    for (const tool of toolButtons) {
      const selected = tool === button;
      tool.setAttribute('aria-pressed', String(selected));
      get(tool.dataset.tool).hidden = !selected;
    }
    report('');
    if (button.dataset.tool === 'timestamp') updateClock();
    if (button.dataset.tool === 'clock') updateLocalClock();
    if (button.dataset.tool === 'downloads') refreshDownloads();
  });
}

for (const button of copyButtons) {
  button.addEventListener('click', async () => {
    try {
      await window.toolsClipboard.copy(get(button.dataset.copy).value);
      report('Copied.');
    } catch {
      report('Could not copy to the clipboard.', true);
    }
  });
}

for (const tool of ['json', 'url', 'timestamp', 'jwt', 'base64']) {
  get(tool + '-input').addEventListener('input', () => {
    setOutput(tool + '-output', '');
    report('');
  });
}

get('format-json').addEventListener('click', () => run('json-output',
  () => formatJson(get('json-input').value, Number(get('json-indent').value))));
get('minify-json').addEventListener('click', () => run('json-output',
  () => formatJson(get('json-input').value, 0)));
get('password-form').addEventListener('submit', event => {
  event.preventDefault();
  run('password-output', () => generatePassword(get('password-length').valueAsNumber,
    new FormData(event.currentTarget).getAll('group')));
});

function convertUrl(transform, failure) {
  run('url-output', () => {
    try {
      return transform(get('url-input').value);
    } catch {
      throw new Error(failure);
    }
  });
}

get('encode-url').addEventListener('click', () => convertUrl(encodeURIComponent, 'The input contains invalid characters.'));
get('decode-url').addEventListener('click', () => convertUrl(decodeURIComponent, 'The input contains an invalid percent escape.'));

const clockFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric',
  second: 'numeric', timeZoneName: 'short'
});

function updateClock() {
  if (get('timestamp').hidden) return;
  const now = new Date();
  get('now-local').textContent = clockFormatter.format(now);
  const utc = get('now-utc');
  utc.dateTime = now.toISOString();
  utc.textContent = utc.dateTime;
  setOutput('now-seconds', String(Math.floor(now.getTime() / 1000)));
  setOutput('now-milliseconds', String(now.getTime()));
}

setInterval(updateClock, 1000);

get('timestamp-format').addEventListener('change', () => {
  const placeholders = {seconds: '1735689600', milliseconds: '1735689600000', iso: '2026-12-03T09:00:00+07:00'};
  const format = get('timestamp-format').value;
  const input = get('timestamp-input');
  input.type = format === 'local' ? 'datetime-local' : 'text';
  input.step = format === 'local' ? '0.001' : 'any';
  input.value = '';
  input.placeholder = placeholders[format] ?? '';
  setOutput('timestamp-output', '');
  report('');
});
get('timestamp-form').addEventListener('submit', event => {
  event.preventDefault();
  run('timestamp-output', () => {
    const result = convertTimestamp(get('timestamp-input').value, get('timestamp-format').value);
    return ['ISO 8601: ' + result.iso, 'UTC: ' + result.utc, 'Local: ' + result.local,
      'Unix seconds: ' + result.seconds, 'Unix milliseconds: ' + result.milliseconds].join('\n');
  });
});

for (const id of ['diff-before', 'diff-after', 'diff-mode']) {
  get(id).addEventListener('input', () => {
    setOutput('diff-output', '');
    report('');
  });
}
get('compare-diff').addEventListener('click', () => {
  run('diff-output', () => diffLines(get('diff-before').value, get('diff-after').value, get('diff-mode').value));
  if (!get('diff-output').value && !status.hasAttribute('data-error')) report('No differences.');
});

get('inspect-jwt').addEventListener('click', () => run('jwt-output', () => {
  const {header, payload, times} = inspectJwt(get('jwt-input').value);
  return ['Signature not verified.', 'Header\n' + header, 'Payload\n' + payload,
    ...(times.length ? ['Time claims (UTC)\n' + times.join('\n')] : [])].join('\n\n');
}));

get('base64-alphabet').addEventListener('change', () => {
  setOutput('base64-output', '');
  report('');
});
for (const [id, transform] of [['encode-base64', encodeBase64], ['decode-base64', decodeBase64]]) {
  get(id).addEventListener('click', () => run('base64-output', () =>
    transform(get('base64-input').value, get('base64-alphabet').value === 'url')));
}

window.toolsClipboard.onSelect(name => toolButtons.find(button => button.dataset.tool === name)?.click());

const localTime = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
const localDate = new Intl.DateTimeFormat(undefined, {dateStyle: 'full'});
const timezone = localTime.resolvedOptions().timeZone;
function updateLocalClock() {
  if (get('clock').hidden) return;
  const now = new Date();
  get('clock-time').dateTime = now.toISOString();
  get('clock-time').textContent = localTime.format(now);
  get('clock-date').textContent = localDate.format(now) + ' · ' + timezone;
}
setInterval(updateLocalClock, 1000);

const downloadRows = new Map();
let refreshingDownloads = false;
const bytesFormatter = new Intl.NumberFormat(undefined, {maximumFractionDigits: 1});
function formatBytes(value) {
  if (value < 1024) return value + ' B';
  if (value < 1024 * 1024) return bytesFormatter.format(value / 1024) + ' KiB';
  return bytesFormatter.format(value / (1024 * 1024)) + ' MiB';
}

function createDownloadRow(record) {
  const row = document.createElement('li');
  const name = document.createElement('strong');
  const meta = document.createElement('p');
  const progress = document.createElement('progress');
  const button = document.createElement('button');
  name.textContent = record.name;
  meta.className = 'download-meta';
  progress.className = 'download-progress';
  progress.setAttribute('aria-label', 'Download progress');
  button.type = 'button';
  button.className = 'download-action';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const result = await window.toolsClipboard.downloads(button.dataset.action, record.id);
      if (!result.ok) report(result.message, true);
      await refreshDownloads();
    } catch {
      report('The download action could not be completed.', true);
    } finally {
      button.disabled = false;
    }
  });
  row.append(name, meta, progress, button);
  get('download-list').prepend(row);
  const entry = {row, meta, progress, button};
  downloadRows.set(record.id, entry);
  return entry;
}

async function refreshDownloads() {
  if (get('downloads').hidden || refreshingDownloads) return;
  refreshingDownloads = true;
  try {
    const result = await window.toolsClipboard.downloads('list');
    if (!result.ok || get('downloads').hidden) return;
    const entries = result.items;
    const ids = new Set(entries.map(entry => entry.id));
    for (const [id, item] of downloadRows) {
      if (ids.has(id)) continue;
      item.row.remove();
      downloadRows.delete(id);
    }
    get('download-empty').hidden = entries.length > 0;
    for (const record of entries.slice().reverse()) {
      const row = downloadRows.get(record.id) ?? createDownloadRow(record);
      const state = {progressing: 'In progress', completed: 'Completed', interrupted: 'Interrupted', cancelled: 'Cancelled'};
      const statusText = state[record.status] ?? record.status;
      const size = record.received === null ? '' : ' · ' + formatBytes(record.received) +
        (record.total > 0 ? ' / ' + formatBytes(record.total) : '');
      row.meta.textContent = [record.origin, statusText + size].filter(Boolean).join(' · ');
      row.progress.hidden = !record.canCancel;
      if (record.total > 0) {
        row.progress.max = record.total;
        row.progress.value = record.received;
      } else {
        row.progress.removeAttribute('value');
      }
      row.button.hidden = !record.canCancel && !record.canReveal;
      row.button.dataset.action = record.canCancel ? 'cancel' : 'reveal';
      row.button.textContent = record.canCancel ? 'Cancel' : 'Show in folder';
    }
  } catch {
    if (!get('downloads').hidden) report('Could not load downloads.', true);
  } finally {
    refreshingDownloads = false;
  }
}
setInterval(refreshDownloads, 500);
