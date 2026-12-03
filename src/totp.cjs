const {createHmac} = require('node:crypto');

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const algorithms = new Map([['SHA1', 'sha1'], ['SHA256', 'sha256'], ['SHA512', 'sha512']]);

function decodeSecret(input) {
  if (typeof input !== 'string' || input.length > 256) throw new Error('Enter a Base32 setup key.');
  const key = input.replace(/\s/g, '').toUpperCase();
  const match = /^([A-Z2-7]+)(={0,6})$/.exec(key);
  if (!match) throw new Error('Enter a Base32 setup key.');
  const [, symbols, padding] = match;
  if (![0, 2, 4, 5, 7].includes(symbols.length % 8) || (padding && key.length % 8 !== 0)) {
    throw new Error('The setup key has an invalid Base32 length.');
  }
  const bytes = [];
  let bits = 0;
  let buffer = 0;
  for (const symbol of symbols) {
    buffer = (buffer << 5) | alphabet.indexOf(symbol);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push(buffer >> bits);
      buffer &= (1 << bits) - 1;
    }
  }
  if (buffer || bytes.length < 10) throw new Error('The setup key is incomplete or invalid.');
  return Buffer.from(bytes);
}

function parseAccount(value) {
  if (typeof value?.setup !== 'string' || value.setup.length > 4096) throw new Error('Enter a setup key or TOTP URL.');
  const setup = value.setup.trim();
  let label = typeof value.label === 'string' ? value.label.trim() : '';
  let secret = setup;
  let algorithm = 'SHA1';
  let digits = 6;
  let period = 30;

  if (/^otpauth:/i.test(setup)) {
    let uri;
    try {
      uri = new URL(setup);
      label ||= decodeURIComponent(uri.pathname.slice(1)).trim();
    } catch {
      throw new Error('The TOTP URL is invalid.');
    }
    if (uri.protocol !== 'otpauth:' || uri.host !== 'totp' || uri.username || uri.password || uri.hash) {
      throw new Error('Only time-based otpauth://totp URLs are supported.');
    }
    for (const field of ['secret', 'algorithm', 'digits', 'period']) {
      if (uri.searchParams.getAll(field).length > 1) throw new Error('The TOTP URL repeats a setting.');
    }
    secret = uri.searchParams.get('secret');
    algorithm = (uri.searchParams.get('algorithm') ?? algorithm).toUpperCase();
    digits = Number(uri.searchParams.get('digits') ?? digits);
    period = Number(uri.searchParams.get('period') ?? period);
  }

  if (!label || label.length > 80 || /[\u0000-\u001f\u007f]/.test(label)) {
    throw new Error('Enter an account name of up to 80 characters.');
  }
  if (!algorithms.has(algorithm) || ![6, 8].includes(digits) ||
      !Number.isInteger(period) || period < 1 || period > 300) {
    throw new Error('This account uses unsupported TOTP settings.');
  }
  return {label, secret: decodeSecret(secret).toString('hex'), algorithm, digits, period};
}

function currentCode(account, now = Date.now()) {
  const seconds = Math.floor(now / 1000);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(seconds / account.period)));
  const digest = createHmac(algorithms.get(account.algorithm), Buffer.from(account.secret, 'hex'))
    .update(counter).digest();
  const offset = digest.at(-1) & 15;
  const number = (digest.readUInt32BE(offset) & 0x7fffffff) % (10 ** account.digits);
  return {
    code: String(number).padStart(account.digits, '0'),
    secondsLeft: account.period - (seconds % account.period)
  };
}

module.exports = {parseAccount, currentCode};
