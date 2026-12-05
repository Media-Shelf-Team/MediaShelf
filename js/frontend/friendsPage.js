// The Friends page (friends.html):
//   Add a friend   send a request by exact username
//   Requests       incoming (Accept / Decline) and sent (Pending)
//   Your friends   newest first, each with Remove; 100 at a time with
//                  "Load more", and a search box that filters them
//
// Every change goes through a Cloud Function (js/functions.js); afterwards
// the lists it affects are loaded again from Firestore.
import {signedInUserReady} from '../auth/signedInPage.js';
import {
  listFriends,
  listIncomingRequests,
  listSentRequests,
} from '../database/friends.js';
import {
  getFriendErrorMessage,
  removeFriend,
  respondToFriendRequest,
  sendFriendRequest,
} from '../functions.js';
import {checkUsername} from '../media/validate.js';
import {MAX_QUERY_LIMIT} from '../constants.js';
import {countText, createStatusLine} from './display.js';
import {
  createFriendRow,
  createRequestRow,
  createSentRow,
  showPeople,
} from './friendsDisplay.js';
import {confirmAction} from './confirmDialog.js';

const addForm = document.getElementById('add-friend-form');
const usernameInput = document.getElementById('add-friend-username');
const addStatus = createStatusLine(document.getElementById('add-status'));

const incomingCount = document.getElementById('incoming-count');
const incomingList = document.getElementById('incoming-list');
const incomingEmpty = document.getElementById('incoming-empty');
const sentList = document.getElementById('sent-list');
const sentEmpty = document.getElementById('sent-empty');
const requestsStatus = createStatusLine(
  document.getElementById('requests-status'),
);

const friendsCount = document.getElementById('all-friends-count');
const friendsList = document.getElementById('all-friends-list');
const friendsEmpty = document.getElementById('all-friends-empty');
const loadMoreButton = document.getElementById('friends-load-more');
const searchInput = document.getElementById('friends-search');
const noMatch = document.getElementById('friends-no-match');
const friendsStatus = createStatusLine(
  document.getElementById('all-friends-status'),
);

// Set once the guard confirms the user.
let uid = null;

// Friends paging: every friend loaded so far, and where the next page
// starts (null when there are no more pages).
let loadedFriends = [];
let nextPageAfter = null;
// Set while loadAllFriends() runs, so fast typing doesn't start it twice.
let loadingAll = null;

// ---------------------------------------------------------------------------
// Loading the lists
// ---------------------------------------------------------------------------

/**
 * Loads incoming requests, with Accept and Decline on each, and the red
 * count next to "Friend requests" (hidden when there are none).
 */
async function loadIncoming() {
  const requests = await listIncomingRequests(uid);
  incomingCount.hidden = requests.length === 0;
  incomingCount.textContent = countText({
    count: requests.length,
    capped: requests.length >= MAX_QUERY_LIMIT,
  });
  showPeople(incomingList, incomingEmpty, requests, (person) =>
    createRequestRow(person, {
      onAccept: () => answerRequest(person.uid, true),
      onDecline: () => answerRequest(person.uid, false),
    }),
  );
}

/** Loads requests the user sent that are still waiting. */
async function loadSent() {
  const requests = await listSentRequests(uid);
  showPeople(sentList, sentEmpty, requests, createSentRow);
}

/** Loads both request lists. */
async function loadRequests() {
  try {
    await Promise.all([loadIncoming(), loadSent()]);
  } catch (error) {
    console.error('Friends: could not load requests', error);
    requestsStatus.error("Couldn't load your friend requests.");
  }
}

/**
 * The search box's text, cleaned up for matching ('' when empty).
 * @return {string}
 */
function searchText() {
  return searchInput.value.trim().toLowerCase();
}

/**
 * True if the friend's display name or username contains the text.
 * @param {Object} person A friend.
 * @param {string} text Lowercase search text.
 * @return {boolean}
 */
function matchesSearch(person, text) {
  const name = person.displayName.toLowerCase();
  const username = (person.username || '').toLowerCase();
  return name.includes(text) || username.includes(text);
}

/**
 * Shows the friends loaded so far (only the ones matching the search, if
 * there is one), with Remove on each, and the count. The count shows "99+"
 * while there may be more to load.
 */
function showFriends() {
  friendsCount.textContent = countText({
    count: loadedFriends.length,
    capped: nextPageAfter !== null,
  });

  const text = searchText();
  const friends = text
    ? loadedFriends.filter((person) => matchesSearch(person, text))
    : loadedFriends;
  showPeople(friendsList, null, friends, (person) =>
    createFriendRow(person, () => confirmAndRemove(person)),
  );

  friendsEmpty.hidden = loadedFriends.length > 0;
  noMatch.hidden = !(loadedFriends.length > 0 && friends.length === 0);
  noMatch.textContent = `No friends match "${searchInput.value.trim()}".`;
  // While searching, every friend is already loaded (see the search box).
  loadMoreButton.hidden = nextPageAfter === null || text !== '';
}

/**
 * Loads one page of friends and adds it to the list.
 * @param {boolean} fromStart true to start over at the first page (after
 *     a friend is added or removed), false for the next page.
 * @return {Promise<boolean>} false if the page couldn't be loaded.
 */
async function loadFriends(fromStart) {
  try {
    const page = await listFriends(uid, {
      after: fromStart ? null : nextPageAfter,
    });
    loadedFriends = fromStart
      ? page.friends
      : loadedFriends.concat(page.friends);
    nextPageAfter = page.hasMore ? page.lastDoc : null;
    showFriends();
    friendsStatus.clear();
    return true;
  } catch (error) {
    console.error('Friends: could not load friends', error);
    friendsStatus.error("Couldn't load your friends.");
    return false;
  }
}

/**
 * Loads every page that isn't loaded yet, so a search covers all friends.
 * Stops early if a page fails to load. Calls made while it's already
 * running wait for that run instead of starting another.
 * @return {Promise<void>}
 */
function loadAllFriends() {
  if (!loadingAll) {
    loadingAll = (async () => {
      while (nextPageAfter !== null) {
        const loaded = await loadFriends(false);
        if (!loaded) break;
      }
      loadingAll = null;
    })();
  }
  return loadingAll;
}

/**
 * Loads the friends list again from the start (after a friend is added or
 * removed). If a search is going, the rest is loaded too, so it still
 * covers everyone.
 */
async function reloadFriends() {
  await loadFriends(true);
  if (searchText() !== '') await loadAllFriends();
}

// Searching filters in the browser (Firestore can't search text), so the
// first time the user types, the rest of their friends are loaded.
searchInput.addEventListener('input', async () => {
  if (searchText() !== '' && nextPageAfter !== null) {
    friendsStatus.loading('Loading all your friends…');
    await loadAllFriends();
  }
  showFriends();
});

loadMoreButton.addEventListener('click', async () => {
  loadMoreButton.disabled = true;
  await loadFriends(false);
  loadMoreButton.disabled = false;
});

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Accepts or declines a request, then reloads the lists it changes.
 * Errors are shown and thrown again, so the row's buttons come back on.
 * @param {string} fromUid Who sent the request.
 * @param {boolean} accept true to accept, false to decline.
 */
async function answerRequest(fromUid, accept) {
  requestsStatus.clear();
  try {
    await respondToFriendRequest(fromUid, accept);
  } catch (error) {
    requestsStatus.error(getFriendErrorMessage(error));
    throw error;
  }
  await loadRequests();
  if (accept) await reloadFriends();
}

/**
 * Asks "Remove friend?" and, if confirmed, removes them. Cancelling or
 * failing throws, so the Remove button comes back on.
 * @param {Object} person The friend.
 */
async function confirmAndRemove(person) {
  const confirmed = await confirmAction({
    title: 'Remove friend?',
    message:
      `${person.displayName} will be removed from your friends, and you ` +
      'from theirs. You can send them a new request later.',
    confirmLabel: 'Remove',
  });
  if (!confirmed) throw new Error('Remove cancelled');

  friendsStatus.clear();
  try {
    await removeFriend(person.uid);
  } catch (error) {
    friendsStatus.error(getFriendErrorMessage(error));
    throw error;
  }
  await reloadFriends();
}

addForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!uid) return;

  // Usernames are saved in lowercase, so match that.
  const username = usernameInput.value.trim().toLowerCase();
  const problem = checkUsername(username);
  if (problem) {
    addStatus.error(problem);
    return;
  }

  const submit = addForm.querySelector('[type="submit"]');
  submit.disabled = true;
  addStatus.loading('Sending…');
  try {
    const {status} = await sendFriendRequest(username);
    usernameInput.value = '';
    if (status === 'accepted') {
      addStatus.success(`They had already asked you, so you're now friends.`);
      await Promise.all([loadRequests(), reloadFriends()]);
    } else {
      addStatus.success(`Friend request sent to @${username}.`);
      await loadRequests();
    }
  } catch (error) {
    addStatus.error(getFriendErrorMessage(error));
  } finally {
    submit.disabled = false;
  }
});

signedInUserReady.then((user) => {
  if (!user) return;
  uid = user.uid;
  loadRequests();
  loadFriends(true);
});
