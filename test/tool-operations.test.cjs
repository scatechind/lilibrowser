const {test} = require('node:test');
const assert = require('node:assert/strict');
const {formatJson, generatePassword, convertTimestamp, diffLines, encodeBase64, decodeBase64, inspectJwt} = require('../src/tool-operations.js');

test('JSON formatting and minifying preserve large numbers, duplicate keys, and strings', () => {
  const json = '{"n":9007199254740993123,"n":[1e+99,"a, b"],"empty":{}}';
  assert.equal(formatJson(json), '{\n  "n": 9007199254740993123,\n  "n": [\n    1e+99,\n    "a, b"\n  ],\n  "empty": {}\n}');
  assert.equal(formatJson(formatJson(json, 4), 0), json);
  assert.equal(formatJson('  " a b "  ', 0), '" a b "');
  assert.throws(() => formatJson('{"broken":}'), /not valid JSON/);
});

test('password generator honors length and selected character classes', () => {
  const password = generatePassword(24, ['lowercase', 'uppercase', 'numbers', 'symbols']);
  assert.equal(password.length, 24);
  assert.match(password, /[a-z]/);
  assert.match(password, /[A-Z]/);
  assert.match(password, /[0-9]/);
  assert.match(password, /[^a-zA-Z0-9]/);
  assert.match(generatePassword(128, ['numbers']), /^[0-9]{128}$/);
  assert.throws(() => generatePassword(8, ['numbers']), /length/);
  assert.throws(() => generatePassword(24, []), /character set/);
});

test('timestamp conversion handles units, timezone offsets, and invalid dates', () => {
  const fromIso = convertTimestamp('2026-12-03T09:00:00+07:00', 'iso');
  assert.equal(fromIso.iso, '2026-12-03T02:00:00.000Z');
  assert.equal(convertTimestamp(fromIso.seconds, 'seconds').iso, fromIso.iso);
  assert.equal(convertTimestamp(fromIso.milliseconds, 'milliseconds').iso, fromIso.iso);
  assert.equal(convertTimestamp('-0.001', 'seconds').iso, '1969-12-31T23:59:59.999Z');
  assert.throws(() => convertTimestamp('2026-02-30T00:00:00Z', 'iso'), /valid ISO/);
  assert.throws(() => convertTimestamp('2026-12-03T09:00:00', 'iso'), /timezone/);
});

test('local date and time convert back to Unix using the system timezone', () => {
  const expected = new Date(2026, 11, 3, 9, 15, 20, 125);
  const fromLocal = convertTimestamp('2026-12-03T09:15:20.125', 'local');
  assert.equal(fromLocal.milliseconds, String(+expected));
  assert.equal(fromLocal.iso, expected.toISOString());
  assert.throws(() => convertTimestamp('2026-02-30T09:00', 'local'), /does not exist/);
});

test('diff compares text and JSON values without losing integer precision', () => {
  assert.equal(diffLines('same\r\nold', 'same\nnew'), '  same\n- old\n+ new');
  assert.equal(diffLines('{"b":[1,2],"a":{"v":1.00}}', '{ "a":{"v":1e0},"b":[1,2] }', 'json'), '');
  assert.notEqual(diffLines('{"id":9007199254740993}', '{"id":9007199254740992}', 'json'), '');
  assert.notEqual(diffLines('[1,2]', '[2,1]', 'json'), '');
  assert.throws(() => diffLines('x\n'.repeat(600), 'x', 'text'), /600 lines/);
});

test('Base64 and Base64URL round-trip UTF-8 and reject invalid data', () => {
  const text = '\uFEFFHalo 🌏';
  assert.equal(decodeBase64(encodeBase64(text)), text);
  const encoded = encodeBase64(text, true);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  assert.equal(decodeBase64(encoded, true), text);
  assert.throws(() => decodeBase64('YR=='), /Invalid Base64/);
  assert.throws(() => decodeBase64('/w=='), /UTF-8/);
});

test('JWT inspector shows decoded claims and UTC timestamps', () => {
  const token = [encodeBase64('{"alg":"HS256"}', true), encodeBase64('{"exp":1735689600,"iss":"fixture"}', true), 'YWJj'].join('.');
  const result = inspectJwt(token);
  assert.equal(JSON.parse(result.header).alg, 'HS256');
  assert.equal(JSON.parse(result.payload).iss, 'fixture');
  assert.deepEqual(result.times, ['exp: 2025-01-01T00:00:00.000Z']);
  assert.throws(() => inspectJwt('a.b.c.d.e'), /three-part/);
  assert.throws(() => inspectJwt(encodeBase64('[]', true) + '.' + encodeBase64('{}', true) + '.'), /JSON objects/);
});
