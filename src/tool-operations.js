const passwordGroups = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?'
};

function formatJson(text, indent = 2) {
  if (typeof text !== 'string' || text.length > 1_000_000) throw new Error('Use JSON up to 1,000,000 characters.');
  if (![0, 2, 4].includes(indent)) throw new Error('Choose 2 or 4 spaces, or minify.');
  try {
    JSON.parse(text);
  } catch {
    throw new Error(text.trim() ? 'The input is not valid JSON.' : 'Paste JSON to get started.');
  }

  // Preserve the original number and string tokens, including integers outside JS precision.
  const tokens = text.match(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g);
  if (indent === 0) return tokens.join('');

  let depth = 0;
  let size = 0;
  const output = tokens.map((token, index) => {
    const previous = tokens[index - 1];
    const next = tokens[index + 1];
    let part = token;
    if (token === '{' || token === '[') {
      depth++;
      if (depth > 128) throw new Error('Use Minify for JSON nested more than 128 levels.');
      if (next !== '}' && next !== ']') part += '\n' + ' '.repeat(depth * indent);
    } else if (token === '}' || token === ']') {
      depth--;
      if (previous !== '{' && previous !== '[') part = '\n' + ' '.repeat(depth * indent) + token;
    } else if (token === ',') {
      part += '\n' + ' '.repeat(depth * indent);
    } else if (token === ':') {
      part += ' ';
    }
    size += part.length;
    if (size > 8_000_000) throw new Error('Formatted output is too large. Use Minify or a smaller input.');
    return part;
  });
  return output.join('');
}

function generatePassword(length, selected) {
  if (!Number.isInteger(length) || length < 12 || length > 128) throw new Error('Choose a length from 12 to 128.');
  const groups = Object.entries(passwordGroups).filter(([name]) => selected.includes(name)).map(([, chars]) => chars);
  if (!groups.length) throw new Error('Choose at least one character set.');
  const alphabet = groups.join('');
  const cutoff = 256 - (256 % alphabet.length);
  const bytes = new Uint8Array(length * 2);
  let password;

  // Rejection sampling avoids modulo bias and guarantees each requested group is present.
  do {
    password = '';
    while (password.length < length) {
      crypto.getRandomValues(bytes);
      for (const byte of bytes) {
        if (byte < cutoff) password += alphabet[byte % alphabet.length];
        if (password.length === length) break;
      }
    }
  } while (!groups.every(chars => [...password].some(character => chars.includes(character))));
  return password;
}

function convertTimestamp(input, format) {
  const text = input.trim();
  let date;
  if (format === 'local') {
    const civil = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d{1,3}))?)?$/.exec(text);
    if (!civil) throw new Error('Enter a local date and time.');
    const [, year, month, day, hour, minute, second = '0', fraction = '0'] = civil;
    date = new Date(text);
    const parsed = [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(),
      date.getMinutes(), date.getSeconds(), date.getMilliseconds()];
    const expected = [year, month, day, hour, minute, second, fraction.padEnd(3, '0')].map(Number);
    if (parsed.some((value, index) => value !== expected[index])) {
      throw new Error('This date and time does not exist in your local timezone.');
    }
  } else if (format === 'iso') {
    const iso = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.exec(text);
    const calendar = iso && new Date(iso[1] + 'T00:00:00Z');
    if (!calendar || Number.isNaN(+calendar) || calendar.toISOString().slice(0, 10) !== iso[1]) {
      throw new Error('Enter a valid ISO date or timestamp with a timezone, e.g. 2026-12-03T09:00:00+07:00.');
    }
    date = new Date(text);
  } else {
    const numberPattern = format === 'seconds' ? /^[+-]?\d+(?:\.\d{1,3})?$/ : /^[+-]?\d+$/;
    if (!['seconds', 'milliseconds'].includes(format) || !numberPattern.test(text)) {
      throw new Error('Enter a Unix timestamp in the selected unit.');
    }
    date = new Date(format === 'seconds' ? Math.round(Number(text) * 1000) : Number(text));
  }
  if (Number.isNaN(+date)) throw new Error('The timestamp is outside the supported date range.');
  return {
    iso: date.toISOString(),
    utc: date.toUTCString(),
    local: new Intl.DateTimeFormat(undefined, {
      year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric',
      second: 'numeric', fractionalSecondDigits: 3, timeZoneName: 'short'
    }).format(date),
    seconds: String(+date / 1000),
    milliseconds: String(+date)
  };
}

class ExactJsonNumber {
  constructor(source) {
    const [mantissa, exponent = '0'] = source.toLowerCase().split('e');
    const [integer, fraction = ''] = mantissa.split('.');
    const negative = integer.startsWith('-');
    const digits = (integer.replace('-', '') + fraction).replace(/^0+/, '');
    const significant = digits.replace(/0+$/, '');
    const power = significant ? BigInt(exponent) - BigInt(fraction.length) +
      BigInt(digits.length - significant.length) : 0n;
    this.text = significant ? (negative ? '-' : '') + significant + (power ? 'e' + power : '') : '0';
  }
}

function canonicalJson(value) {
  if (value instanceof ExactJsonNumber) return value.text;
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function diffLines(before, after, mode = 'text') {
  if (before.length > 100_000 || after.length > 100_000) throw new Error('Use at most 100,000 characters per input.');
  if (mode === 'json') {
    const canonical = input => {
      // Reuse the formatter's syntax and nesting checks before comparing JSON values.
      const formatted = formatJson(input);
      const value = JSON.parse(formatted, (_key, item, context) =>
        typeof item === 'number' ? new ExactJsonNumber(context.source) : item);
      return formatJson(canonicalJson(value));
    };
    before = canonical(before);
    after = canonical(after);
  }
  const rows = text => text ? text.replace(/\r\n/g, '\n').split('\n') : [];
  const left = rows(before);
  const right = rows(after);
  if (left.length > 600 || right.length > 600) throw new Error('Use at most 600 lines per input after formatting.');
  if (left.length === right.length && left.every((line, i) => line === right[i])) return '';

  const lengths = Array.from({length: left.length + 1}, () => new Uint16Array(right.length + 1));
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      lengths[i][j] = left[i] === right[j] ? 1 + lengths[i + 1][j + 1] :
        Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }

  const output = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      output.push('  ' + left[i++]);
      j++;
    } else if (j >= right.length || (i < left.length && lengths[i + 1][j] >= lengths[i][j + 1])) {
      output.push('- ' + left[i++]);
    } else {
      output.push('+ ' + right[j++]);
    }
  }
  return output.join('\n');
}

function encodeBase64(text, urlSafe = false) {
  if (text.length > 100_000) throw new Error('Use at most 100,000 characters.');
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  const encoded = btoa(binary);
  return urlSafe ? encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : encoded;
}

function decodeBase64(text, urlSafe = false) {
  if (text.length > 500_000) throw new Error('Base64 input is too large.');
  const clean = text.replace(/[\t\n\r ]/g, '');
  const alphabet = urlSafe ? /^[A-Za-z0-9_-]*={0,2}$/ : /^[A-Za-z0-9+/]*={0,2}$/;
  if (!alphabet.test(clean) || (clean.includes('=') && clean.length % 4 !== 0)) {
    throw new Error('Invalid Base64 input for the selected alphabet.');
  }
  const normalized = clean.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  const padding = '='.repeat((4 - normalized.length % 4) % 4);
  let binary;
  try {
    binary = atob(normalized + padding);
    if (btoa(binary).replace(/=+$/, '') !== normalized) throw new Error();
  } catch {
    throw new Error('Invalid Base64 input.');
  }
  try {
    return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true})
      .decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
  } catch {
    throw new Error('Decoded data is not UTF-8 text.');
  }
}

function inspectJwt(text) {
  const token = text.trim();
  const segments = token.split('.');
  if (token.length > 100_000 || segments.length !== 3 ||
      !segments.every((part, index) => index === 2 ? /^[A-Za-z0-9_-]*$/.test(part) : /^[A-Za-z0-9_-]+$/.test(part))) {
    throw new Error('Enter a three-part JWT in compact form.');
  }

  const sections = segments.slice(0, 2).map(part => {
    try {
      const json = decodeBase64(part, true);
      const value = JSON.parse(json);
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
      return {formatted: formatJson(json), value};
    } catch {
      throw new Error('JWT header and payload must be Base64URL-encoded JSON objects.');
    }
  });
  const [header, payload] = sections;
  const times = ['iat', 'nbf', 'exp'].flatMap(key => {
    const seconds = payload.value[key];
    if (typeof seconds !== 'number') return [];
    const date = new Date(seconds * 1000);
    return [key + ': ' + (Number.isNaN(+date) ? 'out of range' : date.toISOString())];
  });
  return {header: header.formatted, payload: payload.formatted, times};
}

if (typeof module !== 'undefined') {
  module.exports = {formatJson, generatePassword, convertTimestamp, diffLines, encodeBase64, decodeBase64, inspectJwt};
}
