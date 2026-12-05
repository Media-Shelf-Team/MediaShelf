// Tests for the one-off isPublic -> visibility migration script.
const {describe, test, beforeEach} = require('node:test');
const assert = require('node:assert/strict');
const {db, clearFirestore} = require('./helpers.js');
const {migrateVisibility} = require('../scripts/migrateVisibility.js');

/**
 * Creates an old-style user card, from before visibility existed.
 * @param {string} uid The user's ID.
 * @param {?boolean} isPublic The old field, or undefined to leave it out.
 * @return {Promise<void>}
 */
async function seedOldUser(uid, isPublic) {
  const card = {displayName: uid, avatarId: 'avatar1'};
  if (isPublic !== undefined) card.isPublic = isPublic;
  await db.doc(`users/${uid}`).set(card);
}

/**
 * The user's card as stored now.
 * @param {string} uid The user's ID.
 * @return {Promise<Object>}
 */
async function cardOf(uid) {
  return (await db.doc(`users/${uid}`).get()).data();
}

describe('migrateVisibility', () => {
  beforeEach(clearFirestore);

  test('turns isPublic into visibility and removes isPublic', async () => {
    await seedOldUser('alice', true);
    await seedOldUser('carol', false);

    const count = await migrateVisibility(db);
    assert.strictEqual(count, 2);

    assert.deepStrictEqual(await cardOf('alice'), {
      displayName: 'alice',
      avatarId: 'avatar1',
      visibility: 'public',
    });
    assert.deepStrictEqual(await cardOf('carol'), {
      displayName: 'carol',
      avatarId: 'avatar1',
      visibility: 'private',
    });
  });

  test('a user with no isPublic becomes private', async () => {
    await seedOldUser('dave', undefined);
    await migrateVisibility(db);
    assert.strictEqual((await cardOf('dave')).visibility, 'private');
  });

  test('keeps other fields, like accentColor', async () => {
    await db.doc('users/erin').set({
      displayName: 'erin',
      avatarId: 'avatar2',
      isPublic: true,
      accentColor: 'blue',
    });
    await migrateVisibility(db);
    assert.strictEqual((await cardOf('erin')).accentColor, 'blue');
  });

  test('skips users who already have visibility', async () => {
    await db.doc('users/frank').set({
      displayName: 'frank',
      avatarId: 'avatar1',
      visibility: 'friends',
    });
    const count = await migrateVisibility(db);
    assert.strictEqual(count, 0);
    assert.strictEqual((await cardOf('frank')).visibility, 'friends');
  });

  test('running it twice changes nothing the second time', async () => {
    await seedOldUser('alice', true);
    await migrateVisibility(db);
    assert.strictEqual(await migrateVisibility(db), 0);
    assert.strictEqual((await cardOf('alice')).visibility, 'public');
  });
});
