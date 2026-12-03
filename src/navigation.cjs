const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const SEARCH = 'https://duckduckgo.com/';

function canNavigate(value) {
  try {
    const url = new URL(value);
    return !url.username && !url.password &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && LOOPBACK.has(url.hostname)));
  } catch {
    return false;
  }
}

function resolveAddress(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  if (!input || input.length > 8192 || /[\u0000-\u001f\u007f]/.test(input)) return null;

  if (/^(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/?#]|$)/i.test(input)) {
    const url = 'http://' + input;
    return canNavigate(url) ? url : null;
  }

  if (/^[^\s:/]+\.[^\s:/]+(?::\d+)?(?:[/?#].*)?$/.test(input)) {
    const url = 'https://' + input;
    return canNavigate(url) ? url : null;
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(input) || /^[/\\]/.test(input)) {
    return canNavigate(input) ? input : null;
  }

  return SEARCH + '?' + new URLSearchParams({q: input});
}

module.exports = { canNavigate, resolveAddress };
