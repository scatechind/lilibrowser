const {test} = require('node:test');
const assert = require('node:assert/strict');
const {parseAccount, currentCode} = require('../src/totp.cjs');

const setup = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

test('generates RFC 6238 Appendix B vectors for all supported hash algorithms', () => {
  const samples = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1234567890, '89005924', '91819424', '93441116'],
    [20000000000, '65353130', '77737706', '47863826']
  ];
  const configurations = [['SHA1', 20], ['SHA256', 32], ['SHA512', 64]];
  for (const [seconds, ...codes] of samples) {
    for (const [index, [algorithm, length]] of configurations.entries()) {
      const secret = Buffer.from('1234567890'.repeat(7).slice(0, length)).toString('hex');
      assert.equal(currentCode({secret, algorithm, digits: 8, period: 30}, seconds * 1000).code, codes[index]);
    }
  }
});

test('manual Base32 setup and TOTP links produce rolling six-digit codes', () => {
  const manual = parseAccount({label: '  Example  ', setup: setup.toLowerCase()});
  const uri = parseAccount({setup: 'otpauth://totp/Example?secret=' + setup});
  assert.deepEqual(uri, manual);
  assert.deepEqual(currentCode(manual, 59000), {code: '287082', secondsLeft: 1});
  assert.equal(currentCode(manual, 60000).secondsLeft, 30);
});

test('rejects malformed keys, HOTP, duplicate parameters, and unsupported algorithms', () => {
  for (const value of [
    {label: 'Example', setup: 'SHORT'},
    {setup: 'otpauth://hotp/Example?secret=' + setup},
    {setup: 'otpauth://totp/Example?secret=' + setup + '&secret=' + setup},
    {setup: 'otpauth://totp/Example?secret=' + setup + '&algorithm=MD5'}
  ]) assert.throws(() => parseAccount(value));
});
