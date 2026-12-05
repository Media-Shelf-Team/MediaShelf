import {before, beforeEach, after, test} from 'node:test';
import {assertFails, assertSucceeds} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  where,
} from 'firebase/firestore';
import {createTestEnv, VERIFIED} from './helpers.js';

// Tests for friends-only visibility, users/{uid}/friends and
// friendRequests.
//
// The people in these tests:
//   frank   visibility 'friends', friends with gina
//   gina    visibility 'public', friends with frank
//   hank    visibility 'private', no friends, sent frank a friend request
//   ivy     visibility 'friends', no friends (a stranger to everyone)

let testEnv;

before(async () => {
  testEnv = await createTestEnv();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const card = (name, visibility) => ({
      displayName: name,
      avatarId: 'avatar1',
      visibility: visibility,
    });
    await setDoc(doc(db, 'users/frank'), card('Frank', 'friends'));
    await setDoc(doc(db, 'users/gina'), card('Gina', 'public'));
    await setDoc(doc(db, 'users/hank'), card('Hank', 'private'));
    await setDoc(doc(db, 'users/ivy'), card('Ivy', 'friends'));

    await setDoc(doc(db, 'users/frank/profile/details'), {bio: 'Hi'});
    await setDoc(doc(db, 'users/ivy/profile/details'), {bio: 'Hey'});
    await setDoc(doc(db, 'users/gina/profile/details'), {bio: 'Yo'});
    await setDoc(doc(db, 'users/frank/mediaEntries/movie_550'), {
      category: 'movie',
      title: 'ClayFace',
      date: '2026-01-01',
    });

    // frank and gina are friends (stored on both sides).
    await setDoc(doc(db, 'users/frank/friends/gina'), {since: new Date()});
    await setDoc(doc(db, 'users/gina/friends/frank'), {since: new Date()});

    // hank asked frank to be friends.
    await setDoc(doc(db, 'friendRequests/hank_frank'), {
      from: 'hank',
      to: 'frank',
      createdAt: new Date(),
    });
  });
});

after(async () => {
  await testEnv.cleanup();
});

/**
 * A database connection signed in as the given user.
 * @param {string} uid The user's ID.
 * @return {Firestore}
 */
function dbAs(uid) {
  return testEnv.authenticatedContext(uid, VERIFIED).firestore();
}

// ===========================================================================
// Friends-only shelves
// ===========================================================================

// gina is frank's friend, so she can see his friends-only bio and logs
test('a friend can read a friends-only bio', async () => {
  const ref = doc(dbAs('gina'), 'users/frank/profile/details');
  await assertSucceeds(getDoc(ref));
});

test('a friend can read a friends-only log', async () => {
  const ref = doc(dbAs('gina'), 'users/frank/mediaEntries/movie_550');
  await assertSucceeds(getDoc(ref));
});

test('a friend can list friends-only logs with a limit', async () => {
  const ref = collection(dbAs('gina'), 'users/frank/mediaEntries');
  await assertSucceeds(getDocs(query(ref, limit(20))));
});

// ivy isn't frank's friend
test('a non-friend cannot read a friends-only bio', async () => {
  const ref = doc(dbAs('ivy'), 'users/frank/profile/details');
  await assertFails(getDoc(ref));
});

test('a non-friend cannot read a friends-only log', async () => {
  const ref = doc(dbAs('ivy'), 'users/frank/mediaEntries/movie_550');
  await assertFails(getDoc(ref));
});

test('a non-friend cannot list friends-only logs', async () => {
  const ref = collection(dbAs('ivy'), 'users/frank/mediaEntries');
  await assertFails(getDocs(query(ref, limit(20))));
});

// hank sent frank a request, but a request isn't a friendship
test('someone with a pending request cannot read a friends-only bio', async () => {
  const ref = doc(dbAs('hank'), 'users/frank/profile/details');
  await assertFails(getDoc(ref));
});

test('a signed out user cannot read a friends-only bio', async () => {
  const ref = doc(
    testEnv.unauthenticatedContext().firestore(),
    'users/frank/profile/details',
  );
  await assertFails(getDoc(ref));
});

test('the owner can read their own friends-only bio', async () => {
  const ref = doc(dbAs('frank'), 'users/frank/profile/details');
  await assertSucceeds(getDoc(ref));
});

// Being friends doesn't open a private shelf.
test('a friend cannot read a private shelf', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/frank'), {
      displayName: 'Frank',
      avatarId: 'avatar1',
      visibility: 'private',
    });
  });
  const ref = doc(dbAs('gina'), 'users/frank/profile/details');
  await assertFails(getDoc(ref));
});

// Count queries (the shelf stats) follow the same rule as reading logs.
test('a friend can count friends-only logs', async () => {
  const ref = collection(dbAs('gina'), 'users/frank/mediaEntries');
  await assertSucceeds(getCountFromServer(query(ref, limit(100))));
});

test('a non-friend cannot count friends-only logs', async () => {
  const ref = collection(dbAs('ivy'), 'users/frank/mediaEntries');
  await assertFails(getCountFromServer(query(ref, limit(100))));
});

// What removeFriend does: frank's list no longer has gina.
test('a removed friend loses access to a friends-only shelf', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await deleteDoc(doc(db, 'users/frank/friends/gina'));
    await deleteDoc(doc(db, 'users/gina/friends/frank'));
  });
  const ref = doc(dbAs('gina'), 'users/frank/profile/details');
  await assertFails(getDoc(ref));
});

// The rule checks the owner's list, so having frank in your own list
// isn't enough.
test('being in only your own list does not open a friends-only shelf', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/ivy/friends/frank'), {since: new Date()});
  });
  const ref = doc(dbAs('ivy'), 'users/frank/profile/details');
  await assertFails(getDoc(ref));
});

// ivy is gina's friend, and gina is frank's friend, but ivy isn't frank's.
test('a friend of a friend cannot read a friends-only shelf', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/gina/friends/ivy'), {since: new Date()});
    await setDoc(doc(db, 'users/ivy/friends/gina'), {since: new Date()});
  });
  const ref = doc(dbAs('ivy'), 'users/frank/profile/details');
  await assertFails(getDoc(ref));
});

// ===========================================================================
// Public shelves, and switching between the three levels
// ===========================================================================

test('a non-friend can read a public bio', async () => {
  const ref = doc(dbAs('ivy'), 'users/gina/profile/details');
  await assertSucceeds(getDoc(ref));
});

test('a friend can read a public bio', async () => {
  const ref = doc(dbAs('frank'), 'users/gina/profile/details');
  await assertSucceeds(getDoc(ref));
});

/**
 * Changes frank's visibility, with the rules switched off.
 * @param {string} visibility 'public', 'friends' or 'private'.
 * @return {Promise<void>}
 */
async function setFrankVisibility(visibility) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users/frank'), {
      displayName: 'Frank',
      avatarId: 'avatar1',
      visibility: visibility,
    });
  });
}

test('friends only to public: a non-friend can now read', async () => {
  await setFrankVisibility('public');
  const ref = doc(dbAs('ivy'), 'users/frank/mediaEntries/movie_550');
  await assertSucceeds(getDoc(ref));
});

test('public to friends only: a non-friend can no longer read', async () => {
  await setFrankVisibility('public');
  await setFrankVisibility('friends');
  const ref = doc(dbAs('ivy'), 'users/frank/mediaEntries/movie_550');
  await assertFails(getDoc(ref));
});

test('friends only to private: a friend can no longer read logs', async () => {
  await setFrankVisibility('private');
  const ref = doc(dbAs('gina'), 'users/frank/mediaEntries/movie_550');
  await assertFails(getDoc(ref));
});

// The My Shelf Friends card asks for each friend's newest log this way.
test('friends only to private: a friend can no longer list the newest log', async () => {
  await setFrankVisibility('private');
  const ref = collection(dbAs('gina'), 'users/frank/mediaEntries');
  await assertFails(getDocs(query(ref, orderBy('date', 'desc'), limit(1))));
});

test('private: the owner can still read their own logs', async () => {
  await setFrankVisibility('private');
  const ref = doc(dbAs('frank'), 'users/frank/mediaEntries/movie_550');
  await assertSucceeds(getDoc(ref));
});

// Name and avatar stay visible to signed-in users at every level.
test('a non-friend can read a friends-only card', async () => {
  await assertSucceeds(getDoc(doc(dbAs('ivy'), 'users/frank')));
});

// ===========================================================================
// Visibility values on the user card
// ===========================================================================

test('the owner can set visibility to each allowed value', async () => {
  for (const visibility of ['public', 'friends', 'private']) {
    const ref = doc(dbAs('frank'), 'users/frank');
    await assertSucceeds(
      setDoc(ref, {displayName: 'Frank', avatarId: 'avatar1', visibility}),
    );
  }
});

test('the owner cannot set an unknown visibility', async () => {
  for (const visibility of ['everyone', 'Friends', '', true, null]) {
    const ref = doc(dbAs('frank'), 'users/frank');
    await assertFails(
      setDoc(ref, {displayName: 'Frank', avatarId: 'avatar1', visibility}),
    );
  }
});

test('the owner cannot add the old isPublic field', async () => {
  const ref = doc(dbAs('frank'), 'users/frank');
  await assertFails(
    setDoc(ref, {
      displayName: 'Frank',
      avatarId: 'avatar1',
      visibility: 'public',
      isPublic: true,
    }),
  );
});

// ===========================================================================
// users/{uid}/friends
// ===========================================================================

test('the owner can read an entry in their friends list', async () => {
  const ref = doc(dbAs('frank'), 'users/frank/friends/gina');
  await assertSucceeds(getDoc(ref));
});

test('a friend can read their own entry in your friends list', async () => {
  const ref = doc(dbAs('gina'), 'users/frank/friends/gina');
  await assertSucceeds(getDoc(ref));
});

test('a stranger cannot read your friends list entries', async () => {
  const ref = doc(dbAs('ivy'), 'users/frank/friends/gina');
  await assertFails(getDoc(ref));
});

test('the owner can list their friends with a limit', async () => {
  const ref = collection(dbAs('frank'), 'users/frank/friends');
  await assertSucceeds(getDocs(query(ref, limit(100))));
});

// The Friends page reads newest friends first, 100 at a time.
test('the owner can page through their friends, newest first', async () => {
  const ref = collection(dbAs('frank'), 'users/frank/friends');
  const first = await assertSucceeds(
    getDocs(query(ref, orderBy('since', 'desc'), limit(100))),
  );
  const lastDoc = first.docs[first.docs.length - 1];
  await assertSucceeds(
    getDocs(
      query(ref, orderBy('since', 'desc'), startAfter(lastDoc), limit(100)),
    ),
  );
});

test('the owner cannot list their friends without a limit', async () => {
  const ref = collection(dbAs('frank'), 'users/frank/friends');
  await assertFails(getDocs(ref));
});

test('the owner cannot list their friends with a limit over 100', async () => {
  const ref = collection(dbAs('frank'), 'users/frank/friends');
  await assertFails(getDocs(query(ref, limit(101))));
});

test('a friend cannot list your friends', async () => {
  const ref = collection(dbAs('gina'), 'users/frank/friends');
  await assertFails(getDocs(query(ref, limit(100))));
});

// Only Cloud Functions make friends.
test('nobody can add themselves to a friends list', async () => {
  const ref = doc(dbAs('ivy'), 'users/frank/friends/ivy');
  await assertFails(setDoc(ref, {since: new Date()}));
});

test('the owner cannot add a friend directly', async () => {
  const ref = doc(dbAs('frank'), 'users/frank/friends/ivy');
  await assertFails(setDoc(ref, {since: new Date()}));
});

test('the owner cannot delete a friend directly', async () => {
  const ref = doc(dbAs('frank'), 'users/frank/friends/gina');
  await assertFails(deleteDoc(ref));
});

// ===========================================================================
// friendRequests
// ===========================================================================

test('the sender can read their request', async () => {
  const ref = doc(dbAs('hank'), 'friendRequests/hank_frank');
  await assertSucceeds(getDoc(ref));
});

test('the recipient can read the request', async () => {
  const ref = doc(dbAs('frank'), 'friendRequests/hank_frank');
  await assertSucceeds(getDoc(ref));
});

test('someone else cannot read the request', async () => {
  const ref = doc(dbAs('ivy'), 'friendRequests/hank_frank');
  await assertFails(getDoc(ref));
});

test('the recipient can list requests sent to them', async () => {
  const ref = collection(dbAs('frank'), 'friendRequests');
  await assertSucceeds(
    getDocs(query(ref, where('to', '==', 'frank'), limit(100))),
  );
});

test('the sender can list requests they sent', async () => {
  const ref = collection(dbAs('hank'), 'friendRequests');
  await assertSucceeds(
    getDocs(query(ref, where('from', '==', 'hank'), limit(100))),
  );
});

test('nobody can list requests sent to someone else', async () => {
  const ref = collection(dbAs('ivy'), 'friendRequests');
  await assertFails(
    getDocs(query(ref, where('to', '==', 'frank'), limit(100))),
  );
});

test('nobody can list every request', async () => {
  const ref = collection(dbAs('frank'), 'friendRequests');
  await assertFails(getDocs(query(ref, limit(100))));
});

test('listing your requests needs a limit', async () => {
  const ref = collection(dbAs('frank'), 'friendRequests');
  await assertFails(getDocs(query(ref, where('to', '==', 'frank'))));
});

// Only Cloud Functions send, accept or decline requests.
test('nobody can create a request directly', async () => {
  const ref = doc(dbAs('ivy'), 'friendRequests/ivy_frank');
  await assertFails(
    setDoc(ref, {from: 'ivy', to: 'frank', createdAt: new Date()}),
  );
});

test('the recipient cannot delete a request directly', async () => {
  const ref = doc(dbAs('frank'), 'friendRequests/hank_frank');
  await assertFails(deleteDoc(ref));
});
