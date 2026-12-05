// The friends part of My Shelf:
//   - the Friend Requests card (incoming requests, Accept / Decline), which
//     is hidden when there are none
//   - the Friends card (count, the first FRIENDS_PREVIEW_COUNT friends
//     with what each logged last, "See all friends")
//   - the Friends number in the profile stats
//
// It only runs on the signed-in user's own shelf: on someone else's shelf
// (main-page.html?u=) viewedShelf.js hides the sidebar.
import {listFriends, listIncomingRequests} from '../database/friends.js';
import {listEntries} from '../database/entries.js';
import {getFriendErrorMessage, respondToFriendRequest} from '../functions.js';
import {FRIENDS_PREVIEW_COUNT, MAX_QUERY_LIMIT} from '../constants.js';
import {countText, createStatusLine} from './display.js';
import {
  createFriendActivityRow,
  createRequestRow,
  showPeople,
} from './friendsDisplay.js';
import {viewedShelfReady} from './viewedShelf.js';

const requestsCard = document.getElementById('requests-card');
const requestsBadge = document.getElementById('requests-count');
const requestsList = document.getElementById('requests-list');
const requestsStatus = createStatusLine(
  document.getElementById('requests-status'),
);

const friendsCount = document.getElementById('friends-count');
const friendsList = document.getElementById('friends-preview');
const friendsEmpty = document.getElementById('friends-empty');
const friendsStatus = createStatusLine(
  document.getElementById('friends-status'),
);
const friendsStat = document.getElementById('stat-friends');

/**
 * Shows the friend count in the Friends card and the profile stats.
 * @param {{count: number, capped: boolean}} result
 */
function showFriendCount(result) {
  const text = countText(result);
  friendsCount.textContent = text;
  friendsStat.textContent = text;
}

/**
 * Adds each friend's newest log to them, as `latestLog`: the log, null if
 * they have none, or undefined if it can't be read. Private shelves are
 * skipped (the rules wouldn't allow it). Friends-only shelves are fine:
 * these are all friends.
 * @param {Array<Object>} friends From listFriends().
 * @return {Promise<Array<Object>>}
 */
function addLatestLogs(friends) {
  return Promise.all(
    friends.map(async (friend) => {
      if (friend.visibility === 'private') return friend;
      try {
        const {entries} = await listEntries(friend.uid, {pageSize: 1});
        return {...friend, latestLog: entries[0] || null};
      } catch (error) {
        console.error("My Shelf: could not load a friend's latest log", error);
        return friend;
      }
    }),
  );
}

/**
 * Loads the Friends card and the Friends stat.
 * @param {string} uid The signed-in user's ID.
 */
async function loadFriends(uid) {
  try {
    // The first page is enough: the card shows a few friends, and the count
    // shows "99+" when there's more than one page.
    const {friends, hasMore} = await listFriends(uid);
    showFriendCount({count: friends.length, capped: hasMore});
    const preview = await addLatestLogs(
      friends.slice(0, FRIENDS_PREVIEW_COUNT),
    );
    showPeople(friendsList, friendsEmpty, preview, createFriendActivityRow);
    friendsStatus.clear();
  } catch (error) {
    console.error('My Shelf: could not load friends', error);
    friendsStatus.error("Couldn't load your friends.");
  }
}

/**
 * Accepts or declines a request, then reloads the cards it changes.
 * Errors show in the requests card and are thrown again, so the row's
 * buttons come back on.
 * @param {string} uid The signed-in user's ID.
 * @param {string} fromUid Who sent the request.
 * @param {boolean} accept true to accept, false to decline.
 */
async function answerRequest(uid, fromUid, accept) {
  requestsStatus.clear();
  try {
    await respondToFriendRequest(fromUid, accept);
  } catch (error) {
    requestsStatus.error(getFriendErrorMessage(error));
    throw error;
  }
  await loadRequests(uid);
  if (accept) await loadFriends(uid);
}

/**
 * Loads the Friend Requests card. The card stays hidden when there are no
 * requests.
 * @param {string} uid The signed-in user's ID.
 */
async function loadRequests(uid) {
  let requests;
  try {
    requests = await listIncomingRequests(uid);
  } catch (error) {
    console.error('My Shelf: could not load friend requests', error);
    requestsCard.hidden = true;
    return;
  }

  requestsCard.hidden = requests.length === 0;
  requestsBadge.textContent = countText({
    count: requests.length,
    capped: requests.length >= MAX_QUERY_LIMIT,
  });
  showPeople(requestsList, null, requests, (person) =>
    createRequestRow(person, {
      onAccept: () => answerRequest(uid, person.uid, true),
      onDecline: () => answerRequest(uid, person.uid, false),
    }),
  );
}

viewedShelfReady.then((viewed) => {
  if (!viewed || !viewed.isOwn) return;
  loadRequests(viewed.uid);
  loadFriends(viewed.uid);
});
