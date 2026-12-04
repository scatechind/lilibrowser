const {test} = require('node:test');
const assert = require('node:assert/strict');
const {canNavigate, resolveAddress} = require('../src/navigation.cjs');

test('addresses prefer HTTPS and preserve loopback ports', () => {
  assert.equal(resolveAddress('example.com:443/docs'), 'https://example.com:443/docs');
  assert.equal(resolveAddress('localhost:5173/app'), 'http://localhost:5173/app');
  assert.equal(resolveAddress('[::1]:3000'), 'http://[::1]:3000');
  assert.equal(resolveAddress('127.0.0.1:8080'), 'http://127.0.0.1:8080');
});

test('explicit HTTP accepts public hosts, LAN addresses, and dev hostnames', () => {
  for (const url of ['http://example.org', 'http://192.168.0.1:8080', 'http://app.test', 'http://devbox:3000']) {
    assert.equal(canNavigate(url), true, url);
    assert.equal(resolveAddress(url), url);
  }
  assert.equal(resolveAddress('192.168.0.1:8080'), 'https://192.168.0.1:8080');
});

test('search safely encodes query delimiters', () => {
  const result = new URL(resolveAddress('node streams & backpressure'));
  assert.equal(result.origin, 'https://www.google.com');
  assert.equal(result.pathname, '/search');
  assert.equal(result.searchParams.get('q'), 'node streams & backpressure');
});

test('rejects local files, non-web schemes, credentials, and malformed URLs', () => {
  for (const url of [
    'file:///etc/passwd', 'javascript:alert(1)', 'data:text/plain,local',
    'https://user:password@example.org', 'ftp://example.org',
    'http://localhost@evil.example', 'https://[invalid', 'https://example.org:99999'
  ]) {
    assert.equal(canNavigate(url), false, url);
    assert.equal(resolveAddress(url), null, url);
  }
  assert.equal(resolveAddress(''), null);
  assert.equal(resolveAddress('line\nbreak'), null);
});
