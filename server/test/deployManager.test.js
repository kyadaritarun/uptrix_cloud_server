import test from 'node:test';
import assert from 'node:assert/strict';
import { deployManager } from '../src/deployManager.js';
import { db } from '../src/db.js';

test('getDeployments preserves in-memory deployments instead of overwriting from stale DB', async () => {
  const originalDeployments = [...deployManager.deployments];
  const origIsConfigured = db.isConfigured;
  const origGetAll = db.getAllDeployments;

  try {
    const newerApp = {
      id: 'dep-test-new',
      name: 'test-new-app',
      status: 'healthy',
      port: 3999,
      lastDeployed: '2026-12-03T07:00:00.000Z',
      logs: []
    };

    deployManager.deployments = [newerApp];
    db.isConfigured = () => true;
    db.getAllDeployments = async () => [
      {
        id: 'dep-old-only',
        name: 'old-app',
        status: 'healthy',
        port: 3001,
        lastDeployed: '2026-12-01T00:00:00.000Z',
        logs: []
      }
    ];

    const list = await deployManager.getDeployments();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'dep-test-new');
  } finally {
    deployManager.deployments = originalDeployments;
    db.isConfigured = origIsConfigured;
    db.getAllDeployments = origGetAll;
  }
});

test('getDeployments hydrates from DB when in-memory list is empty and not deploying', async () => {
  const originalDeployments = [...deployManager.deployments];
  const origIsConfigured = db.isConfigured;
  const origGetAll = db.getAllDeployments;

  try {
    deployManager.deployments = [];
    db.isConfigured = () => true;
    db.getAllDeployments = async () => [
      {
        id: 'dep-from-db',
        name: 'db-app',
        status: 'healthy',
        port: 3002,
        lastDeployed: '2026-12-03T06:00:00.000Z',
        logs: []
      }
    ];

    const list = await deployManager.getDeployments();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'dep-from-db');
  } finally {
    deployManager.deployments = originalDeployments;
    db.isConfigured = origIsConfigured;
    db.getAllDeployments = origGetAll;
  }
});

test('_mergeByNewer keeps the newer deployment by lastDeployed and sorts newest first', () => {
  const merged = deployManager._mergeByNewer(
    [
      { id: 'dep-1', name: 'app-a', lastDeployed: '2026-12-01T10:00:00.000Z' },
      { id: 'dep-2', name: 'app-b', lastDeployed: '2026-12-02T10:00:00.000Z' }
    ],
    [
      { id: 'dep-1-new', name: 'app-a', lastDeployed: '2026-12-03T10:00:00.000Z' }
    ]
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'dep-1-new');
  assert.equal(merged[1].id, 'dep-2');
});
