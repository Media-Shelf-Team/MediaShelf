// Phones only: the header slides up out of view when you scroll down and
// comes back as soon as you scroll up, so it doesn't take up the small
// screen. It only adds or removes the site-header--hidden class; the
// sliding is in css/theme.css (phones only, so on a wide screen the class
// changes nothing).

const header = document.querySelector('.site-header');
const menuPanel = document.getElementById('user-menu-panel');

// Scrolls smaller than this are ignored, so a shaky thumb doesn't make
// the header flicker.
const MIN_SCROLL = 10;

let lastY = window.scrollY;

/**
 * Hides the header when the page scrolled down, shows it when it scrolled
 * up. It stays shown near the top of the page and while the avatar menu
 * is open.
 */
function updateHeader() {
  const y = window.scrollY;
  if (Math.abs(y - lastY) < MIN_SCROLL) return;

  const scrolledDown = y > lastY;
  const pastHeader = y > header.offsetHeight;
  const menuOpen = menuPanel && !menuPanel.hidden;
  header.classList.toggle(
    'site-header--hidden',
    scrolledDown && pastHeader && !menuOpen,
  );
  lastY = y;
}

window.addEventListener('scroll', updateHeader, {passive: true});
