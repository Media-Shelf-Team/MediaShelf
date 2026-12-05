// Fills in the profile card on My Shelf: name, username, join date, bio,
// avatar and the shelf stats. On someone else's shelf (main-page.html?u=)
// it shows their profile instead, or says why their shelf can't be seen.
// The header is filled by headerProfile.js.
//
// It waits for viewedShelfReady (viewedShelf.js), so it only starts once
// the guard has confirmed the user and it's known whose shelf this is.
import {signedInUser} from '../auth/signedInPage.js';
import {getBio, getUserCard, getUsername} from '../database/profile.js';
import {countEntries} from '../database/entries.js';
import {avatarSrc, countText} from './display.js';
import {todayLocal} from '../media/validate.js';
import {PROFILE_CHANGED_EVENT, SHELF_CHANGED_EVENT} from '../constants.js';
import {viewedShelfReady} from './viewedShelf.js';

/**
 * Sets the text of every element matching a selector.
 * @param {string} selector CSS selector.
 * @param {string} text The text to show.
 */
function setText(selector, text) {
  document.querySelectorAll(selector).forEach((el) => {
    el.textContent = text;
  });
}

/**
 * "Joined Nov 2026", from when the Auth account was created. (users/{uid}
 * has no createdAt field, and the rules don't allow adding one.)
 * @param {Object} user The signed-in Firebase user.
 * @return {string} '' if the date is missing.
 */
function joinedText(user) {
  const created = new Date(user.metadata.creationTime);
  if (Number.isNaN(created.getTime())) return '';
  const monthAndYear = created.toLocaleDateString(undefined, {
    month: 'short',
    year: 'numeric',
  });
  return `Joined ${monthAndYear}`;
}

/**
 * Shows the bio. On your own shelf an empty bio becomes an "Add a bio"
 * button that opens Edit profile; on someone else's it stays empty.
 * @param {string} bio The user's bio ('' when empty).
 * @param {boolean} isOwn Whether this is the signed-in user's shelf.
 */
function showBio(bio, isOwn) {
  const bioEl = document.querySelector('.profile__bio');
  if (bio || !isOwn) {
    bioEl.textContent = bio;
    return;
  }
  // custAndSettingsModal.js opens Edit profile for any [data-open-settings].
  const prompt = document.createElement('button');
  prompt.type = 'button';
  prompt.className = 'profile__bio-prompt';
  prompt.dataset.openSettings = 'customization';
  prompt.textContent = 'Add a bio';
  bioEl.replaceChildren(prompt);
}

/**
 * Shows a card's name, avatar and @username in the profile.
 * @param {Object} card From getUserCard().
 * @param {?string} username The username to show, if any.
 */
function showCard(card, username) {
  setText('.profile__name', card.displayName);
  setText('.profile__username', username ? `@${username}` : '');
  document.querySelector('.profile__avatar').src = avatarSrc(card.avatarId);
}

/**
 * On someone else's shelf, shows their theme color on the banner and their
 * avatar's ring (see [data-accent] in css/theme.css). The rest of the page
 * keeps the visitor's own color. Not used on your own shelf, so a theme
 * picked in Settings still previews there.
 * @param {string} accentColor One of ACCENT_COLORS.
 */
function showTheirColor(accentColor) {
  document.querySelector('.profile__banner').dataset.accent = accentColor;
  document.querySelector('.profile__avatar').dataset.accent = accentColor;
}

/**
 * Swaps the profile picture for a "?" circle in the theme's colors (see
 * .profile__avatar--unknown in css/friends.css), for a user that doesn't
 * exist. An <img> can't follow the light/dark theme, so it's a <div>.
 */
function showUnknownAvatar() {
  const unknown = document.createElement('div');
  unknown.className = 'profile__avatar profile__avatar--unknown';
  unknown.setAttribute('role', 'img');
  unknown.setAttribute('aria-label', 'Unknown user');
  unknown.textContent = '?';
  document.querySelector('.profile__avatar').replaceWith(unknown);
}

/**
 * Name, avatar and username, for the signed-in user's own profile.
 * @param {string} uid The signed-in user's ID.
 */
async function loadOwnCard(uid) {
  const card = await getUserCard(uid);
  if (!card) return; // the guard already checked, so this shouldn't happen
  // Cards made before usernames were on the card don't have one yet.
  showCard(card, card.username || (await getUsername(uid)));
}

/**
 * The bio (profile/details).
 * @param {string} uid The shelf owner's ID.
 * @param {boolean} isOwn Whether this is the signed-in user's shelf.
 */
async function loadBio(uid, isOwn) {
  showBio(await getBio(uid), isOwn);
}

/**
 * The Logged and This month stats.
 * @param {string} uid The shelf owner's ID.
 */
async function loadStats(uid) {
  // The first day of this month in the user's time zone, e.g. '2026-11-01'.
  const firstOfMonth = `${todayLocal().slice(0, 8)}01`;
  const [logged, thisMonth] = await Promise.all([
    countEntries(uid),
    countEntries(uid, {since: firstOfMonth}),
  ]);
  setText('#stat-logged', countText(logged));
  setText('#stat-this-month', countText(thisMonth));
}

/**
 * Runs a loader, logging any error instead of breaking the page.
 * @param {function(): Promise<*>} load
 * @param {string} name Shown in the error, e.g. 'loadStats'.
 */
function runLoader(load, name) {
  load().catch((error) => {
    console.error(`My Shelf: ${name} failed`, error);
  });
}

/**
 * The signed-in user's own profile, kept current after Settings saves or
 * a log changes.
 * @param {string} uid The signed-in user's ID.
 */
function startOwnShelf(uid) {
  setText('.profile__joined', joinedText(signedInUser));

  // Each part loads on its own, so one failure doesn't blank the others.
  runLoader(() => loadOwnCard(uid), 'loadOwnCard');
  runLoader(() => loadBio(uid, true), 'loadBio');
  runLoader(() => loadStats(uid), 'loadStats');

  // Show the new name, avatar and bio after Settings saves them.
  document.addEventListener(PROFILE_CHANGED_EVENT, () => {
    runLoader(() => loadOwnCard(uid), 'loadOwnCard');
    runLoader(() => loadBio(uid, true), 'loadBio');
  });

  // Keep the stats current after a log is added, edited or deleted.
  document.addEventListener(SHELF_CHANGED_EVENT, () => {
    runLoader(() => loadStats(uid), 'loadStats');
  });
}

/**
 * Someone else's profile: everything they share, or why it's hidden.
 * @param {{uid: string, card: ?Object, canSee: boolean}} viewed
 */
function startOtherShelf({uid, card, canSee}) {
  if (!card) {
    showUnknownAvatar();
    setText('.profile__name', 'User not found');
    setText('.profile__bio', "We couldn't find that user.");
    document.querySelector('.profile__side').hidden = true;
    return;
  }

  showCard(card, card.username);
  showTheirColor(card.accentColor);
  document.title = `MediaShelf | ${card.displayName}'s Shelf`;
  document
    .querySelector('.shelf')
    .setAttribute('aria-label', `${card.displayName}'s shelf`);

  if (!canSee) {
    const who = card.username ? `@${card.username}` : card.displayName;
    setText(
      '.profile__bio',
      card.visibility === 'friends'
        ? `Only ${who}'s friends can see this shelf.`
        : 'This shelf is private.',
    );
    document.querySelector('.profile__side').hidden = true;
    return;
  }

  runLoader(() => loadBio(uid, false), 'loadBio');
  runLoader(() => loadStats(uid), 'loadStats');
}

viewedShelfReady.then((viewed) => {
  if (!viewed) return;
  if (viewed.isOwn) {
    startOwnShelf(viewed.uid);
  } else {
    startOtherShelf(viewed);
  }
});
