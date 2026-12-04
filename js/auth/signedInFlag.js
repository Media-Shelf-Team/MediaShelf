// js/auth/signedInFlag.js
// A small "signed in" note saved in localStorage. Pages that don't load
// Firebase (the landing and About pages) read it in js/headerAuth.js to show
// a My Shelf button in place of Log in / Sign up.
//
// It's only a hint for the header, never a security check: if it's out of
// date, the shelf page's real sign-in check sends the user to log in, and
// getCurrentUser() in auth.js clears it.

// js/headerAuth.js reads the same key; keep them the same.
export const SIGNED_IN_KEY = 'signedIn';

/** Saves the note: the user is signed in. */
export function rememberSignedIn() {
  try {
    localStorage.setItem(SIGNED_IN_KEY, 'true');
  } catch (e) {
    // Storage blocked; the header just keeps showing Log in / Sign up.
  }
}

/** Removes the note: the user is signed out. */
export function forgetSignedIn() {
  try {
    localStorage.removeItem(SIGNED_IN_KEY);
  } catch (e) {
    // Storage blocked; nothing was saved.
  }
}
