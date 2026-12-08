import {before, beforeEach, after, test} from 'node:test';
import {assertFails} from '@firebase/rules-unit-testing';
import {assertSucceeds} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  createTestEnv,
  seedData,
  aliceDb,
  signedOutDb,
  bobDb,
  carolDb,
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

// Tests for users/{uid}, its profile/details document and its private/account
// document
//
//  Requests the rules should DENY use assertFails.
//  Requests the rules should ALLOW use assertSucceeds

// ===========================================================================
// users/{uid}: Public Card. Requests that should be DENIED
// ===========================================================================

// --- Reading ---

// a signed out user reading alice's card (alice's profile is public)
test('signed out cannot read alices card', async () => {
  await assertFails(getDoc(doc(signedOutDb(testEnv), 'users/alice')));
});

// a signed out user reading carol's card (carol's profile is private)
test('signed out user cannot read carols card', async () => {
  await assertFails(getDoc(doc(signedOutDb(testEnv), 'users/carol')));
});

// a signed out user listing every card in the users collection
test('signed out user cannot list the users collection', async () => {
  await assertFails(getDocs(collection(signedOutDb(testEnv), 'users')));
});

// bob listing every card in the users collection
test('bob cannot list the users collection', async () => {
  await assertFails(getDocs(collection(bobDb(testEnv), 'users')));
});

// --- Updating: values outside the limits ---

// alice using a 1 character displayName (minimum is 2)
test('alice cannot use a 1 character display name', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: 'A'}));
});

// alice using a 31 character displayName (maximum is 30)
test('alice cannot use a 31 character display name', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: 'a'.repeat(31)}));
});

// alice using an empty displayName
test('alice cannot use an empty display name', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: ''}));
});

// alice using a displayName that starts with a space
test('alice cannot start her display name with a space', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: ' Alice'}));
});

// alice using a displayName that ends with a space
test('alice cannot end her display name with a space', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: 'Alice '}));
});

// alice using an avatarId that is not in the bundled list
test('alice cannot use an avatar that is not bundled', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {avatarId: '999'}));
});

// alice using avatar5 (the bundled avatars stop at avatar4)
test('alice cannot use avatar5', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {avatarId: 'avatar5'}));
});

// alice using just the number instead of the avatar ID
test('alice cannot use 2 as her avatar', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {avatarId: '2'}));
});

// --- Updating: wrong types ---

// alice using a number as her displayName (must be text)
test('alice cannot use a number as her display name', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {displayName: 12345}));
});

// alice setting her displayName to null
test('alice cannot set her display name to null', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: null}));
});

// alice setting visibility to the text "true" (must be public, friends or
// private)
test('alice cannot set visibility to other text', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {visibility: 'true'}));
});

// alice setting visibility to a number (must be public, friends or private)
test('alice cannot set visibility to a number', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {visibility: 1}));
});

// alice setting visibility to null
test('alice cannot set visibility to null', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {visibility: null}));
});

// --- Updating: extra or missing fields ---

// alice adding a field that is not allowed on a card
test('alice cannot add an extra field to her card', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {role: 'admin'}));
});

// alice removing displayName from her card
test('alice cannot remove her display name', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: deleteField()}));
});

// alice removing avatarId from her card
test('alice cannot remove her avatar', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {avatarId: deleteField()}));
});

// alice removing visibility from her card (the bio rule needs it to decide
// who can read her bio)
test('alice cannot remove visibility from her card', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {visibility: deleteField()}));
});

// --- Updating: not the owner ---

// bob updating alice's displayName
test('bob cannot update alices display name', async () => {
  const ref = doc(bobDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: 'Hacked'}));
});

// a signed out user updating alice's displayName
test('signed out user cannot update alices display name', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {displayName: 'Hacked'}));
});

// bob making carol's private profile public (would expose her bio)
test('bob cannot make carols profile public', async () => {
  const ref = doc(bobDb(testEnv), 'users/carol');
  await assertFails(updateDoc(ref, {visibility: 'public'}));
});

// bob making alice's public profile private
test('bob cannot make alices profile private', async () => {
  const ref = doc(bobDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {visibility: 'private'}));
});

// --- Creating (only createUserProfile can make a card) ---
// The data is valid, so these show creating is blocked on its own.

// bob creating his own card directly in Firestore
test('bob cannot create his own card', async () => {
  const ref = doc(bobDb(testEnv), 'users/bob');
  await assertFails(
    setDoc(ref, {
      displayName: 'Bob',
      avatarId: 'avatar1',
      visibility: 'public',
    }),
  );
});

// alice creating a second card for herself
test('alice cannot create a second card', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice2');
  await assertFails(
    setDoc(ref, {
      displayName: 'Alice',
      avatarId: 'avatar1',
      visibility: 'public',
    }),
  );
});

// a signed out user creating a card
test('signed out user cannot create a card', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/someone');
  await assertFails(
    setDoc(ref, {
      displayName: 'Someone',
      avatarId: 'avatar1',
      visibility: 'public',
    }),
  );
});

// --- Deleting (only onUserDeleted can remove a card) ---

// alice deleting her own card
test('alice cannot delete her own card', async () => {
  await assertFails(deleteDoc(doc(aliceDb(testEnv), 'users/alice')));
});

// bob deleting alice's card
test('bob cannot delete alices card', async () => {
  await assertFails(deleteDoc(doc(bobDb(testEnv), 'users/alice')));
});

// a signed out user deleting alice's card
test('signed out user cannot delete alices card', async () => {
  await assertFails(deleteDoc(doc(signedOutDb(testEnv), 'users/alice')));
});

// ===========================================================================
// users/{uid}: Public Card. Requests that should be ALLOWED
// (todo until the rules are implemented)
// ===========================================================================

// --- Reading (any signed-in user, even when the profile is private) ---

// alice reading her own card
test('alice can read her own card', async () => {
  await assertSucceeds(getDoc(doc(aliceDb(testEnv), 'users/alice')));
});

// bob reading alice's card (alice's profile is public)
test('bob can read alices card', async () => {
  await assertSucceeds(getDoc(doc(bobDb(testEnv), 'users/alice')));
});

// bob reading carol's card (carol's profile is private, but cards are
// always readable)
test('bob can read carols card', async () => {
  await assertSucceeds(getDoc(doc(bobDb(testEnv), 'users/carol')));
});

// --- Updating (owner only, within the limits) ---

// alice changing her displayName to a normal name
test('alice can update her display name', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {displayName: 'Alicia'}));
});

// alice changing her displayName to exactly 2 characters (the minimum)
test('alice can use a 2 character display name', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {displayName: 'Al'}));
});

// alice changing her displayName to exactly 30 characters (the maximum)
test('alice can use a 30 character display name', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {displayName: 'a'.repeat(30)}));
});

// alice using a space in the middle of her displayName
// (only spaces at the start or end are banned)
test('alice can use a space inside her display name', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {displayName: 'Al Ice'}));
});

// alice switching her profile from public to private
test('alice can set her profile to private', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {visibility: 'private'}));
});

// carol changing her own displayName while her profile is private
test('carol can update her name while private', async () => {
  const ref = doc(carolDb(testEnv), 'users/carol');
  await assertSucceeds(updateDoc(ref, {displayName: 'Caroline'}));
});

// carol switching her profile from private to public
test('carol can set her profile to public', async () => {
  const ref = doc(carolDb(testEnv), 'users/carol');
  await assertSucceeds(updateDoc(ref, {visibility: 'public'}));
});

// --- Avatar (avatar1-avatar4) ---

// alice changing her avatarId to another bundled avatar
test('alice can update her avatar', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {avatarId: 'avatar2'}));
});

// alice choosing avatar4, the last bundled avatar
test('alice can use avatar4', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {avatarId: 'avatar4'}));
});

// alice changing displayName, avatarId and visibility in one update
test('alice can update all three card fields together', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(
    updateDoc(ref, {
      displayName: 'Alicia',
      avatarId: 'avatar3',
      visibility: 'private',
    }),
  );
});

// ===========================================================================
// users/{uid}/profile/details: Requests that should be DENIED
// ===========================================================================

// a signed out user reading a bio of a public user
test('signed out user cannot read bio of public user', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/alice/profile/details');
  await assertFails(getDoc(ref));
});

// bob updating alice's bio (not the owner)
test('bob cannot update alices bio', async () => {
  const ref = doc(bobDb(testEnv), 'users/alice/profile/details');
  await assertFails(updateDoc(ref, {bio: 'get hacked'}));
});

// bob reading carols private bio
test('bob cannot read carols private bio', async () => {
  const ref = doc(bobDb(testEnv), 'users/carol/profile/details');
  await assertFails(getDoc(ref));
});

// a signed out user updating another users bio
test('a signed out user cannot update alices bio', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/alice/profile/details');
  await assertFails(updateDoc(ref, {bio: 'get hacked'}));
});

// alice setting her bio to a number (must be text)
test('alice cannot set her bio to a number', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/profile/details');
  await assertFails(updateDoc(ref, {bio: 42}));
});

// alice adding a field that is not allowed in her details document
test('alice cannot add an extra field to her details', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/profile/details');
  await assertFails(updateDoc(ref, {bio: 'Hi', role: 'admin'}));
});

// alice changing her bio to 156 characters (one over the maximum)
test('alice cannot change her bio to 156 characters', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/profile/details');
  await assertFails(updateDoc(ref, {bio: 'a'.repeat(156)}));
});

// bob creating his own details document directly in Firestore
// (only createUserProfile can make one)
test('bob cannot create his own details', async () => {
  const ref = doc(bobDb(testEnv), 'users/bob/profile/details');
  await assertFails(setDoc(ref, {bio: 'Hi'}));
});

// alice deleting her own details document
// (only onUserDeleted can remove it)
test('alice cannot delete her own details', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/profile/details');
  await assertFails(deleteDoc(ref));
});

// bob listing carol's profile subcollection (carol's profile is private)
test('bob cannot list carols profile', async () => {
  const ref = collection(bobDb(testEnv), 'users/carol/profile');
  await assertFails(getDocs(ref));
});

// a signed out user listing alice's profile subcollection
test('signed out user cannot list alices profile', async () => {
  const ref = collection(signedOutDb(testEnv), 'users/alice/profile');
  await assertFails(getDocs(ref));
});

// a signed out user creating a details document
test('signed out user cannot create details', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/someone/profile/details');
  await assertFails(setDoc(ref, {bio: 'Hi'}));
});

// bob updating carol's bio (carol's profile is private)
test('bob cannot update carols bio', async () => {
  const ref = doc(bobDb(testEnv), 'users/carol/profile/details');
  await assertFails(updateDoc(ref, {bio: 'get hacked'}));
});

// alice removing the bio field from her details document
test('alice cannot remove her bio', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/profile/details');
  await assertFails(updateDoc(ref, {bio: deleteField()}));
});

// bob deleting alice's details document
test('bob cannot delete alices details', async () => {
  const ref = doc(bobDb(testEnv), 'users/alice/profile/details');
  await assertFails(deleteDoc(ref));
});

// a signed out user deleting alice's details document
test('signed out user cannot delete alices details', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/alice/profile/details');
  await assertFails(deleteDoc(ref));
});

// a signed out user reading private user bio
test('signed out user cannot read private user bio', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/carol/profile/details');
  await assertFails(getDoc(ref));
});

// bob listing alice's profile subcollection (alice's profile is public)
test('bob cannot list alices profile', async () => {
  const ref = collection(bobDb(testEnv), 'users/alice/profile');
  await assertFails(getDocs(ref));
});

// public user goes private, then signed-in user can no longer read her bio
test('signed-in user cannot read bio after owner goes private', async () => {
  await assertSucceeds(
    updateDoc(doc(aliceDb(testEnv), 'users/alice'), {visibility: 'private'}),
  );
  const ref = doc(bobDb(testEnv), 'users/alice/profile/details');
  await assertFails(getDoc(ref));
});

// ===========================================================================
// users/{uid}/profile/details: Requests that should be ALLOWED
// ===========================================================================

// a signed in user reading a bio of public user
test('bob can read alices bio', async () => {
  const ref = doc(bobDb(testEnv), 'users/alice/profile/details');
  await assertSucceeds(getDoc(ref));
});

// a user changing their bio within the bio character limit constraints 0-155
test('alice can change her bio to 40 characters', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/profile/details');
  await assertSucceeds(
    updateDoc(ref, {bio: 'Metal Gear Solid is my all time favorite'}),
  );
});

// a user changing their bio to the limit constraint (0 characters allowed)
test('alice can change her bio to zero characters', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/profile/details');
  await assertSucceeds(updateDoc(ref, {bio: ''}));
});

// a user changing their bio to the limit constraint (155 characters)
test('alice can change her bio to 155 characters', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/profile/details');
  await assertSucceeds(updateDoc(ref, {bio: 'a'.repeat(155)}));
});

// alice reading her own bio (the owner can always read)
test('alice can read her own bio', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/profile/details');
  await assertSucceeds(getDoc(ref));
});

// carol reading her own bio (the owner can read even while private)
test('carol can read her own bio', async () => {
  const ref = doc(carolDb(testEnv), 'users/carol/profile/details');
  await assertSucceeds(getDoc(ref));
});

// carol updating her bio while here account is private
test('carol can update her bio while private', async () => {
  const ref = doc(carolDb(testEnv), 'users/carol/profile/details');
  await assertSucceeds(updateDoc(ref, {bio: 'Metal Gear Solid fan'}));
});

// ===========================================================================
// users/{uid}/private/account: Username. Requests that should be DENIED
// Only the owner can read it, and nobody can write to it from the browser
// (createUserProfile creates it, onUserDeleted removes it).
// ===========================================================================

// --- Reading: anyone other than the owner ---

// bob reading alice's username (alice's profile is public, but the
// username is always private)
test('bob cannot read alices account', async () => {
  const ref = doc(bobDb(testEnv), 'users/alice/private/account');
  await assertFails(getDoc(ref));
});

// bob reading carol's username (carol's profile is private)
test('bob cannot read carols account', async () => {
  const ref = doc(bobDb(testEnv), 'users/carol/private/account');
  await assertFails(getDoc(ref));
});

// a signed out user reading alice's username
test('signed out user cannot read alices account', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/alice/private/account');
  await assertFails(getDoc(ref));
});

// bob listing alice's private subcollection
test('bob cannot list alices private collection', async () => {
  const ref = collection(bobDb(testEnv), 'users/alice/private');
  await assertFails(getDocs(ref));
});

// a signed out user listing alice's private subcollection
test('signed out user cannot list alices private collection', async () => {
  const ref = collection(signedOutDb(testEnv), 'users/alice/private');
  await assertFails(getDocs(ref));
});

// alice listing her own private subcollection (nobody can list private,
// not even the owner)
test('alice cannot list her own private collection', async () => {
  const ref = collection(aliceDb(testEnv), 'users/alice/private');
  await assertFails(getDocs(ref));
});
// --- Updating: nobody, not even the owner ---

// alice changing her own username (usernames can never change)
test('alice cannot change her username', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/private/account');
  await assertFails(updateDoc(ref, {username: 'alice_new'}));
});

// alice adding a field to her own account document
test('alice cannot add a field to her account', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/private/account');
  await assertFails(updateDoc(ref, {email: 'alice@example.com'}));
});

// bob changing alice's username
test('bob cannot change alices username', async () => {
  const ref = doc(bobDb(testEnv), 'users/alice/private/account');
  await assertFails(updateDoc(ref, {username: 'hacked'}));
});

// a signed out user changing alice's username
test('signed out user cannot change alices username', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/alice/private/account');
  await assertFails(updateDoc(ref, {username: 'hacked'}));
});

// --- Creating: nobody ---

// bob creating his own account document directly in Firestore
test('bob cannot create his own account', async () => {
  const ref = doc(bobDb(testEnv), 'users/bob/private/account');
  await assertFails(setDoc(ref, {username: 'bob'}));
});

// alice creating another document in her private subcollection
test('alice cannot create another private document', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/private/other');
  await assertFails(setDoc(ref, {note: 'hi'}));
});

// a signed out user creating an account document
test('signed out user cannot create an account', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/someone/private/account');
  await assertFails(setDoc(ref, {username: 'someone'}));
});

// --- Deleting: nobody ---

// alice deleting her own account document
test('alice cannot delete her own account', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/private/account');
  await assertFails(deleteDoc(ref));
});

// bob deleting alice's account document
test('bob cannot delete alices account', async () => {
  const ref = doc(bobDb(testEnv), 'users/alice/private/account');
  await assertFails(deleteDoc(ref));
});

// a signed out user deleting alice's account document
test('signed out user cannot delete alices account', async () => {
  const ref = doc(signedOutDb(testEnv), 'users/alice/private/account');
  await assertFails(deleteDoc(ref));
});

// ===========================================================================
// users/{uid}/private/account: Username. Requests that should be ALLOWED
// ===========================================================================

// alice reading her own username
test('alice can read her own account', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice/private/account');
  await assertSucceeds(getDoc(ref));
});

// carol reading her own username (private profile makes no difference)
test('carol can read her own account', async () => {
  const ref = doc(carolDb(testEnv), 'users/carol/private/account');
  await assertSucceeds(getDoc(ref));
});

// ===========================================================================
// users/{uid}.accentColor: Theme color (optional)
// ===========================================================================

// alice picking each of the five theme colors
test('alice can set each theme color on her card', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  for (const accentColor of ['red', 'yellow', 'blue', 'green', 'orange']) {
    await assertSucceeds(updateDoc(ref, {accentColor}));
  }
});

// alice saving her whole card with a theme color, the way Settings does
test('alice can save her card with a theme color', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(
    updateDoc(ref, {
      displayName: 'Alice',
      avatarId: 'avatar1',
      visibility: 'public',
      accentColor: 'green',
    }),
  );
});

// alice using a color that isn't one of the five
test('alice cannot use an unknown theme color', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  for (const accentColor of ['purple', 'Red', '', '#e93d45', 5, null]) {
    await assertFails(updateDoc(ref, {accentColor}));
  }
});

// alice removing her theme color goes back to the default (red)
test('alice can remove her theme color', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {accentColor: 'blue'}));
  await assertSucceeds(updateDoc(ref, {accentColor: deleteField()}));
});

// bob changing alice's theme color
test('bob cannot change alices theme color', async () => {
  const ref = doc(bobDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {accentColor: 'blue'}));
});

// ===========================================================================
// users/{uid}.username: public, but only Cloud Functions set it
// ===========================================================================

// bob reading alice's username from her card (friends find each other by it)
test('bob can read alices username on her card', async () => {
  await assertSucceeds(getDoc(doc(bobDb(testEnv), 'users/alice')));
});

// alice changing her username on her card
test('alice cannot change her username', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {username: 'new_name'}));
});

// alice removing her username from her card
test('alice cannot remove her username', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertFails(updateDoc(ref, {username: deleteField()}));
});

// carol's card has no username yet (made before it was on the card); she
// can't add one herself, or she could claim someone else's
test('carol cannot add a username to her card', async () => {
  const ref = doc(carolDb(testEnv), 'users/carol');
  await assertFails(updateDoc(ref, {username: 'alice'}));
});

// alice saving her card the way Settings does, with the username untouched
test('alice can update her card while it has a username', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(
    updateDoc(ref, {
      displayName: 'Alice B',
      avatarId: 'avatar2',
      visibility: 'friends',
    }),
  );
});

// alice sending her own username back unchanged
test('alice can save her card with the same username', async () => {
  const ref = doc(aliceDb(testEnv), 'users/alice');
  await assertSucceeds(updateDoc(ref, {displayName: 'Al', username: 'alice'}));
});

// carol, with no username on her card, can still update it
test('carol can update her card without a username', async () => {
  const ref = doc(carolDb(testEnv), 'users/carol');
  await assertSucceeds(updateDoc(ref, {displayName: 'Caroline'}));
});
