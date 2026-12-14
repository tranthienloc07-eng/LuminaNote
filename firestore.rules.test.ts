import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync('firestore.rules', 'utf8');

test('Dirty Dozen security invariants are structurally enforced in rules', () => {
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /isValidId\(noteId\)/);
  assert.match(rulesContent, /isValidId\(eventId\)/);
  assert.match(rulesContent, /resource\.data\.ownerId == request\.auth\.uid/);
  assert.match(rulesContent, /request\.resource\.data\.ownerId == resource\.data\.ownerId/);
  assert.match(rulesContent, /request\.resource\.data\.createdAt == resource\.data\.createdAt/);
  assert.match(rulesContent, /request\.resource\.data\.createdAt == request\.time/);
  assert.match(rulesContent, /request\.resource\.data\.updatedAt == request\.time/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly/);
  assert.match(rulesContent, /allow list: if false;/);
});
