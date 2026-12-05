// The username and avatar picked on the sign-up form, kept in the browser
// until the email is verified. The profile can only be created after that
// (createUserProfile requires a verified email), so finishSignup.js reads
// them back then.
//
// Saved with the account's uid, so another account signing in on the same
// browser never gets them. Not secret: a username and an avatar ID.

const STORAGE_KEY = 'pendingProfile';

/**
 * Remembers what was picked on the sign-up form.
 * @param {string} uid The new account's ID.
 * @param {string} username The username, already lowercased.
 * @param {string} avatarId One of AVATAR_IDS.
 */
export function savePendingProfile(uid, username, avatarId) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({uid, username, avatarId}));
}

/**
 * What was picked on the sign-up form, if it was this account.
 * @param {string} uid The signed-in user's ID.
 * @return {?{username: string, avatarId: string}}
 */
export function loadPendingProfile(uid) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || saved.uid !== uid) return null;
    return {username: saved.username, avatarId: saved.avatarId};
  } catch {
    return null; // nothing saved, or not valid JSON
  }
}

/**
 * Forgets it, once the profile exists or the account is gone.
 */
export function clearPendingProfile() {
  localStorage.removeItem(STORAGE_KEY);
}
