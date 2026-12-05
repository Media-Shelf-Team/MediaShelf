// Where friends and friend requests are stored, and the one write both
// sendFriendRequest and respondToFriendRequest use to make two users
// friends.
//
//   friendRequests/{fromUid}_{toUid}   {from, to, createdAt}
//   users/{uid}/friends/{friendUid}    {since}
//
// A friendship is stored twice, once under each user, so each of them can
// list their own friends and the rules can check "is the viewer my friend?"
// with a single exists(). Only Cloud Functions write these documents.

const {FieldValue} = require('firebase-admin/firestore');

/**
 * The document for a friend request from one user to another.
 * @param {Firestore} db The Admin SDK database.
 * @param {string} fromUid Who sent the request.
 * @param {string} toUid Who it was sent to.
 * @return {DocumentReference}
 */
function friendRequestRef(db, fromUid, toUid) {
  return db.doc(`friendRequests/${fromUid}_${toUid}`);
}

/**
 * The document that says friendUid is in ownerUid's friends list.
 * @param {Firestore} db The Admin SDK database.
 * @param {string} ownerUid Whose list it is.
 * @param {string} friendUid The friend in that list.
 * @return {DocumentReference}
 */
function friendRef(db, ownerUid, friendUid) {
  return db.doc(`users/${ownerUid}/friends/${friendUid}`);
}

/**
 * Inside a transaction: adds each user to the other's friends list and
 * deletes the pending request from requesterUid to accepterUid.
 * @param {Firestore} db The Admin SDK database.
 * @param {Transaction} tx The running transaction.
 * @param {string} requesterUid Who sent the request.
 * @param {string} accepterUid Who is accepting it.
 */
function makeFriends(db, tx, requesterUid, accepterUid) {
  const since = FieldValue.serverTimestamp();
  tx.set(friendRef(db, requesterUid, accepterUid), {since: since});
  tx.set(friendRef(db, accepterUid, requesterUid), {since: since});
  tx.delete(friendRequestRef(db, requesterUid, accepterUid));
}

module.exports = {friendRequestRef, friendRef, makeFriends};
