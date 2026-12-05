// Reads and writes the signed-in user's profile documents:
//   users/{uid}                  {displayName, avatarId, visibility, accentColor?, username?}  any signed-in user can read
//   users/{uid}/profile/details  {bio}                              owner, or others per visibility
//   users/{uid}/private/account  {username}                         owner only
//
// These documents are created by the createUserProfile Cloud Function, so
// this file only reads and updates them. Check values with
// js/media/validate.js before calling the update functions: firestore.rules
// rejects anything invalid with "Missing or insufficient permissions".
import {
  doc,
  getDoc,
  updateDoc,
} from 'https://www.gstatic.com/firebasejs/13.0.0/firebase-firestore.js';
import {db} from '../firebase-config.js';
import {DEFAULT_ACCENT_COLOR} from '../constants.js';

// The fields of users/{uid} the owner may change (firestore.rules uses
// hasOnly). accentColor is optional: no field means DEFAULT_ACCENT_COLOR
// (red). username is also on the card but only the server sets it.
const USER_CARD_FIELDS = [
  'displayName',
  'avatarId',
  'visibility',
  'accentColor',
];

/**
 * Copies only the allowed keys that are set, so a stray field can't make
 * the rules reject the whole update.
 * @param {Object} values The values passed in.
 * @param {string[]} allowed The keys to keep.
 * @return {Object}
 */
function pickDefined(values, allowed) {
  const picked = {};
  for (const key of allowed) {
    if (values[key] !== undefined) picked[key] = values[key];
  }
  return picked;
}

/**
 * A user's public card: the name, username, avatar, privacy setting and
 * theme color of their shelf.
 * @param {string} uid The user's ID.
 * @return {Promise<?{displayName: string, avatarId: string,
 *     visibility: string, accentColor: string, username: ?string}>} null
 *     if the user has no profile. accentColor is DEFAULT_ACCENT_COLOR if
 *     they never picked one. username is null on cards made before it was
 *     added to the card.
 */
export async function getUserCard(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  const {displayName, avatarId, visibility} = snap.data();
  const accentColor = snap.data().accentColor || DEFAULT_ACCENT_COLOR;
  const username = snap.data().username || null;
  return {displayName, avatarId, visibility, accentColor, username};
}

/**
 * A user's bio. Other users can only read it when the profile is public,
 * or friends only and they're a friend; otherwise this rejects with a
 * permission-denied error.
 * @param {string} uid The user's ID.
 * @return {Promise<string>} '' if there's no bio.
 */
export async function getBio(uid) {
  const snap = await getDoc(doc(db, 'users', uid, 'profile', 'details'));
  return (snap.exists() && snap.data().bio) || '';
}

/**
 * The signed-in user's own username. Only the owner can read it.
 * @param {string} uid The signed-in user's ID.
 * @return {Promise<?string>} null if it's missing.
 */
export async function getUsername(uid) {
  const snap = await getDoc(doc(db, 'users', uid, 'private', 'account'));
  return snap.exists() ? snap.data().username : null;
}

/**
 * Changes any of displayName, avatarId, visibility and accentColor. Fields
 * left out keep their current value; any other field is ignored.
 * @param {string} uid The signed-in user's ID.
 * @param {{displayName: (string|undefined), avatarId: (string|undefined),
 *     visibility: (string|undefined), accentColor: (string|undefined)}}
 *     changes The new values.
 * @return {Promise<void>}
 */
export function updateUserCard(uid, changes) {
  const fields = pickDefined(changes, USER_CARD_FIELDS);
  return updateDoc(doc(db, 'users', uid), fields);
}

/**
 * Replaces the signed-in user's bio ('' clears it).
 * @param {string} uid The signed-in user's ID.
 * @param {string} bio Up to MAX_BIO_LENGTH characters.
 * @return {Promise<void>}
 */
export function updateBio(uid, bio) {
  return updateDoc(doc(db, 'users', uid, 'profile', 'details'), {bio});
}
