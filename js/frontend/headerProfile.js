// Fills in the header on signed-in pages other than My Shelf (which uses
// shelfData.js): the avatar button, and the name and @username in the
// avatar menu. Also applies the user's theme color.
//
// It waits for signedInUserReady from the page guard.
import {signedInUserReady} from '../auth/signedInPage.js';
import {getUserCard, getUsername} from '../database/profile.js';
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

signedInUserReady.then((user) => {
  if (!user) return;
  fillHeader(user.uid).catch((error) => {
    console.error('Could not fill in the header', error);
  });
});
