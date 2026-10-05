import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDeployConfig, maskSecrets, stripUrlCredentials, ValidationError } from '../src/validate.js';

const base = { name: 'My App!', port: 3000, sourceType: 'git', repoUrl: 'https://github.com/a/b.git', branch: 'main', type: 'Node.js' };

test('accepts a normal config and normalises the name', () => {
  const c = validateDeployConfig(base);
  assert.equal(c.name, 'myapp');
  assert.equal(c.port, 3000);
});

test('rejects shell metacharacters in repo, branch, domain, paths', () => {
  for (const bad of [
    { repoUrl: 'https://github.com/a/b.git; rm -rf /' },
    { repoUrl: 'https://github.com/a/b.git$(id)' },
    { branch: 'main;reboot' },
    { branch: '../x' },
    { domain: 'a.com; rm -rf /' },
    { deployPath: '/opt/x/../../etc' },
    { deployPath: '/etc' },
    { subDir: '../../etc' },
    { subDir: 'a b' }
  ]) assert.throws(() => validateDeployConfig({ ...base, ...bad }), ValidationError, JSON.stringify(bad));
});

test('privileged ports need root', () => {
  assert.throws(() => validateDeployConfig({ ...base, port: 80 }, { sshUser: 'ubuntu' }), /needs root/);
  assert.doesNotThrow(() => validateDeployConfig({ ...base, port: 80 }, { sshUser: 'root' }));
});

test('zip source requires an archive and respects the size limit', () => {
  assert.throws(() => validateDeployConfig({ ...base, sourceType: 'zip' }), /No archive/);
  const big = 'A'.repeat(2 * 1024 * 1024);
  assert.throws(() => validateDeployConfig({ ...base, sourceType: 'zip', zipBase64: big }, { uploadLimitMb: 1 }), /larger than/);
});

test('tokens never survive in URLs or logs', () => {
  assert.equal(stripUrlCredentials('https://ghp_abcdefghij1234@github.com/a/b.git'), 'https://github.com/a/b.git');
  assert.ok(!maskSecrets('clone https://ghp_abcdefghij1234567890@github.com/a/b failed').includes('ghp_'));
});

test('port must be a plain number', () => {
  assert.throws(() => validateDeployConfig({ ...base, port: '3000;id' }), ValidationError);
  assert.throws(() => validateDeployConfig({ ...base, port: '3000abc' }), ValidationError);
  assert.equal(validateDeployConfig({ ...base, port: '3000' }).port, 3000);
});
