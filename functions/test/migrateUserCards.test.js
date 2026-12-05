// Tests for the one-off user card migration script: isPublic -> visibility,
// and the username copied onto the card.
const {describe, test, beforeEach} = require('node:test');
const assert = require('node:assert/strict');
const {db, clearFirestore} = require('./helpers.js');
const {migrateUserCards} = require('../scripts/migrateUserCards.js');

/**
 * Creates an old-style user, from before visibility and the username were
 * on the card: a card with isPublic, and the username only in
 * private/account.
 * @param {string} uid The user's ID, also used as their username.
 * @param {?boolean} isPublic The old field, or undefined to leave it out.
 * @return {Promise<void>}
 */
async function seedOldUser(uid, isPublic) {
  const card = {displayName: uid, avatarId: 'avatar1'};
  if (isPublic !== undefined) card.isPublic = isPublic;
  await db.doc(`users/${uid}`).set(card);
  await db.doc(`users/${uid}/private/account`).set({username: uid});
}

/**
 * The user's card as stored now.
 * @param {string} uid The user's ID.
 * @return {Promise<Object>}
 */
async function cardOf(uid) {
  return (await db.doc(`users/${uid}`).get()).data();
}

describe('migrateUserCards', () => {
  beforeEach(clearFirestore);

  // ----- visibility -----

  test('turns isPublic into visibility and copies the username', async () => {
    await seedOldUser('alice', true);
    await seedOldUser('carol', false);

    const count = await migrateUserCards(db);
    assert.strictEqual(count, 2);

    assert.deepStrictEqual(await cardOf('alice'), {
      displayName: 'alice',
      avatarId: 'avatar1',
      visibility: 'public',
      username: 'alice',
    });
    assert.deepStrictEqual(await cardOf('carol'), {
      displayName: 'carol',
      avatarId: 'avatar1',
      visibility: 'private',
      username: 'carol',
    });
  });

  test('a user with no isPublic becomes private', async () => {
    await seedOldUser('dave', undefined);
    await migrateUserCards(db);
    assert.strictEqual((await cardOf('dave')).visibility, 'private');
  });

  test('keeps other fields, like accentColor', async () => {
    await seedOldUser('erin', true);
    await db.doc('users/erin').update({accentColor: 'blue'});
    await migrateUserCards(db);
    assert.strictEqual((await cardOf('erin')).accentColor, 'blue');
  });

  test('keeps a visibility that is already set', async () => {
    await seedOldUser('frank', undefined);
    await db.doc('users/frank').update({visibility: 'friends'});
    await migrateUserCards(db);
    assert.strictEqual((await cardOf('frank')).visibility, 'friends');
  });

  // ----- username -----

  test('adds the username to a card that already has visibility', async () => {
    await seedOldUser('gina', undefined);
    await db.doc('users/gina').update({visibility: 'public'});
    const count = await migrateUserCards(db);
    assert.strictEqual(count, 1);
    assert.strictEqual((await cardOf('gina')).username, 'gina');
  });

  test('a user with no private/account gets no username', async () => {
    await db.doc('users/hank').set({
      displayName: 'hank',
      avatarId: 'avatar1',
      isPublic: true,
    });
    await migrateUserCards(db);
    const card = await cardOf('hank');
    assert.strictEqual(card.visibility, 'public');
    assert.strictEqual(card.username, undefined);
  });

  test('does not overwrite a username already on the card', async () => {
    await seedOldUser('ivy', true);
    await db.doc('users/ivy').update({username: 'ivy_card'});
    await migrateUserCards(db);
    assert.strictEqual((await cardOf('ivy')).username, 'ivy_card');
  });

  // ----- running it again -----

  test('skips users that are already up to date', async () => {
    await db.doc('users/jack').set({
      displayName: 'jack',
      avatarId: 'avatar1',
      visibility: 'friends',
      username: 'jack',
    });
    assert.strictEqual(await migrateUserCards(db), 0);
  });

  test('running it twice changes nothing the second time', async () => {
    await seedOldUser('alice', true);
    await migrateUserCards(db);
    assert.strictEqual(await migrateUserCards(db), 0);
    assert.strictEqual((await cardOf('alice')).visibility, 'public');
    assert.strictEqual((await cardOf('alice')).username, 'alice');
  });
});
