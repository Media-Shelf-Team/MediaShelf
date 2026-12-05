import {before, beforeEach, after, test} from 'node:test';
import {assertFails, assertSucceeds} from '@firebase/rules-unit-testing';
import {deleteDoc, doc, getDoc, updateDoc} from 'firebase/firestore';
import {
  createTestEnv,
  seedData,
  aliceDb,
  unverifiedAliceDb,
} from './helpers.js';

let testEnv;

before(async () => {
  testEnv = await createTestEnv();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seedData(testEnv);
});

after(async () => {
  await testEnv.cleanup();
});

// Until alice clicks the link in the verification email, the rules treat
// her like a signed-out user: she can't read or change anything, not even
// her own data. (See isSignedIn in firestore.rules.)

test('unverified alice cannot read her own card', async () => {
  await assertFails(getDoc(doc(unverifiedAliceDb(testEnv), 'users/alice')));
});

test('unverified alice cannot read her own log', async () => {
  const ref = doc(
    unverifiedAliceDb(testEnv),
    'users/alice/mediaEntries/movie_550',
  );
  await assertFails(getDoc(ref));
});

test('unverified alice cannot edit her own log', async () => {
  const ref = doc(
    unverifiedAliceDb(testEnv),
    'users/alice/mediaEntries/movie_550',
  );
  await assertFails(updateDoc(ref, {notes: 'hi'}));
});

test('unverified alice cannot delete her own log', async () => {
  const ref = doc(
    unverifiedAliceDb(testEnv),
    'users/alice/mediaEntries/movie_550',
  );
  await assertFails(deleteDoc(ref));
});

test('unverified alice cannot change her display name', async () => {
  const ref = doc(unverifiedAliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: 'Alice B'}));
});

// The same requests work once she's verified.

test('verified alice can read her own card', async () => {
  await assertSucceeds(getDoc(doc(aliceDb(testEnv), 'users/alice')));
});

test('verified alice can edit her own log', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/mediaEntries/movie_550');
  await assertSucceeds(updateDoc(ref, {notes: 'hi'}));
});
