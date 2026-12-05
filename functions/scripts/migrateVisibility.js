// One-off migration: users/{uid}.isPublic (true/false) becomes
// users/{uid}.visibility ('public' / 'private').
//
// Run it once, right after deploying the rules and functions that use
// visibility. Until it runs, users who still have isPublic are treated as
// private and can't save their profile, because the new rules don't allow
// the isPublic field.
//
// Run against the emulator (safe to try first):
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
//     node functions/scripts/migrateVisibility.js demo-mediashelf
//
// Run against the live project (needs `gcloud auth application-default
// login` with access to the project):
//   node functions/scripts/migrateVisibility.js media-shelf-d46e7
//
// Running it twice is safe: users that already have visibility are skipped.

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
 * Gives every user without visibility one, from isPublic, and deletes
 * isPublic.
 * @param {Firestore} db The Admin SDK database.
 * @return {Promise<number>} How many users were changed.
 */
async function migrateVisibility(db) {
  const users = await db.collection('users').get();
  const toMigrate = users.docs.filter((userDoc) => {
    return userDoc.data().visibility === undefined;
  });

  for (let start = 0; start < toMigrate.length; start += BATCH_SIZE) {
    const batch = db.batch();
    for (const userDoc of toMigrate.slice(start, start + BATCH_SIZE)) {
      batch.update(userDoc.ref, {
        visibility: visibilityFromIsPublic(userDoc.data().isPublic),
        isPublic: FieldValue.delete(),
      });
    }
    await batch.commit();
  }

  return toMigrate.length;
}

/**
 * Runs the migration on the project named on the command line.
 */
async function main() {
  const projectId = process.argv[2];
  if (!projectId) {
    console.error('Usage: node migrateVisibility.js <projectId>');
    process.exitCode = 1;
    return;
  }

  initializeApp({projectId: projectId});
  const where = process.env.FIRESTORE_EMULATOR_HOST ? 'emulator' : 'LIVE';
  console.log(`Migrating ${projectId} (${where})...`);

  const count = await migrateVisibility(getFirestore());
  console.log(`Done: ${count} user(s) migrated.`);
}

// Only run when started from the command line, not when a test requires it.
if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

module.exports = {migrateVisibility};
