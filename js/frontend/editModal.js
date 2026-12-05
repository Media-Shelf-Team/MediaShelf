// The log details dialog. shelf.js opens it when a card is clicked. On
// someone else's shelf it opens read-only: only Close, no Edit or Delete.
//
// It has three steps, each with its own footer buttons:
//   view     the log's details as plain text (Delete, Close, Edit)
//   edit     the form: status, rating, date and notes (Cancel, Save changes)
//   confirm  "Delete this log?" (Keep it, Yes, delete)
// The form only shows in edit; view and confirm show the plain text.
//
// After a save or delete it fires SHELF_CHANGED_EVENT with what changed, so
// the shelf can update that card, and the counts and stats can reload:
//   detail: {updated: entry}  or  detail: {deleted: entryId}
import {signedInUser} from '../auth/signedInPage.js';
import {deleteEntry, updateEntry} from '../database/entries.js';
import {SHELF_CHANGED_EVENT} from '../constants.js';
import {
  checkLogFields,
  parseLogDate,
  parseRating,
  todayLocal,
} from '../media/validate.js';
import {
  categoryLabel,
  createStatusLine,
  setCover,
  statusLabel,
} from './display.js';
import {buildStars} from './shelfCards.js';
import {makeStarsClearable} from './stars.js';
import {createDatePicker} from './datePicker.js';
import {closeOnOutsideClick} from './dialogs.js';
import {favoriteTitle, saveFavorite} from './favorite.js';

const modal = document.getElementById('edit-modal');
const form = modal.querySelector('form');
const coverEl = modal.querySelector('.edit-modal__cover');
const titleEl = document.getElementById('edit-modal-title');
const subtitleEl = modal.querySelector('.edit-modal__subtitle');
const fields = modal.querySelector('.edit-modal__fields');
const details = modal.querySelector('.edit-modal__details');
const viewStatus = document.getElementById('edit-view-status');
const viewDate = document.getElementById('edit-view-date');
const viewRating = document.getElementById('edit-view-rating');
const viewNotes = document.getElementById('edit-view-notes');
const viewNotesRow = document.getElementById('edit-view-notes-row');
const datePicker = createDatePicker(document.getElementById('edit-date-value'));
const notesInput = document.getElementById('edit-notes');
const editButton = modal.querySelector('[data-edit-start]');
const deleteButton = modal.querySelector('[data-edit-delete]');
const favoriteButton = modal.querySelector('[data-edit-favorite]');
const saveButton = modal.querySelector('button[type="submit"]');
const confirmDeleteButton = modal.querySelector('[data-edit-confirm-delete]');
const steps = modal.querySelectorAll('[data-edit-step]');
const status = createStatusLine(document.getElementById('edit-status'));
const stars = makeStarsClearable(form);

// The log being shown, as last saved.
let currentEntry = null;

/**
 * Shows one step's footer buttons. The form shows only in edit; the other
 * steps show the plain-text details.
 * @param {string} step 'view', 'edit' or 'confirm'.
 */
function setStep(step) {
  steps.forEach((el) => {
    el.hidden = el.dataset.editStep !== step;
  });
  fields.hidden = step !== 'edit';
  details.hidden = step === 'edit';
}

/**
 * "Nov 21, 2026" for a log date.
 * @param {string} date 'YYYY-MM-DD'
 * @return {string}
 */
function fullDate(date) {
  return parseLogDate(date).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Shows the heart as filled (a favorite) or empty.
 * @param {boolean} isFavorite
 */
function showFavorite(isFavorite) {
  favoriteButton.setAttribute('aria-pressed', String(isFavorite));
  favoriteButton.title = favoriteTitle(isFavorite);
}

/**
 * Fills the plain-text details shown outside edit mode.
 * @param {Object} entry The log.
 */
function showDetails(entry) {
  viewStatus.textContent = statusLabel(entry.status);
  viewDate.textContent = fullDate(entry.date);

  const stars = buildStars(entry.rating);
  if (stars) {
    viewRating.replaceChildren(stars);
  } else {
    viewRating.textContent = 'Not rated';
  }

  // No notes: leave the whole Notes row out.
  viewNotes.textContent = entry.notes || '';
  viewNotesRow.hidden = !entry.notes;
}

/**
 * Turns the buttons off while a save or delete runs.
 * @param {boolean} busy Whether a request is in progress.
 */
function setBusy(busy) {
  modal.querySelectorAll('footer button').forEach((button) => {
    button.disabled = busy;
  });
}

/**
 * Fills the dialog with a log's values.
 * @param {Object} entry A log: {id, title, creator, category, coverImageUrl,
 *     status, rating, date, notes, ...}.
 */
function showEntry(entry) {
  form.reset();
  setCover(coverEl, entry.coverImageUrl);
  titleEl.textContent = entry.title;
  subtitleEl.textContent = [categoryLabel(entry.category), entry.creator]
    .filter(Boolean)
    .join(' · ');

  form.querySelector(`input[name="status"][value="${entry.status}"]`).checked =
    true;
  stars.setRating(entry.rating);
  datePicker.setDate(entry.date, todayLocal()); // no future days
  notesInput.value = entry.notes || '';

  showDetails(entry);
  showFavorite(Boolean(entry.favorite));
}

/**
 * Opens the dialog in view mode for one log.
 * @param {Object} entry A log from listEntries().
 * @param {{readOnly: (boolean|undefined)}=} options
 *     readOnly  true on someone else's shelf: hides Edit and Delete.
 */
export function openEditModal(entry, {readOnly = false} = {}) {
  currentEntry = entry;
  status.clear();
  setBusy(false);
  showEntry(entry);
  setStep('view');
  editButton.hidden = readOnly;
  deleteButton.hidden = readOnly;
  favoriteButton.hidden = readOnly;
  modal.showModal();
}

/**
 * Tells the shelf, counts and stats that a log changed.
 * @param {Object} detail {updated: entry} or {deleted: entryId}.
 */
function announceChange(detail) {
  document.dispatchEvent(new CustomEvent(SHELF_CHANGED_EVENT, {detail}));
}

// ---------------------------------------------------------------------------
// Edit
// ---------------------------------------------------------------------------

// Edit: turn the fields on.
editButton.addEventListener('click', () => {
  status.clear();
  setStep('edit');
  form.querySelector('input[name="status"]:checked').focus();
});

// Cancel: put the saved values back and return to view mode.
modal.querySelector('[data-edit-cancel]').addEventListener('click', () => {
  status.clear();
  showEntry(currentEntry);
  setStep('view');
  editButton.focus();
});

// Save: method="dialog" would close the dialog on submit, so stop that.
// On success, go back to view mode showing the saved values.
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  status.clear();

  const formData = new FormData(form);
  const changes = {
    status: formData.get('status'),
    rating: parseRating(formData.get('rating')), // null when no star
    date: formData.get('date') || '',
    notes: formData.get('notes') || '',
  };
  const problem = checkLogFields(changes);
  if (problem) {
    status.error(problem);
    return;
  }

  setBusy(true);
  saveButton.textContent = 'Saving…';
  try {
    await updateEntry(signedInUser.uid, currentEntry.id, changes);
  } catch (error) {
    console.error('updateEntry failed', error);
    status.error("Couldn't save your changes. Please try again.");
    return;
  } finally {
    setBusy(false);
    saveButton.textContent = 'Save changes';
  }

  currentEntry = {...currentEntry, ...changes};
  showEntry(currentEntry);
  setStep('view');
  status.success('Saved.');
  editButton.focus();
  announceChange({updated: currentEntry});
});

// ---------------------------------------------------------------------------
// Favorite
// ---------------------------------------------------------------------------

// The heart saves right away, in any step. It fills in at once and goes
// back if the save fails.
favoriteButton.addEventListener('click', async () => {
  const favorite = !currentEntry.favorite;
  status.clear();
  showFavorite(favorite);
  favoriteButton.disabled = true;
  try {
    currentEntry = await saveFavorite(signedInUser.uid, currentEntry, favorite);
  } catch (error) {
    console.error('saveFavorite failed', error);
    showFavorite(Boolean(currentEntry.favorite));
    status.error("Couldn't update your favorites. Please try again.");
  } finally {
    favoriteButton.disabled = false;
  }
});

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

// Delete, step 1: ask first.
deleteButton.addEventListener('click', () => {
  status.clear();
  setStep('confirm');
  confirmDeleteButton.focus();
});

// "Keep it" goes back to view mode.
modal.querySelector('[data-edit-keep]').addEventListener('click', () => {
  setStep('view');
});

// Delete, step 2: really delete.
confirmDeleteButton.addEventListener('click', async () => {
  setBusy(true);
  confirmDeleteButton.textContent = 'Deleting…';
  try {
    await deleteEntry(signedInUser.uid, currentEntry.id);
  } catch (error) {
    console.error('deleteEntry failed', error);
    status.error("Couldn't delete this log. Please try again.");
    return;
  } finally {
    setBusy(false);
    confirmDeleteButton.textContent = 'Yes, delete';
  }

  modal.close();
  announceChange({deleted: currentEntry.id});
});

// The X and Close buttons close it, and so does a click outside it.
modal.addEventListener('click', (e) => {
  if (e.target.closest('[data-edit-close]')) modal.close();
});
closeOnOutsideClick(modal, () => modal.close());
