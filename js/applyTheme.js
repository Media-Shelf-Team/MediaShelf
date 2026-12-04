// js/applyTheme.js
// Sets the color theme on <html> (data-theme="light" or "dark") before the
// page draws, so there's no white flash. Load it as a plain script (not a
// module) in the <head> of every page:
//
//   <script src="js/applyTheme.js"></script>
//
// The user's choice is saved in localStorage under 'theme':
//   'system' (default) follows the device's dark mode setting,
//   'light' and 'dark' force that theme.
// Other scripts read and change it with window.getThemeChoice() and
// window.setTheme(choice) (see js/frontend/themePicker.js).

(function () {
  const STORAGE_KEY = 'theme';
  const CHOICES = ['system', 'light', 'dark'];
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  /**
   * Reads the saved choice.
   * @return {string} 'system', 'light' or 'dark' ('system' if none saved).
   */
  function loadChoice() {
    let saved = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      // Storage can be blocked (some private modes); use the default.
    }
    return CHOICES.includes(saved) ? saved : 'system';
  }

  let choice = loadChoice();

  /** Sets data-theme on <html> from the current choice. */
  function applyTheme() {
    const isDark =
      choice === 'dark' || (choice === 'system' && systemDark.matches);
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  }

  /**
   * The current choice.
   * @return {string} 'system', 'light' or 'dark'.
   */
  function getThemeChoice() {
    return choice;
  }

  /**
   * Applies a new choice right away and saves it for next time.
   * @param {string} newChoice 'system', 'light' or 'dark'.
   */
  function setTheme(newChoice) {
    if (!CHOICES.includes(newChoice)) return;
    choice = newChoice;
    applyTheme();
    try {
      localStorage.setItem(STORAGE_KEY, choice);
    } catch (e) {
      // Can't save; the theme still applies until the page is reloaded.
    }
  }

  applyTheme();

  // In System mode, follow the device when its setting changes.
  systemDark.addEventListener('change', applyTheme);

  window.getThemeChoice = getThemeChoice;
  window.setTheme = setTheme;
})();
