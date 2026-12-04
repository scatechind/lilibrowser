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
