// The Filters button on the shelf toolbar: opens and closes the panel with
// Favorites, Rating and Status. The panel floats below the button, over the
// shelf, so nothing on the page moves. It closes on a click outside it or
// on Escape. What the filters do is in shelf.js.

const filters = document.querySelector('.filters');
const toggle = document.getElementById('shelf-filters-toggle');
const panel = document.getElementById('shelf-filters-panel');

/**
 * Opens or closes the panel. It opens to the left of the button, unless
 * the toolbar wrapped and the button is too close to the left edge; then
 * it opens to the right.
 * @param {boolean} open
 */
function setOpen(open) {
  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  if (!open) return;

  panel.classList.remove('filters__panel--open-right');
  const roomOnLeft = toggle.getBoundingClientRect().right;
  if (roomOnLeft < panel.offsetWidth) {
    panel.classList.add('filters__panel--open-right');
  }
}

/**
 * Wires up the button, outside clicks and Escape.
 */
export function initFiltersMenu() {
  toggle.addEventListener('click', () => setOpen(panel.hidden));

  document.addEventListener('click', (e) => {
    if (!panel.hidden && !filters.contains(e.target)) setOpen(false);
  });

  filters.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    setOpen(false);
    toggle.focus();
  });
}
