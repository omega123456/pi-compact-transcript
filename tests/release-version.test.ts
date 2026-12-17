import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatVersion,
  readPackageVersion,
  releaseNotes,
  replacePackageVersion,
  resolveNextVersion,
} from '../scripts/release-version.ts';

const current = { major: 1, minor: 4, patch: 2 };

test('release bumps reset lower parts and allow higher exact versions', () => {
  assert.equal(formatVersion(resolveNextVersion(current, 'major')!), '2.0.0');
  assert.equal(formatVersion(resolveNextVersion(current, ' minor ')!), '1.5.0');
  assert.equal(formatVersion(resolveNextVersion(current, 'patch')!), '1.4.3');
  assert.equal(formatVersion(resolveNextVersion(current, '2.0.1')!), '2.0.1');
});

test('release rejects stale versions and invalid tag names', () => {
  for (const choice of ['1.4.2', '0.9.9', '1.3.9', '1.4.1', 'v2.0.0', '2.01.0', '2.0', 'toString']) {
    assert.equal(resolveNextVersion(current, choice), null, choice);
  }
});

test('only the top-level version changes', () => {
  const manifest = JSON.stringify({ version: '1.4.2', nested: { version: '9.0.0' } }, null, 2);
  assert.equal(readPackageVersion(manifest), '1.4.2');
  assert.equal(replacePackageVersion(manifest, '1.5.0'), manifest.replace('1.4.2', '1.5.0'));
  assert.throws(() => replacePackageVersion('{}', '1.5.0'));
});

test('release notes always include the scoped, versioned Pi install command', () => {
  const install = 'Install with `pi install npm:@omega123/pi-compact-transcript@1.5.0`.\n';
  assert.equal(releaseNotes('', '1.5.0'), install);
  assert.equal(releaseNotes('Fix grouping.\n', '1.5.0'), `Fix grouping.\n\n${install}`);
});
