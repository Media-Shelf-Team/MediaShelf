// Closing a dialog by clicking outside it (on the dimmed page around it).
// Used by every pop-up dialog: Log Media, log details, Settings and the
// "Are you sure?" confirm.

/**
 * Whether a pointer event happened outside the dialog's box.
 * @param {HTMLDialogElement} dialog
 * @param {PointerEvent|MouseEvent} e
 * @return {boolean}
 */
function isOutside(dialog, e) {
  const box = dialog.getBoundingClientRect();
  return (
    e.clientX < box.left ||
    e.clientX > box.right ||
    e.clientY < box.top ||
    e.clientY > box.bottom
  );
}

/**
 * Calls close() when the user clicks outside the dialog. The press has to
 * start outside too, so dragging to select text inside the dialog and
 * letting go outside it doesn't close it.
 * @param {HTMLDialogElement} dialog
 * @param {function()} close What closing means for this dialog (e.g. ask
 *     about unsaved changes first).
 */
export function closeOnOutsideClick(dialog, close) {
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = e.target === dialog && isOutside(dialog, e);
  });
  dialog.addEventListener('click', (e) => {
    if (pressedOutside && e.target === dialog && isOutside(dialog, e)) {
      close();
    }
    pressedOutside = false;
  });
}
