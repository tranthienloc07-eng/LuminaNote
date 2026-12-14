import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFirebaseAuthorizedDomainsUrl,
  buildGithubDesktopLinks,
  formatFirebaseAuthErrorMessage,
  isElectronDesktopApp,
  isUnauthorizedDomainError,
  normalizeCloudApiUrl,
  parseDesktopAuthQuery,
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

test('parseDesktopAuthQuery validates desktopAuth flag and nonce format', () => {
  assert.deepEqual(parseDesktopAuthQuery(''), { isDesktopAuthBridge: false, nonce: '' });
  assert.deepEqual(parseDesktopAuthQuery('?desktopAuth=1&nonce=bad'), {
    isDesktopAuthBridge: false,
    nonce: '',
  });
  assert.deepEqual(parseDesktopAuthQuery('?desktopAuth=1&nonce=abc123456789xyz'), {
    isDesktopAuthBridge: true,
    nonce: 'abc123456789xyz',
  });
});

test('buildFirebaseAuthorizedDomainsUrl validates projectId and builds settings URL', () => {
  assert.equal(buildFirebaseAuthorizedDomainsUrl(''), '');
  assert.equal(buildFirebaseAuthorizedDomainsUrl('invalid/id'), '');
  assert.equal(
    buildFirebaseAuthorizedDomainsUrl('seismic-air-c5gvv'),
    'https://console.firebase.google.com/project/seismic-air-c5gvv/authentication/settings'
  );
});

test('isUnauthorizedDomainError and formatFirebaseAuthErrorMessage map auth errors cleanly', () => {
  const err = new Error('Firebase: Error (auth/unauthorized-domain).');
  assert.equal(isUnauthorizedDomainError(err), true);
  assert.match(formatFirebaseAuthErrorMessage(err), /localhost/);
  assert.equal(isUnauthorizedDomainError(new Error('auth/popup-closed-by-user')), false);
});
