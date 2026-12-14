import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGithubDesktopLinks,
  isElectronDesktopApp,
  normalizeCloudApiUrl,
} from './desktopBridge';

test('isElectronDesktopApp returns false in non-Electron Node/browser context', () => {
  assert.equal(isElectronDesktopApp(), false);
});

test('normalizeCloudApiUrl validates http/https URLs and strips trailing slashes', () => {
  assert.equal(normalizeCloudApiUrl(''), '');
  assert.equal(normalizeCloudApiUrl('javascript:alert(1)'), '');
  assert.equal(normalizeCloudApiUrl('ftp://example.com'), '');
  assert.equal(
    normalizeCloudApiUrl('https://example.run.app///'),
    'https://example.run.app'
  );
  assert.equal(
    normalizeCloudApiUrl('  http://localhost:3000/sub/ '),
    'http://localhost:3000/sub'
  );
});

test('buildGithubDesktopLinks parses owner/repo and full GitHub URLs safely', () => {
  assert.deepEqual(buildGithubDesktopLinks(''), {
    valid: false,
    releasesUrl: '',
    actionsUrl: '',
  });
  assert.deepEqual(buildGithubDesktopLinks('https://evil.com/user/repo'), {
    valid: false,
    releasesUrl: '',
    actionsUrl: '',
  });
  assert.deepEqual(buildGithubDesktopLinks('tranthienloc/luminanote'), {
    valid: true,
    releasesUrl: 'https://github.com/tranthienloc/luminanote/releases',
    actionsUrl: 'https://github.com/tranthienloc/luminanote/actions',
  });
  assert.deepEqual(buildGithubDesktopLinks('https://github.com/tranthienloc/luminanote.git/'), {
    valid: true,
    releasesUrl: 'https://github.com/tranthienloc/luminanote/releases',
    actionsUrl: 'https://github.com/tranthienloc/luminanote/actions',
  });
});
