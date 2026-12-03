// js/applyAccent.js
// Sets the user's theme color on <html> (data-accent="red", "blue", ...)
// before My Shelf draws, so the page doesn't flash red first. The colors
// themselves are in css/theme.css.
//
// The real choice is saved in Firestore (users/{uid}.accentColor). This
// script keeps a copy in localStorage only so it can apply it instantly;
// js/frontend/shelfData.js calls window.setAccentColor() once the profile
// loads, which corrects the copy if it's out of date.
//
// Loaded as a plain script (not a module) in the <head> of main-page.html:
//
//   <script src="js/applyAccent.js"></script>

(function () {
  const STORAGE_KEY = 'accentColor';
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
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch (e) {
    // Storage blocked; start with red.
  }
  document.documentElement.dataset.accent = COLORS.includes(saved)
    ? saved
    : 'red';

  window.setAccentColor = setAccentColor;
})();
