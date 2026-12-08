// A button that opens a small panel floating below it, over the page, so
// nothing moves: the shelf's Sort and Filters menus. The panel closes on a
// click outside it, on Escape, on a [data-popover-close] button inside it,
// or when close() is called.
//
// Markup: <div class="popover"> with a button.popover__toggle and a
// .popover__panel inside (see main-page.html).

/**
 * Wires up one popover.
 * @param {HTMLElement} popover The .popover element.
 * @return {{close: function()}} close() closes the panel.
 */
export function initPopover(popover) {
  const toggle = popover.querySelector('.popover__toggle');
  const panel = popover.querySelector('.popover__panel');

  /**
   * Opens or closes the panel. It opens to the left of the button, unless
   * the toolbar wrapped and the button is too close to the left edge;
   * then it opens to the right.
   * @param {boolean} open
   */
  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (!open) return;

    panel.classList.remove('popover__panel--open-right');
    const roomOnLeft = toggle.getBoundingClientRect().right;
    if (roomOnLeft < panel.offsetWidth) {
      panel.classList.add('popover__panel--open-right');
    }
  }

  toggle.addEventListener('click', () => setOpen(panel.hidden));

  // A close button inside the panel (the X and Done on the phone Filters
  // screen).
  panel.addEventListener('click', (e) => {
    if (!e.target.closest('[data-popover-close]')) return;
    setOpen(false);
    toggle.focus();
  });

  document.addEventListener('click', (e) => {
    if (!panel.hidden && !popover.contains(e.target)) setOpen(false);
  });

  popover.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    e.preventDefault(); // inside a dialog, Escape closes only the panel
    setOpen(false);
    toggle.focus();
  });

  return {close: () => setOpen(false)};
}
