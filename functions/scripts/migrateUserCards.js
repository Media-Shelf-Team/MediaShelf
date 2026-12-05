// One-off migration for the user cards (users/{uid}), for the friends
// feature:
//   1. isPublic (true/false) becomes visibility ('public' / 'private').
//   2. The username is copied from users/{uid}/private/account onto the
//      card, so other users can see it.
//
// Run it once, right after deploying the rules and functions that use
// visibility. Until it runs, users who still have isPublic are treated as
// private and can't save their profile, because the new rules don't allow
// the isPublic field.
//
// Run against the emulator (safe to try first):
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
//     node functions/scripts/migrateUserCards.js demo-mediashelf
//
// Run against the live project (needs `gcloud auth application-default
// login` with access to the project):
//   node functions/scripts/migrateUserCards.js media-shelf-d46e7
//
// Running it twice is safe: fields that are already there are left alone.

const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');

// Firestore allows at most 500 writes in one batch.
const BATCH_SIZE = 500;

/**
 * The visibility a user should get, from their old isPublic value.
 * @param {*} isPublic The old field (missing counts as private).
 * @return {string} 'public' or 'private'.
 */
function visibilityFromIsPublic(isPublic) {
  return isPublic === true ? 'public' : 'private';
}

/**
 * The changes one user's card needs, or null if it needs none.
 * @param {Firestore} db The Admin SDK database.
 * @param {DocumentSnapshot} userDoc The users/{uid} document.
 * @return {Promise<?Object>} Fields to update.
 */
async function changesFor(db, userDoc) {
  const card = userDoc.data();
  const changes = {};

  if (card.visibility === undefined) {
    changes.visibility = visibilityFromIsPublic(card.isPublic);
    changes.isPublic = FieldValue.delete();
  }

  if (card.username === undefined) {
    const account = await db.doc(`users/${userDoc.id}/private/account`).get();
    // A user whose account document is missing keeps a card without one.
    if (account.exists && account.data().username) {
      changes.username = account.data().username;
    }
  }

  return Object.keys(changes).length > 0 ? changes : null;
}

/**
 * Brings every user card up to date (see the top of this file).
 * @param {Firestore} db The Admin SDK database.
 * @return {Promise<number>} How many users were changed.
 */
async function migrateUserCards(db) {
  const users = await db.collection('users').get();

  const updates = [];
  for (const userDoc of users.docs) {
    const changes = await changesFor(db, userDoc);
    if (changes) updates.push({ref: userDoc.ref, changes: changes});
  }

  for (let start = 0; start < updates.length; start += BATCH_SIZE) {
    const batch = db.batch();
    for (const update of updates.slice(start, start + BATCH_SIZE)) {
      batch.update(update.ref, update.changes);
    }
    await batch.commit();
  }

  return updates.length;
}

/**
 * Runs the migration on the project named on the command line.
 */
async function main() {
  const projectId = process.argv[2];
  if (!projectId) {
    console.error('Usage: node migrateUserCards.js <projectId>');
    process.exitCode = 1;
    return;
  }

  initializeApp({projectId: projectId});
  const where = process.env.FIRESTORE_EMULATOR_HOST ? 'emulator' : 'LIVE';
  console.log(`Migrating ${projectId} (${where})...`);

  const count = await migrateUserCards(getFirestore());
  console.log(`Done: ${count} user(s) migrated.`);
}

// Only run when started from the command line, not when a test requires it.
if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

module.exports = {migrateUserCards};
