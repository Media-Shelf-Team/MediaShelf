// Fills in the header on signed-in pages (My Shelf and Friends): the avatar
// button, and the name and @username in the avatar menu. Also applies the
// signed-in user's theme color. The header is always about the signed-in
// user, even on a friend's shelf.
//
// It waits for signedInUserReady from the page guard, and fills the header
// in again when Settings saves a new name or avatar.
import {signedInUserReady} from '../auth/signedInPage.js';
import {getUserCard, getUsername} from '../database/profile.js';
import {PROFILE_CHANGED_EVENT} from '../constants.js';
import {avatarSrc} from './display.js';

/**
 * Loads the signed-in user's card and shows it in the header.
 * @param {string} uid The signed-in user's ID.
 */
async function fillHeader(uid) {
  const card = await getUserCard(uid);
  if (!card) return; // the guard already checked, so this shouldn't happen

  window.setAccentColor(card.accentColor); // see js/applyAccent.js
  document
    .querySelectorAll('.avatar-btn__img, .user-menu__avatar')
    .forEach((img) => {
      img.src = avatarSrc(card.avatarId);
    });
  document.querySelector('.user-menu__name').textContent = card.displayName;

  // Cards made before usernames were on the card don't have one yet.
  const username = card.username || (await getUsername(uid));
  if (username) {
    document.querySelector('.user-menu__handle').textContent = `@${username}`;
  }
}

/**
 * Fills in the header, logging any error instead of breaking the page.
 * @param {string} uid The signed-in user's ID.
 */
function refreshHeader(uid) {
  fillHeader(uid).catch((error) => {
    console.error('Could not fill in the header', error);
  });
}

signedInUserReady.then((user) => {
  if (!user) return;
  refreshHeader(user.uid);
  document.addEventListener(PROFILE_CHANGED_EVENT, () =>
    refreshHeader(user.uid),
  );
});
