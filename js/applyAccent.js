// js/applyAccent.js
// Sets the user's theme color on <html> (data-accent="red", "blue", ...)
// before the page draws, so it doesn't flash red first. The colors
// themselves are in css/theme.css.
//
// Used on My Shelf, and on the landing and About pages so signed-in users
// see their color there too. Signed-out visitors always get red: the
// saved color is only used when the "signed in" note from
// js/auth/signedInFlag.js is set.
//
// The real choice is saved in Firestore (users/{uid}.accentColor). This
// script keeps a copy in localStorage only so it can apply it instantly;
// js/frontend/shelfData.js calls window.setAccentColor() once the profile
// loads, which corrects the copy if it's out of date.
//
// Loaded as a plain script (not a module) in the <head> of main-page.html,
// index.html and about.html:
//
//   <script src="js/applyAccent.js"></script>

(function () {
  const STORAGE_KEY = 'accentColor';
  // Same key as SIGNED_IN_KEY in js/auth/signedInFlag.js.
  const SIGNED_IN_KEY = 'signedIn';
  // Same list as ACCENT_COLORS in js/constants.js.
  const COLORS = ['red', 'yellow', 'blue', 'green', 'orange'];

  /**
   * Shows a theme color and remembers it for the next page load.
   * Unknown values fall back to red.
   * @param {?string} color One of COLORS.
   */
  function setAccentColor(color) {
    const accent = COLORS.includes(color) ? color : 'red';
    document.documentElement.dataset.accent = accent;
    try {
      localStorage.setItem(STORAGE_KEY, accent);
    } catch (e) {
      // Storage blocked; the color still shows on this page.
    }
  }

  let saved = null;
  let isSignedIn = false;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
    // localStorage with "Keep me signed in", sessionStorage without.
    isSignedIn =
      localStorage.getItem(SIGNED_IN_KEY) === 'true' ||
      sessionStorage.getItem(SIGNED_IN_KEY) === 'true';
  } catch (e) {
    // Storage blocked; start with red.
  }
  const useSaved = isSignedIn && COLORS.includes(saved);
  document.documentElement.dataset.accent = useSaved ? saved : 'red';

  window.setAccentColor = setAccentColor;
})();
