// Browser wrappers for the callable Cloud Functions in functions/index.js.
// Each one returns the function's result data and rethrows its error; use
// getFunctionErrorReason() and the message helpers below to show it.
import {httpsCallable} from 'https://www.gstatic.com/firebasejs/13.0.0/firebase-functions.js';
import {functions} from './firebase-config.js';

const createUserProfileCallable = httpsCallable(functions, 'createUserProfile');
const searchMediaCallable = httpsCallable(functions, 'searchMedia');
const addMediaEntryCallable = httpsCallable(functions, 'addMediaEntry');
const sendFriendRequestCallable = httpsCallable(functions, 'sendFriendRequest');
const respondToFriendRequestCallable = httpsCallable(
  functions,
  'respondToFriendRequest',
);
const removeFriendCallable = httpsCallable(functions, 'removeFriend');

// ---------------------------------------------------------------------------
// Calls
// ---------------------------------------------------------------------------

/**
 * Creates the signed-in user's profile with the createUserProfile Cloud
 * Function: reserves the username and creates users/{uid}, its
 * profile/details and private/account documents.
 * @param {string} username Lowercase username, 3-30 characters.
 * @param {string} avatarId One of AVATAR_IDS in constants.js.
 * @return {Promise<{username: string}>} The username that was reserved.
 */
export async function createUserProfile(username, avatarId) {
  const result = await createUserProfileCallable({username, avatarId});
  return result.data;
}

/**
 * Searches one category by title, one page (up to 20 results) at a time.
 * @param {string} category One of CATEGORIES.
 * @param {string} query The search text, 1-100 characters.
 * @param {number=} page Which page, 1 to 5 ("Load more" asks for the next).
 * @return {Promise<{results: Array<{externalId: string, title: string,
 *     creator: ?string, year: ?number, coverImageUrl: ?string}>,
 *     hasMore: boolean}>}
 *     An empty list on page 1 means nothing was found. creator is null for
 *     movies and shows until the title is added. hasMore says whether
 *     another page may have more.
 */
export async function searchMedia(category, query, page = 1) {
  const result = await searchMediaCallable({category, query, page});
  return {results: result.data.results, hasMore: result.data.hasMore};
}

/**
 * Adds a search result to the signed-in user's shelf. The title, creator
 * and cover are filled in by the server.
 * @param {{category: string, externalId: string, status: string,
 *     rating: (?number|undefined), date: (string|undefined),
 *     notes: (string|undefined)}} entry
 *     rating  1-5, or null/left out for "not rated".
 *     date    'YYYY-MM-DD'; left out = today's UTC date, so pass the
 *             user's local date (todayLocal() in js/media/validate.js).
 *     notes   up to 500 characters; left out = ''.
 * @return {Promise<Object>} The new log: {id, category, source, externalId,
 *     title, creator, coverImageUrl, status, rating, date, notes}.
 */
export async function addMediaEntry(entry) {
  // Send only the fields the function accepts; it rejects extra keys.
  const {category, externalId, status, rating, date, notes} = entry;
  const data = {category, externalId, status};
  if (rating !== undefined) data.rating = rating;
  if (date !== undefined) data.date = date;
  if (notes !== undefined) data.notes = notes;
  const result = await addMediaEntryCallable(data);
  return result.data;
}

/**
 * Asks another user, by their exact username, to be friends. If they had
 * already asked the signed-in user, the two become friends right away.
 * @param {string} username Lowercase username, 3-30 characters.
 * @return {Promise<{status: string}>} status is 'sent' (waiting for them)
 *     or 'accepted' (now friends).
 */
export async function sendFriendRequest(username) {
  const result = await sendFriendRequestCallable({username});
  return result.data;
}

/**
 * Accepts or declines a friend request sent to the signed-in user.
 * @param {string} fromUid Who sent the request.
 * @param {boolean} accept true to accept, false to decline.
 * @return {Promise<{status: string}>} 'accepted' or 'declined'.
 */
export async function respondToFriendRequest(fromUid, accept) {
  const result = await respondToFriendRequestCallable({fromUid, accept});
  return result.data;
}

/**
 * Ends a friendship, for both users.
 * @param {string} friendUid The friend to remove.
 * @return {Promise<void>}
 */
export async function removeFriend(friendUid) {
  await removeFriendCallable({friendUid});
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * The machine-readable reason a Cloud Function sent with its error, such as
 * 'username-taken' or 'already-in-collection', or null if there isn't one.
 * @param {Object} error The error thrown by a callable function.
 * @return {?string}
 */
export function getFunctionErrorReason(error) {
  return (error && error.details && error.details.reason) || null;
}

// Messages for searchMedia / addMediaEntry errors, by details.reason first,
// then by code. Anything not listed gets GENERIC_MEDIA_ERROR.
const MEDIA_ERROR_BY_REASON = {
  'already-in-collection': 'Already in your collection.',
  'search-again': 'That result has expired. Please search again.',
  'no-profile': 'Please finish setting up your profile first.',
};
const MEDIA_ERROR_BY_CODE = {
  'functions/resource-exhausted': 'Too many requests. Try again shortly.',
  'functions/unavailable':
    "Search isn't available right now. Please try again later.",
  'functions/unauthenticated': 'Please sign in again.',
};
const GENERIC_MEDIA_ERROR = 'Something went wrong. Please try again.';

/**
 * A user-friendly message for a searchMedia or addMediaEntry error.
 * invalid-argument errors show the server's own message (e.g. "Notes must
 * be 500 characters or fewer."), which validate.js should normally catch
 * first.
 * @param {Object} error The error thrown by searchMedia or addMediaEntry.
 * @return {string}
 */
export function getMediaErrorMessage(error) {
  const reason = getFunctionErrorReason(error);
  if (reason && MEDIA_ERROR_BY_REASON[reason]) {
    return MEDIA_ERROR_BY_REASON[reason];
  }
  const code = error && error.code;
  if (code === 'functions/invalid-argument' && error.message) {
    return error.message;
  }
  return MEDIA_ERROR_BY_CODE[code] || GENERIC_MEDIA_ERROR;
}

// Messages for the friend functions' errors, by details.reason. Anything
// not listed gets GENERIC_FRIEND_ERROR.
const FRIEND_ERROR_BY_REASON = {
  'user-not-found': 'No user has that username.',
  'self-request': "You can't send a friend request to yourself.",
  'already-friends': "You're already friends.",
  'already-sent': 'You already sent them a friend request.',
  'request-not-found': 'That friend request no longer exists.',
  'no-profile': 'Please finish setting up your profile first.',
};
const GENERIC_FRIEND_ERROR = 'Something went wrong. Please try again.';

/**
 * A user-friendly message for a sendFriendRequest, respondToFriendRequest
 * or removeFriend error.
 * @param {Object} error The error thrown by one of those functions.
 * @return {string}
 */
export function getFriendErrorMessage(error) {
  const reason = getFunctionErrorReason(error);
  if (reason && FRIEND_ERROR_BY_REASON[reason]) {
    return FRIEND_ERROR_BY_REASON[reason];
  }
  if (error && error.code === 'functions/unauthenticated') {
    return 'Please sign in again.';
  }
  return GENERIC_FRIEND_ERROR;
}
