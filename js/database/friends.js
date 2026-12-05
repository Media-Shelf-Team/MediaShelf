// Reads the signed-in user's friends and friend requests:
//   users/{uid}/friends/{friendUid}     {since}
//   friendRequests/{fromUid}_{toUid}    {from, to, createdAt}
//
// The browser only reads these. Sending, accepting, declining and removing
// go through the Cloud Functions in js/functions.js.
//
// Each function returns "people": the other user's public card plus their
// uid, so the page can show their avatar, name and @username.
//
// Rules to keep in mind (firestore.rules): every query needs limit() of 100
// or less, and request queries must filter on `from` or `to` being the
// signed-in user. So each request list holds at most 100 people, and the
// friends list is read in pages of up to 100 ("Load more").
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
} from 'https://www.gstatic.com/firebasejs/13.0.0/firebase-firestore.js';
import {db} from '../firebase-config.js';
import {MAX_QUERY_LIMIT} from '../constants.js';
import {getUserCard} from './profile.js';

/**
 * Looks up the public card of each user. Users without a card (an account
 * that was just deleted) are left out.
 * @param {Array<{uid: string}>} people Objects with at least a uid.
 * @return {Promise<Array<Object>>} Each object plus its card's fields
 *     (displayName, username, avatarId...).
 */
async function addCards(people) {
  const cards = await Promise.all(people.map((p) => getUserCard(p.uid)));
  const found = [];
  people.forEach((person, i) => {
    if (cards[i]) found.push({...person, ...cards[i]});
  });
  return found;
}

/**
 * One page of the signed-in user's friends, newest friends first. (Names
 * aren't stored in the friends list, so it can't be sorted by name across
 * pages.)
 * @param {string} uid The signed-in user's ID.
 * @param {{after: (?Object|undefined)}=} options
 *     after  the lastDoc from the previous page, to get the next page.
 * @return {Promise<{friends: Array<{uid: string, displayName: string,
 *     username: ?string, avatarId: string}>, lastDoc: ?Object,
 *     hasMore: boolean}>} hasMore is true when the page came back full, so
 *     there may be another page.
 */
export async function listFriends(uid, {after} = {}) {
  const constraints = [orderBy('since', 'desc')];
  if (after) constraints.push(startAfter(after));
  constraints.push(limit(MAX_QUERY_LIMIT));

  const friendsRef = collection(db, 'users', uid, 'friends');
  const snap = await getDocs(query(friendsRef, ...constraints));

  return {
    friends: await addCards(snap.docs.map((d) => ({uid: d.id}))),
    lastDoc: snap.docs[snap.docs.length - 1] || null,
    hasMore: snap.docs.length === MAX_QUERY_LIMIT,
  };
}

/**
 * Friend requests involving the signed-in user, newest first.
 * @param {string} uid The signed-in user's ID.
 * @param {string} myField 'to' for requests sent to them, 'from' for
 *     requests they sent.
 * @return {Promise<Array<Object>>} The other user's card, with uid and
 *     sentAt (a Date, or null if the server hasn't set it yet).
 */
async function listRequests(uid, myField) {
  const otherField = myField === 'to' ? 'from' : 'to';
  const requestsRef = collection(db, 'friendRequests');
  const snap = await getDocs(
    query(requestsRef, where(myField, '==', uid), limit(MAX_QUERY_LIMIT)),
  );

  const requests = snap.docs.map((d) => {
    const data = d.data();
    return {
      uid: data[otherField],
      sentAt: data.createdAt ? data.createdAt.toDate() : null,
    };
  });
  // Sorted here instead of with orderBy(), which would need another index.
  requests.sort((a, b) => (b.sentAt || 0) - (a.sentAt || 0));

  return addCards(requests);
}

/**
 * Friend requests other users sent to the signed-in user, newest first.
 * @param {string} uid The signed-in user's ID.
 * @return {Promise<Array<Object>>} See listRequests().
 */
export function listIncomingRequests(uid) {
  return listRequests(uid, 'to');
}

/**
 * Friend requests the signed-in user sent that are still waiting, newest
 * first.
 * @param {string} uid The signed-in user's ID.
 * @return {Promise<Array<Object>>} See listRequests().
 */
export function listSentRequests(uid) {
  return listRequests(uid, 'from');
}

/**
 * True if otherUid is in the signed-in user's friends list.
 * @param {string} uid The signed-in user's ID.
 * @param {string} otherUid The other user's ID.
 * @return {Promise<boolean>}
 */
export async function isFriend(uid, otherUid) {
  const snap = await getDoc(doc(db, 'users', uid, 'friends', otherUid));
  return snap.exists();
}
