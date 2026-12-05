// Whose shelf main-page.html is showing:
//   main-page.html            the signed-in user's own shelf
//   main-page.html?u=<uid>    someone else's shelf (a friend, or anyone
//                             with a public shelf), read-only
//
// On someone else's shelf this hides the parts that only make sense on
// your own: + Log Media, Edit profile and Settings buttons, the Friends
// stat, and the Friend requests and Friends cards. Their sidebar keeps
// Favorites and Shelf breakdown (shelfSidebar.js). If you aren't allowed
// to see their logs (private, or friends only and you're not a friend),
// the shelf and sidebar stay hidden; shelfData.js shows why.
//
// The other My Shelf scripts wait for viewedShelfReady instead of
// signedInUserReady.
import {signedInUserReady} from '../auth/signedInPage.js';
import {getUserCard} from '../database/profile.js';
import {isFriend} from '../database/friends.js';
import {HOME_PAGE} from '../constants.js';

// Firebase user IDs are letters and digits. Anything else in ?u= can't be a
// real user, and could break the document path.
const UID_PATTERN = /^[A-Za-z0-9]{1,128}$/;

// The ?u= in the address, or null on the plain My Shelf page.
const requestedUid = new URLSearchParams(location.search).get('u');

/**
 * Whether the signed-in user may see the owner's bio and logs. Same check
 * as canReadGated in firestore.rules, done first so the page never asks
 * for something the rules would refuse.
 * @param {string} myUid The signed-in user's ID.
 * @param {string} ownerUid The shelf owner's ID.
 * @param {Object} card The owner's card.
 * @return {Promise<boolean>}
 */
async function canSeeShelf(myUid, ownerUid, card) {
  if (card.visibility === 'public') return true;
  if (card.visibility === 'friends') return isFriend(myUid, ownerUid);
  return false;
}

/**
 * Hides the parts of My Shelf that are only for the owner, and points the
 * "My Shelf" nav link back at the signed-in user's own shelf. The whole
 * sidebar starts hidden too; showSidebar() brings it back once it's known
 * their shelf can be seen.
 */
function hideOwnerParts() {
  const ownerOnly = [
    '.site-header [data-open-log]',
    '.profile__actions',
    '#requests-card',
    '#friends-card',
  ];
  document.querySelectorAll(ownerOnly.join(', ')).forEach((el) => {
    el.hidden = true;
  });
  document.getElementById('stat-friends').closest('li').hidden = true;

  const myShelfLink = document.querySelector('.site-nav__link[href="#"]');
  myShelfLink.href = HOME_PAGE;
  myShelfLink.removeAttribute('aria-current');

  setSidebarShown(false);
}

/**
 * Shows or hides the sidebar. Hidden, the shelf uses the full width
 * (data-sidebar="none" in css/friends.css).
 * @param {boolean} shown
 */
function setSidebarShown(shown) {
  document.querySelector('.sidebar').hidden = !shown;
  if (shown) {
    delete document.body.dataset.sidebar;
  } else {
    document.body.dataset.sidebar = 'none';
  }
}

/**
 * Works out whose shelf this is.
 * @param {Object} user The signed-in Firebase user.
 * @return {Promise<Object>} See viewedShelfReady.
 */
async function findViewedShelf(user) {
  if (!requestedUid) {
    return {uid: user.uid, isOwn: true, card: null, canSee: true};
  }
  // A link to your own shelf: show the normal My Shelf page instead.
  if (requestedUid === user.uid) {
    location.replace(HOME_PAGE);
    return null;
  }

  let card = null;
  let canSee = false;
  try {
    if (UID_PATTERN.test(requestedUid)) card = await getUserCard(requestedUid);
    if (card) canSee = await canSeeShelf(user.uid, requestedUid, card);
  } catch (error) {
    // Show it like a missing user rather than a half-loaded page.
    console.error('Could not load that shelf', error);
    card = null;
  }
  if (canSee) {
    setSidebarShown(true);
  } else {
    document.querySelector('.shelf').hidden = true;
  }
  return {uid: requestedUid, isOwn: false, card, canSee};
}

// On someone else's shelf, hide the owner-only parts right away, before
// the page is shown, so they never flash on screen.
if (requestedUid) hideOwnerParts();

/**
 * Resolves once the page guard has confirmed the user, with whose shelf
 * this is, or null if the visitor is being sent somewhere else:
 *   uid     the shelf owner's ID
 *   isOwn   true on the signed-in user's own shelf
 *   card    the owner's card on someone else's shelf (null if that user
 *           doesn't exist); null on your own shelf (shelfData.js loads it)
 *   canSee  whether their bio, stats and logs can be shown
 * @type {Promise<?{uid: string, isOwn: boolean, card: ?Object,
 *     canSee: boolean}>}
 */
export const viewedShelfReady = signedInUserReady.then((user) =>
  user ? findViewedShelf(user) : null,
);
