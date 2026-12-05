// Every function the browser calls refuses users whose email isn't
// verified (the callable() wrapper in index.js), before doing anything.
const {describe, test, beforeEach} = require('node:test');
const assert = require('node:assert/strict');
const {
  functions,
  db,
  clearFirestore,
  callAs,
  callAsUnverified,
  hasError,
} = require('./helpers.js');

const CALLABLES = [
  'createUserProfile',
  'searchMedia',
  'addMediaEntry',
  'sendFriendRequest',
  'respondToFriendRequest',
  'removeFriend',
];

describe('email verification', () => {
  beforeEach(clearFirestore);

  for (const name of CALLABLES) {
    test(`${name} refuses an unverified email`, async () => {
      await assert.rejects(
        callAsUnverified(functions[name], 'alice', {}),
        hasError('permission-denied', 'email-not-verified'),
      );
    });
  }

  test('an unverified user gets no profile or username', async () => {
    const data = {username: 'kevin_q', avatarId: 'avatar1'};
    await assert.rejects(
      callAsUnverified(functions.createUserProfile, 'alice', data),
      hasError('permission-denied', 'email-not-verified'),
    );
    assert.equal((await db.doc('users/alice').get()).exists, false);
    assert.equal((await db.doc('usernames/kevin_q').get()).exists, false);
  });

  test('a verified user gets their profile', async () => {
    const data = {username: 'kevin_q', avatarId: 'avatar1'};
    await callAs(functions.createUserProfile, 'alice', data);
    assert.equal((await db.doc('users/alice').get()).exists, true);
  });
});
