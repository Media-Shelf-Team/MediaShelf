// The shelf on My Shelf: loads the user's logs and shows them by month.
// On someone else's shelf (main-page.html?u=, see viewedShelf.js) it shows
// their logs, read-only.
//
// What Firestore does (js/database/entries.js):
//   - newest date first, PAGE_SIZE logs at a time ("Load more")
//   - the category chips (where category == ...)
//   - the chip counts
// What the browser does, on the logs loaded so far:
//   - "Search my shelf" (Firestore can't search text)
//   - sorting by title or rating (the Sort menu; on phones, Sort is in the
//     Filters screen instead)
//   - the rating, status and favorites filters (the Filters menu)
// Both menus open and close with popover.js.
//
// Clicking a card opens the Edit log dialog (editModal.js); on someone
// else's shelf it opens without Edit and Delete.
//
// After a log is added, edited or deleted, any script can refresh the
// shelf, chip counts and stats without reloading the page:
//   document.dispatchEvent(new Event(SHELF_CHANGED_EVENT));
// An edit or delete passes what changed ({updated: entry} or
// {deleted: entryId}), so only that card changes and the logs loaded with
// "Load more" stay.
import {countEntries, listEntries} from '../database/entries.js';
import {CATEGORY_LABELS, SHELF_CHANGED_EVENT} from '../constants.js';
import {countText, createStatusLine} from './display.js';
import {
  buildClearFiltersButton,
  buildEmptyState,
  buildSection,
  monthTitle,
} from './shelfCards.js';
import {openEditModal} from './editModal.js';
import {saveFavorite} from './favorite.js';
import {initPopover} from './popover.js';
import {makeStarsClearable} from './stars.js';
import {viewedShelfReady} from './viewedShelf.js';

const PAGE_SIZE = 24;

const shelf = document.querySelector('.shelf');
const chips = shelf.querySelectorAll('.chip[data-category]');
const searchInput = document.getElementById('shelf-search');
const sortForm = document.getElementById('shelf-sort-panel');
const sortLabel = document.getElementById('shelf-sort-label');
const phoneSortForm = document.getElementById('shelf-sort-phone');
const filtersForm = document.getElementById('shelf-filters-form');
const ratingHint = document.getElementById('shelf-rating-hint');
const favoritesToggle = document.getElementById('shelf-favorites-filter');
const filtersCount = document.getElementById('shelf-filters-count');
const clearFiltersButton = document.getElementById('shelf-filters-clear');
const viewButtons = shelf.querySelectorAll('.view-toggle [data-view]');
const monthsEl = document.getElementById('shelf-months');
const loadMoreButton = document.getElementById('load-more');
const status = createStatusLine(document.getElementById('shelf-status'));

// Whose shelf, what's loaded and which chip is on.
const state = {
  ownerUid: null, // set in start()
  isOwn: true, // false on someone else's shelf
  category: '', // '' = All
  entries: [],
  lastDoc: null,
  hasMore: false,
};

// Counts each load, so a slow answer for an old chip can't overwrite a
// newer one.
let latestLoad = 0;

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/**
 * Loads the first page (fresh = true) or the next page of logs for the
 * current category, then redraws the shelf.
 * @param {boolean} fresh Start over instead of adding the next page.
 */
async function loadEntries(fresh) {
  const loadNumber = ++latestLoad;
  loadMoreButton.disabled = true;
  status.loading();

  try {
    const page = await listEntries(state.ownerUid, {
      category: state.category || undefined,
      pageSize: PAGE_SIZE,
      after: fresh ? undefined : state.lastDoc,
    });
    if (loadNumber !== latestLoad) return; // a newer load started

    state.entries = fresh ? page.entries : state.entries.concat(page.entries);
    state.lastDoc = page.lastDoc;
    state.hasMore = page.hasMore;
    status.clear();
    render();
  } catch (error) {
    if (loadNumber !== latestLoad) return;
    console.error('Could not load the shelf', error);
    status.error("Couldn't load this shelf. Please try again.");
  } finally {
    if (loadNumber === latestLoad) loadMoreButton.disabled = false;
  }
}

/**
 * Fills in the number on each chip ("99+" at the query limit).
 */
async function loadChipCounts() {
  await Promise.all(
    [...chips].map(async (chip) => {
      const category = chip.dataset.category;
      const result = await countEntries(state.ownerUid, {
        category: category || undefined,
      });
      chip.querySelector('.chip__count').textContent = countText(result);
    }),
  );
}

// ---------------------------------------------------------------------------
// Search, filter and sort (in the browser)
// ---------------------------------------------------------------------------

/**
 * The order picked in the Sort menu.
 * @return {string} 'date', 'title' or 'rating'.
 */
function sortValue() {
  return sortForm.elements.sort.value;
}

/**
 * Sorts the shelf. There are two Sort controls (the toolbar menu, and the
 * one on the phone Filters screen); both are set, so they always agree.
 * @param {string} value 'date', 'title' or 'rating'.
 */
function setSort(value) {
  sortForm.elements.sort.value = value;
  phoneSortForm.elements.sort.value = value;
  const picked = sortForm.querySelector('input[name="sort"]:checked');
  sortLabel.textContent = `Sort: ${picked.nextElementSibling.textContent}`;
  render();
}

/**
 * The Rating filter: show only logs with exactly this rating.
 * @return {number} 1-5, or 0 for any rating.
 */
function pickedRating() {
  return Number(filtersForm.elements.rating.value) || 0;
}

/**
 * The Rating filter in words: '4 stars', '1 star', or '' for any.
 * @return {string}
 */
function ratingText() {
  const rating = pickedRating();
  if (rating === 0) return '';
  return rating === 1 ? '1 star' : `${rating} stars`;
}

/**
 * The Status filter.
 * @return {string} A LOG_STATUS value, or '' for any status.
 */
function wantedStatus() {
  const picked = filtersForm.querySelector('input[name="status"]:checked');
  return picked ? picked.value : '';
}

/**
 * Keeps one status picked at most: picking one unpicks the others.
 * (Clicking the picked one again unpicks it, so none means any status.)
 * @param {HTMLInputElement} box The status checkbox that changed.
 */
function keepOneStatus(box) {
  if (!box.checked) return;
  filtersForm.querySelectorAll('input[name="status"]').forEach((other) => {
    if (other !== box) other.checked = false;
  });
}

/**
 * Whether the Favorites filter is on.
 * @return {boolean}
 */
function favoritesOnly() {
  return favoritesToggle.getAttribute('aria-pressed') === 'true';
}

/**
 * How many filters are on: Rating, Status and Favorites (Sort is an order,
 * not a filter).
 * @return {number}
 */
function activeFilterCount() {
  let count = 0;
  if (pickedRating()) count++;
  if (wantedStatus()) count++;
  if (favoritesOnly()) count++;
  return count;
}

/**
 * Shows the count on the Filters button ("Filters 2"), and turns Clear
 * filters off when there's nothing to clear.
 */
function showFilterCount() {
  ratingHint.textContent = ratingText() || 'Any';
  const count = activeFilterCount();
  filtersCount.textContent = String(count);
  filtersCount.hidden = count === 0;
  clearFiltersButton.disabled = count === 0;
}

/**
 * Turns off Rating, Status and Favorites. Sort stays as it is.
 */
function clearFilters() {
  filtersForm.reset(); // no stars, no status
  favoritesToggle.setAttribute('aria-pressed', 'false');
  render();
}

/**
 * The loaded logs that match the search box and the filters, in the
 * chosen order.
 * @return {Array<Object>}
 */
function visibleEntries() {
  const search = searchInput.value.trim().toLowerCase();
  const rating = pickedRating(); // 0 = any rating
  const status = wantedStatus(); // '' = any status

  const matches = state.entries.filter((entry) => {
    const text = `${entry.title} ${entry.creator || ''}`.toLowerCase();
    if (search && !text.includes(search)) return false;
    if (rating && entry.rating !== rating) return false;
    if (status && entry.status !== status) return false;
    if (favoritesOnly() && !entry.favorite) return false;
    return true;
  });

  if (sortValue() === 'title') {
    matches.sort((a, b) => a.title.localeCompare(b.title));
  } else if (sortValue() === 'rating') {
    // Highest first; unrated last. Ties stay newest first.
    matches.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  }
  return matches;
}

/**
 * Splits logs into months by their date, keeping their order.
 * @param {Array<Object>} entries Logs, newest first.
 * @return {Map<string, Array<Object>>} 'YYYY-MM' -> logs in that month.
 */
function groupByMonth(entries) {
  const months = new Map();
  for (const entry of entries) {
    const month = entry.date.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(entry);
  }
  return months;
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

/**
 * The message for an empty shelf, which depends on why it's empty.
 * @return {HTMLElement}
 */
function emptyState() {
  // Only the owner gets the + Log Media button.
  const withLogButton = state.isOwn;
  if (state.entries.length > 0) {
    const empty = buildEmptyState('Nothing on this shelf matches that.', false);
    if (activeFilterCount() > 0) empty.append(buildClearFiltersButton());
    return empty;
  }
  if (state.category) {
    const label = CATEGORY_LABELS[state.category].toLowerCase();
    return buildEmptyState(
      `No ${label} logged yet.`,
      withLogButton,
      state.category,
    );
  }
  if (!state.isOwn) return buildEmptyState('Nothing logged yet.', false);
  return buildEmptyState('Your shelf is empty. Log something!', true);
}

/**
 * Redraws the shelf from state and the toolbar controls.
 */
function render() {
  const entries = visibleEntries();
  const sections = [];
  // Your own shelf: a heart button on every card. Someone else's: a
  // heart only on their favorites, just for show.
  const card = {heart: state.isOwn ? 'button' : 'badge'};
  // Filters in use show as pills on the first heading only, so they
  // aren't repeated on every month.
  const firstOptions = {
    card,
    rating: ratingText(),
    status: wantedStatus(),
    favorites: favoritesOnly(),
  };

  if (entries.length === 0) {
    sections.push(emptyState());
  } else if (sortValue() === 'date') {
    for (const [month, monthEntries] of groupByMonth(entries)) {
      const options = sections.length === 0 ? firstOptions : {card};
      sections.push(
        buildSection(
          `month-${month}`,
          monthTitle(month),
          monthEntries,
          options,
        ),
      );
    }
  } else {
    // Months don't make sense when sorted by title or rating.
    const title = sortValue() === 'title' ? 'By title' : 'By rating';
    sections.push(buildSection('shelf-sorted', title, entries, firstOptions));
  }

  monthsEl.replaceChildren(...sections);
  loadMoreButton.hidden = !state.hasMore;
  showFilterCount();
}

/**
 * Shows the shelf as a grid or a list.
 * @param {string} view 'grid' or 'list'.
 */
function setView(view) {
  shelf.dataset.view = view;
  viewButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
  });
}

/**
 * Highlights the chosen chip and loads that category.
 * @param {HTMLElement} chip The chip that was clicked.
 */
function selectChip(chip) {
  chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
  state.category = chip.dataset.category;
  loadEntries(true);
}

/**
 * Puts logs in the same order Firestore returns them: newest date first,
 * then by ID (newest-first order breaks ties by ID, descending).
 * @param {Object} a A log.
 * @param {Object} b Another log.
 * @return {number}
 */
function newestFirst(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return a.id < b.id ? 1 : -1;
}

/**
 * Updates the shelf after a change, then reloads the chip counts.
 * @param {Event} event SHELF_CHANGED_EVENT. Its detail may say which log
 *     was updated or deleted; otherwise (e.g. a new log) everything reloads.
 */
function refresh(event) {
  const detail = (event && event.detail) || {};

  if (detail.updated) {
    // Swap in the edited log. Its date may have changed, so re-sort.
    state.entries = state.entries
      .map((entry) => (entry.id === detail.updated.id ? detail.updated : entry))
      .sort(newestFirst);
    render();
  } else if (detail.deleted) {
    state.entries = state.entries.filter((e) => e.id !== detail.deleted);
    render();
  } else {
    loadEntries(true);
  }

  loadChipCounts().catch((error) => {
    console.error('Could not load the chip counts', error);
  });
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

/**
 * The log a card belongs to.
 * @param {HTMLElement} el Any element inside a card.
 * @return {?Object} The log, or null if it's no longer loaded.
 */
function entryOfCard(el) {
  const id = el.closest('.media-item').dataset.entryId;
  return state.entries.find((entry) => entry.id === id) || null;
}

/**
 * Marks or unmarks a card's log as a favorite. The heart fills in at once;
 * after the save, SHELF_CHANGED_EVENT redraws the shelf. If the save fails,
 * the heart goes back and an error shows.
 * @param {HTMLButtonElement} heart The card's heart button.
 */
async function toggleFavorite(heart) {
  const entry = entryOfCard(heart);
  if (!entry) return;
  const favorite = !entry.favorite;
  heart.setAttribute('aria-pressed', String(favorite));
  heart.disabled = true;
  try {
    await saveFavorite(state.ownerUid, entry, favorite);
  } catch (error) {
    console.error('saveFavorite failed', error);
    heart.setAttribute('aria-pressed', String(Boolean(entry.favorite)));
    heart.disabled = false;
    status.error("Couldn't update your favorites. Please try again.");
  }
}

/**
 * Wires up the shelf controls and loads the first page of logs.
 * @param {{uid: string, isOwn: boolean}} viewed Whose shelf this is.
 */
function start(viewed) {
  state.ownerUid = viewed.uid;
  state.isOwn = viewed.isOwn;
  if (!viewed.isOwn) {
    searchInput.placeholder = 'Search this shelf...';
    searchInput.setAttribute('aria-label', 'Search this shelf');
  }

  chips.forEach((chip) => {
    chip.addEventListener('click', () => selectChip(chip));
  });
  viewButtons.forEach((button) => {
    button.addEventListener('click', () => setView(button.dataset.view));
  });
  searchInput.addEventListener('input', render);
  const sortMenu = initPopover(document.getElementById('shelf-sort-menu'));
  sortForm.addEventListener('change', (e) => {
    sortMenu.close();
    setSort(e.target.value);
  });
  phoneSortForm.addEventListener('change', (e) => setSort(e.target.value));
  // Picking a star or a status redraws. Clearing a star (clicking it
  // again) doesn't fire change, so star clicks redraw too.
  makeStarsClearable(filtersForm);
  filtersForm.addEventListener('change', (e) => {
    if (e.target.name === 'status') keepOneStatus(e.target);
    render();
  });
  filtersForm.addEventListener('click', (e) => {
    if (e.target.matches('input[name="rating"]')) render();
  });
  favoritesToggle.addEventListener('click', () => {
    favoritesToggle.setAttribute('aria-pressed', String(!favoritesOnly()));
    render();
  });
  clearFiltersButton.addEventListener('click', clearFilters);
  initPopover(document.getElementById('shelf-filters'));
  loadMoreButton.addEventListener('click', () => loadEntries(false));

  // Clear filters next to the filter pills, or in the "nothing matches"
  // message. The heart saves a favorite; anywhere else on a card (its
  // title button covers the card) opens the log details.
  monthsEl.addEventListener('click', (e) => {
    if (e.target.closest('.shelf-clear-filters')) {
      clearFilters();
      return;
    }
    // Only the heart button; the heart badge on someone else's shelf
    // isn't clickable.
    const heart = e.target.closest('button.media-item__favorite');
    if (heart) {
      toggleFavorite(heart);
      return;
    }
    const button = e.target.closest('.media-item__open');
    if (!button) return;
    const entry = entryOfCard(button);
    if (entry) openEditModal(entry, {readOnly: !state.isOwn});
  });
  document.addEventListener(SHELF_CHANGED_EVENT, refresh);

  refresh();
}

// Start once it's known whose shelf this is (see viewedShelf.js). Nothing
// loads when the visitor isn't allowed to see the logs.
viewedShelfReady.then((viewed) => {
  if (viewed && viewed.canSee) start(viewed);
});
