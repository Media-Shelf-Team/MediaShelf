// A styled "Are you sure?" pop-up, used instead of the browser's confirm().
//
// The page needs this dialog (see friends.html). Its form uses
// method="dialog", so each button closes the dialog and sets returnValue
// to its value:
//
//   <dialog class="log-modal confirm-dialog" id="confirm-dialog" ...>
//     <form method="dialog">
//       <h2 id="confirm-dialog-title"></h2>
//       <p id="confirm-dialog-message"></p>
//       <button value="cancel">Cancel</button>
//       <button value="confirm" id="confirm-dialog-confirm"></button>
//     </form>
//   </dialog>
//
// Example:
//   if (await confirmAction({title: 'Remove friend?', message: '...',
//       confirmLabel: 'Remove'})) { ... }

import {closeOnOutsideClick} from './dialogs.js';

const dialog = document.getElementById('confirm-dialog');
const titleEl = document.getElementById('confirm-dialog-title');
const messageEl = document.getElementById('confirm-dialog-message');
const confirmButton = document.getElementById('confirm-dialog-confirm');

// A click outside the pop-up counts as Cancel.
closeOnOutsideClick(dialog, () => dialog.close('cancel'));

/**
 * Opens the pop-up and waits for the user's answer.
 * @param {{title: string, message: string, confirmLabel: string}} options
 * @return {Promise<boolean>} true if they clicked the confirm button;
 *     false for Cancel, Escape or a click outside the pop-up.
 */
export function confirmAction({title, message, confirmLabel}) {
  titleEl.textContent = title;
  messageEl.textContent = message;
  confirmButton.textContent = confirmLabel;
  dialog.returnValue = '';

  return new Promise((resolve) => {
    dialog.addEventListener(
      'close',
      () => resolve(dialog.returnValue === 'confirm'),
      {once: true},
    );
    dialog.showModal();
  });
}
