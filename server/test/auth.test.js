import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = 'x'.repeat(48);
process.env.ADMIN_USERNAME = 'admin';
const { hashPassword, verifyPassword, signToken, verifyToken, checkCredentials, loginBlocked, recordLoginFailure } =
  await import('../src/auth.js');

test('password hash round-trips and rejects wrong password', () => {
  const h = hashPassword('correct horse battery');
  assert.ok(verifyPassword('correct horse battery', h));
  assert.ok(!verifyPassword('wrong', h));
  assert.ok(!verifyPassword('x', 'not-a-hash'));
});

test('token validates, and rejects tampering / expiry / alg=none', () => {
  const t = signToken({ sub: 'admin' }, 60);
  assert.equal(verifyToken(t).sub, 'admin');
  const [h, b, s] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'root', exp: 9999999999 })).toString('base64url');
  assert.equal(verifyToken(`${h}.${forged}.${s}`), null);
  assert.equal(verifyToken(signToken({ sub: 'admin' }, -10)), null);
  const none = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
  assert.equal(verifyToken(`${none}.${b}.`), null);
  assert.equal(verifyToken(''), null);
});

test('login is blocked after repeated failures', () => {
  for (let i = 0; i < 8; i++) recordLoginFailure('1.2.3.4');
  assert.ok(loginBlocked('1.2.3.4') > 0);
  assert.equal(loginBlocked('5.6.7.8'), 0);
});

test('checkCredentials fails closed when nothing is configured', () => {
  assert.equal(checkCredentials('admin', 'anything'), false);
});
