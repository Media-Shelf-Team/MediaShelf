// Tests for sendFriendRequest, respondToFriendRequest, removeFriend and the
// friend cleanup in onUserDeleted.
const {describe, test, beforeEach} = require('node:test');
const assert = require('node:assert/strict');
const {
  functions,
  db,
  clearFirestore,
  callAs,
  callSignedOut,
  hasError,
} = require('./helpers.js');

/**
 * Signs a user up the way the app does, so they have a profile and a
 * username.
 * @param {string} uid The user's ID, also used as their username.
 * @return {Promise<void>}
 */
async function signUp(uid) {
  await callAs(functions.createUserProfile, uid, {
    username: uid,
    avatarId: 'avatar1',
  });
}

/**
 * True if the document exists.
 * @param {string} path The document's path.
 * @return {Promise<boolean>}
 */
async function exists(path) {
  return (await db.doc(path).get()).exists;
}

/**
 * True if a and b are in each other's friends lists.
 * @param {string} a One user's ID.
 * @param {string} b The other user's ID.
 * @return {Promise<boolean>}
 */
async function areFriends(a, b) {
  return (
    (await exists(`users/${a}/friends/${b}`)) &&
    (await exists(`users/${b}/friends/${a}`))
  );
}

// ---------------------------------------------------------------------------
// sendFriendRequest
// ---------------------------------------------------------------------------

describe('sendFriendRequest', () => {
  const send = functions.sendFriendRequest;

  beforeEach(async () => {
    await clearFirestore();
    await signUp('alice');
    await signUp('bob');
  });

  // ----- REJECTED -----

  test('rejects a signed-out caller', async () => {
    await assert.rejects(
      callSignedOut(send, {username: 'bob'}),
      hasError('unauthenticated'),
    );
  });

  test('rejects bad or extra fields', async () => {
    const bad = [
      null,
      {},
      {username: 'Bob'},
      {username: 'b'},
      {username: 42},
      {username: 'bob', to: 'bob'},
    ];
    for (const data of bad) {
      await assert.rejects(
        callAs(send, 'alice', data),
        hasError('invalid-argument'),
        JSON.stringify(data),
      );
    }
  });

  test('rejects a caller with no profile', async () => {
    await assert.rejects(
      callAs(send, 'nobody', {username: 'bob'}),
      hasError('failed-precondition', 'no-profile'),
    );
  });

  test('rejects an unknown username', async () => {
    await assert.rejects(
      callAs(send, 'alice', {username: 'not_a_user'}),
      hasError('not-found', 'user-not-found'),
    );
  });

  test('rejects a request to yourself', async () => {
    await assert.rejects(
      callAs(send, 'alice', {username: 'alice'}),
      hasError('invalid-argument', 'self-request'),
    );
  });

  test('rejects a second request to the same person', async () => {
    await callAs(send, 'alice', {username: 'bob'});
    await assert.rejects(
      callAs(send, 'alice', {username: 'bob'}),
      hasError('already-exists', 'already-sent'),
    );
  });

  test('rejects a request to someone who is already a friend', async () => {
    await callAs(send, 'alice', {username: 'bob'});
    await callAs(functions.respondToFriendRequest, 'bob', {
      fromUid: 'alice',
      accept: true,
    });
    await assert.rejects(
      callAs(send, 'alice', {username: 'bob'}),
      hasError('already-exists', 'already-friends'),
    );
  });

  // ----- ACCEPTED -----

  test('creates the request', async () => {
    const result = await callAs(send, 'alice', {username: 'bob'});
    assert.deepStrictEqual(result, {status: 'sent'});

    const request = (await db.doc('friendRequests/alice_bob').get()).data();
    assert.strictEqual(request.from, 'alice');
    assert.strictEqual(request.to, 'bob');
    assert.ok(request.createdAt, 'createdAt is set');
    assert.strictEqual(await areFriends('alice', 'bob'), false);
  });

  test('asking someone who already asked you makes you friends', async () => {
    await callAs(send, 'alice', {username: 'bob'});
    const result = await callAs(send, 'bob', {username: 'alice'});
    assert.deepStrictEqual(result, {status: 'accepted'});

    assert.strictEqual(await areFriends('alice', 'bob'), true);
    assert.strictEqual(await exists('friendRequests/alice_bob'), false);
    assert.strictEqual(await exists('friendRequests/bob_alice'), false);
  });
});

// ---------------------------------------------------------------------------
// respondToFriendRequest
// ---------------------------------------------------------------------------

describe('respondToFriendRequest', () => {
  const respond = functions.respondToFriendRequest;

  beforeEach(async () => {
    await clearFirestore();
    await signUp('alice');
    await signUp('bob');
    await signUp('carol');
    // alice asks bob.
    await callAs(functions.sendFriendRequest, 'alice', {username: 'bob'});
  });

  // ----- REJECTED -----

  test('rejects a signed-out caller', async () => {
    await assert.rejects(
      callSignedOut(respond, {fromUid: 'alice', accept: true}),
      hasError('unauthenticated'),
    );
  });

  test('rejects bad or extra fields', async () => {
    const bad = [
      null,
      {fromUid: 'alice'},
      {fromUid: 'alice', accept: 'yes'},
      {fromUid: 'alice/x', accept: true},
      {fromUid: '', accept: true},
      {fromUid: 'alice', accept: true, toUid: 'bob'},
    ];
    for (const data of bad) {
      await assert.rejects(
        callAs(respond, 'bob', data),
        hasError('invalid-argument'),
        JSON.stringify(data),
      );
    }
  });

  test('rejects when there is no request', async () => {
    await assert.rejects(
      callAs(respond, 'bob', {fromUid: 'carol', accept: true}),
      hasError('not-found', 'request-not-found'),
    );
  });

  // The request is alice_bob, so only bob can answer it.
  test('the sender cannot accept their own request', async () => {
    await assert.rejects(
      callAs(respond, 'alice', {fromUid: 'bob', accept: true}),
      hasError('not-found', 'request-not-found'),
    );
    assert.strictEqual(await areFriends('alice', 'bob'), false);
  });

  test('someone else cannot accept the request', async () => {
    await assert.rejects(
      callAs(respond, 'carol', {fromUid: 'alice', accept: true}),
      hasError('not-found', 'request-not-found'),
    );
    assert.strictEqual(await areFriends('alice', 'bob'), false);
    assert.strictEqual(await exists('friendRequests/alice_bob'), true);
  });

  test('a request cannot be answered twice', async () => {
    await callAs(respond, 'bob', {fromUid: 'alice', accept: false});
    await assert.rejects(
      callAs(respond, 'bob', {fromUid: 'alice', accept: true}),
      hasError('not-found', 'request-not-found'),
    );
    assert.strictEqual(await areFriends('alice', 'bob'), false);
  });

  // ----- ACCEPTED -----

  test('accepting makes both users friends and deletes the request', async () => {
    const result = await callAs(respond, 'bob', {
      fromUid: 'alice',
      accept: true,
    });
    assert.deepStrictEqual(result, {status: 'accepted'});

    assert.strictEqual(await areFriends('alice', 'bob'), true);
    assert.strictEqual(await exists('friendRequests/alice_bob'), false);
    const friend = (await db.doc('users/bob/friends/alice').get()).data();
    assert.ok(friend.since, 'since is set');
  });

  test('declining deletes the request without making friends', async () => {
    const result = await callAs(respond, 'bob', {
      fromUid: 'alice',
      accept: false,
    });
    assert.deepStrictEqual(result, {status: 'declined'});

    assert.strictEqual(await areFriends('alice', 'bob'), false);
    assert.strictEqual(await exists('friendRequests/alice_bob'), false);
  });

  test('after declining, the sender can ask again', async () => {
    await callAs(respond, 'bob', {fromUid: 'alice', accept: false});
    const result = await callAs(functions.sendFriendRequest, 'alice', {
      username: 'bob',
    });
    assert.deepStrictEqual(result, {status: 'sent'});
  });
});

// ---------------------------------------------------------------------------
// removeFriend
// ---------------------------------------------------------------------------

describe('removeFriend', () => {
  const remove = functions.removeFriend;

  beforeEach(async () => {
    await clearFirestore();
    await signUp('alice');
    await signUp('bob');
    await signUp('carol');
    // alice and bob are friends, and so are alice and carol.
    for (const other of ['bob', 'carol']) {
      await callAs(functions.sendFriendRequest, 'alice', {username: other});
      await callAs(functions.respondToFriendRequest, other, {
        fromUid: 'alice',
        accept: true,
      });
    }
  });

  test('rejects a signed-out caller', async () => {
    await assert.rejects(
      callSignedOut(remove, {friendUid: 'bob'}),
      hasError('unauthenticated'),
    );
  });

  test('rejects bad or extra fields', async () => {
    const bad = [
      null,
      {},
      {friendUid: 'bob/friends'},
      {friendUid: 42},
      {friendUid: 'bob', also: 'carol'},
    ];
    for (const data of bad) {
      await assert.rejects(
        callAs(remove, 'alice', data),
        hasError('invalid-argument'),
        JSON.stringify(data),
      );
    }
  });

  test('removes the friendship from both sides', async () => {
    const result = await callAs(remove, 'alice', {friendUid: 'bob'});
    assert.deepStrictEqual(result, {});
    assert.strictEqual(await exists('users/alice/friends/bob'), false);
    assert.strictEqual(await exists('users/bob/friends/alice'), false);
  });

  test('either friend can remove the other', async () => {
    await callAs(remove, 'bob', {friendUid: 'alice'});
    assert.strictEqual(await exists('users/alice/friends/bob'), false);
    assert.strictEqual(await exists('users/bob/friends/alice'), false);
  });

  test('leaves other friendships alone', async () => {
    await callAs(remove, 'alice', {friendUid: 'bob'});
    assert.strictEqual(await areFriends('alice', 'carol'), true);
  });

  test('removing someone who is not a friend does nothing', async () => {
    await callAs(remove, 'bob', {friendUid: 'carol'});
    assert.strictEqual(await areFriends('alice', 'bob'), true);
    assert.strictEqual(await areFriends('alice', 'carol'), true);
  });
});

// ---------------------------------------------------------------------------
// onUserDeleted: friends cleanup
// ---------------------------------------------------------------------------

describe('onUserDeleted friends cleanup', () => {
  beforeEach(async () => {
    await clearFirestore();
    for (const uid of ['alice', 'bob', 'carol', 'dave']) {
      await signUp(uid);
    }
    // alice and bob are friends.
    await callAs(functions.sendFriendRequest, 'alice', {username: 'bob'});
    await callAs(functions.respondToFriendRequest, 'bob', {
      fromUid: 'alice',
      accept: true,
    });
    // alice asked carol, and dave asked alice.
    await callAs(functions.sendFriendRequest, 'alice', {username: 'carol'});
    await callAs(functions.sendFriendRequest, 'dave', {username: 'alice'});
    // carol asked dave (doesn't involve alice).
    await callAs(functions.sendFriendRequest, 'carol', {username: 'dave'});
  });

  test("removes the user from friends' lists and deletes their requests", async () => {
    await functions.onUserDeleted.run({data: {uid: 'alice'}});

    assert.strictEqual(await exists('users/bob/friends/alice'), false);
    assert.strictEqual(await exists('users/alice/friends/bob'), false);
    assert.strictEqual(await exists('friendRequests/alice_carol'), false);
    assert.strictEqual(await exists('friendRequests/dave_alice'), false);
  });

  test("leaves other users' requests and profiles alone", async () => {
    await functions.onUserDeleted.run({data: {uid: 'alice'}});

    assert.strictEqual(await exists('friendRequests/carol_dave'), true);
    assert.strictEqual(await exists('users/bob'), true);
  });

  test('is safe to run twice', async () => {
    await functions.onUserDeleted.run({data: {uid: 'alice'}});
    await functions.onUserDeleted.run({data: {uid: 'alice'}});
    assert.strictEqual(await exists('users/bob/friends/alice'), false);
  });
});
