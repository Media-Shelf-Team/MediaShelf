// js/auth/signedInFlag.js
// A small "signed in" note saved in the browser. Pages that don't load
// Firebase (the landing and About pages) read it in js/headerAuth.js to show
// a My Shelf button in place of Log in / Sign up.
//
// It's only a hint for the header, never a security check: if it's out of
// date, the shelf page's real sign-in check sends the user to log in, and
// getCurrentUser() in auth.js clears it.
//
// It follows the "Keep me signed in" choice, like Firebase's own login:
// in localStorage if they stay signed in after closing the browser, in
// sessionStorage (gone when the browser closes) if not.

// js/headerAuth.js and js/applyAccent.js read the same key; keep them the
// same.
export const SIGNED_IN_KEY = 'signedIn';

/**
 * Saves the note: the user is signed in.
 * @param {boolean} keepAfterClose Whether they stay signed in after closing
 *     the browser ("Keep me signed in").
 */
export function rememberSignedIn(keepAfterClose) {
  forgetSignedIn();
  try {
    const storage = keepAfterClose ? localStorage : sessionStorage;
    storage.setItem(SIGNED_IN_KEY, 'true');
  } catch (e) {
    // Storage blocked; the header just keeps showing Log in / Sign up.
  }
}

/**
 * Whether the note is saved (in either place).
 * @return {boolean}
 */
export function isSignedInNoted() {
  try {
    return (
      localStorage.getItem(SIGNED_IN_KEY) === 'true' ||
      sessionStorage.getItem(SIGNED_IN_KEY) === 'true'
    );
  } catch (e) {
    return false; // storage blocked
  }
}

/** Removes the note: the user is signed out. */
export function forgetSignedIn() {
  try {
    localStorage.removeItem(SIGNED_IN_KEY);
    sessionStorage.removeItem(SIGNED_IN_KEY);
  } catch (e) {
    // Storage blocked; nothing was saved.
  }
}
