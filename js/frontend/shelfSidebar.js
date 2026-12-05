// The Favorites and Shelf breakdown cards in the My Shelf sidebar:
//   Favorites        the newest logs marked with the heart in the log
//                    details (editModal.js); clicking one opens it
//   Shelf breakdown  how many logs are in each category, as bars
//
// On your own shelf both cards load again after a log is added, edited or
// deleted. On someone else's shelf (main-page.html?u=) they show that
// person's favorites and counts, read-only, but only if their shelf can be
// seen (viewedShelf.js hides the sidebar otherwise).
import {countEntries, listFavorites} from '../database/entries.js';
import {
  CATEGORIES,
  FAVORITES_PREVIEW_COUNT,
  SHELF_CHANGED_EVENT,
} from '../constants.js';
import {countText, createStatusLine, setCover} from './display.js';
import {openEditModal} from './editModal.js';
import {viewedShelfReady} from './viewedShelf.js';

const favoritesList = document.getElementById('favorites-list');
const favoritesEmpty = document.getElementById('favorites-empty');
const favoritesStatus = createStatusLine(
  document.getElementById('favorites-status'),
);

const breakdownList = document.getElementById('breakdown-list');
const breakdownStatus = createStatusLine(
  document.getElementById('breakdown-status'),
);

// The breakdown's rows, in the order of the mockup.
const BREAKDOWN_ROWS = [
  {category: CATEGORIES.MOVIE, label: 'Films'},
  {category: CATEGORIES.BOOKS, label: 'Books'},
  {category: CATEGORIES.GAME, label: 'Games'},
  {category: CATEGORIES.MUSIC, label: 'Music'},
  {category: CATEGORIES.SHOW, label: 'Shows'},
];

// ---------------------------------------------------------------------------
// Favorites
// ---------------------------------------------------------------------------

/**
 * One favorite: its cover, as a button that opens the log details.
 * @param {Object} entry The log.
 * @param {boolean} readOnly true on someone else's shelf (no Edit, Delete
 *     or heart in the details).
 * @return {HTMLLIElement}
 */
function createFavoriteTile(entry, readOnly) {
  const cover = document.createElement('span');
  cover.className = 'cover favorite-tile__cover';
  setCover(cover, entry.coverImageUrl);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'favorite-tile';
  button.title = entry.title;
  button.setAttribute('aria-label', entry.title);
  button.append(cover);
  button.addEventListener('click', () => openEditModal(entry, {readOnly}));

  const item = document.createElement('li');
  item.append(button);
  return item;
}

/**
 * Loads the Favorites card.
 * @param {string} uid The shelf owner's ID.
 * @param {boolean} isOwn Whether it's the signed-in user's shelf.
 */
async function loadFavorites(uid, isOwn) {
  let favorites;
  try {
    favorites = await listFavorites(uid, FAVORITES_PREVIEW_COUNT);
  } catch (error) {
    console.error('My Shelf: could not load favorites', error);
    favoritesStatus.error("Couldn't load your favorites.");
    return;
  }

  favoritesStatus.clear();
  favoritesList.replaceChildren(
    ...favorites.map((entry) => createFavoriteTile(entry, !isOwn)),
  );
  favoritesList.hidden = favorites.length === 0;
  favoritesEmpty.hidden = favorites.length > 0;
}

// ---------------------------------------------------------------------------
// Shelf breakdown
// ---------------------------------------------------------------------------

/**
 * One category's row: name, a bar sized against the biggest category, and
 * the count ("99+" when capped).
 * @param {{category: string, label: string}} row
 * @param {{count: number, capped: boolean}} result From countEntries().
 * @param {number} largest The biggest count of all the categories (1+).
 * @return {HTMLLIElement}
 */
function createBreakdownRow(row, result, largest) {
  const item = document.createElement('li');
  item.className = 'breakdown__row';
  item.dataset.category = row.category;

  const label = document.createElement('span');
  label.className = 'breakdown__label';
  label.textContent = row.label;

  const bar = document.createElement('span');
  bar.className = 'breakdown__bar';
  bar.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  fill.className = 'breakdown__fill';
  fill.style.width = `${(result.count / largest) * 100}%`;
  bar.append(fill);

  const count = document.createElement('span');
  count.className = 'breakdown__count';
  count.textContent = countText(result);

  item.append(label, bar, count);
  return item;
}

/**
 * Loads the Shelf breakdown card: one count per category.
 * @param {string} uid The shelf owner's ID.
 */
async function loadBreakdown(uid) {
  let results;
  try {
    results = await Promise.all(
      BREAKDOWN_ROWS.map((row) => countEntries(uid, {category: row.category})),
    );
  } catch (error) {
    console.error('My Shelf: could not load the shelf breakdown', error);
    breakdownStatus.error("Couldn't load your shelf breakdown.");
    return;
  }

  breakdownStatus.clear();
  // At least 1, so an empty shelf doesn't divide by zero.
  const largest = Math.max(1, ...results.map((result) => result.count));
  breakdownList.replaceChildren(
    ...BREAKDOWN_ROWS.map((row, i) =>
      createBreakdownRow(row, results[i], largest),
    ),
  );
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

viewedShelfReady.then((viewed) => {
  if (!viewed || !viewed.canSee) return;
  const loadCards = () => {
    loadFavorites(viewed.uid, viewed.isOwn);
    loadBreakdown(viewed.uid);
  };
  loadCards();

  if (viewed.isOwn) {
    document.addEventListener(SHELF_CHANGED_EVENT, loadCards);
  } else {
    favoritesEmpty.textContent = 'No favorites yet.';
  }
});
