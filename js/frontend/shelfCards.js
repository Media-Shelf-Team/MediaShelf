// Builds the shelf's HTML elements: log cards, month sections and the empty
// message. Everything is made with createElement and textContent, never
// innerHTML, because titles and creators come from outside APIs.
import {MAX_RATING} from '../constants.js';
import {categoryLabel, setCover, statusLabel} from './display.js';
import {parseLogDate} from '../media/validate.js';
import {createHeartIcon, favoriteTitle} from './favorite.js';

/**
 * Makes an element with a class and (optionally) text.
 * @param {string} tag Tag name, e.g. 'p'.
 * @param {string} className Class name.
 * @param {string=} text Text content.
 * @return {HTMLElement}
 */
function make(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/**
 * "Oct 21" for a log date.
 * @param {string} date 'YYYY-MM-DD'
 * @return {string}
 */
function shortDate(date) {
  return parseLogDate(date).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

/**
 * "October 2026" for a month key.
 * @param {string} monthKey 'YYYY-MM'
 * @return {string}
 */
export function monthTitle(monthKey) {
  return parseLogDate(`${monthKey}-01`).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

/**
 * The star rating, or null when the log isn't rated.
 * @param {?number} rating 1-5 or null.
 * @return {?HTMLElement}
 */
export function buildStars(rating) {
  if (rating === null || rating === undefined) return null;
  const stars = make('span', 'stars', '★'.repeat(MAX_RATING));
  stars.dataset.rating = String(rating);
  stars.setAttribute('role', 'img');
  stars.setAttribute('aria-label', `${rating} out of ${MAX_RATING} stars`);
  return stars;
}

/**
 * Adds a blurred copy of the cover art behind the cover. CSS fades it in as
 * a glow when the card is hovered. Skipped when there's no cover image.
 * @param {HTMLElement} cover The card's .cover element.
 * @param {?string} url The cover image URL.
 */
function addCoverGlow(cover, url) {
  if (!url) return;
  const glow = make('img', 'cover__glow');
  glow.alt = '';
  glow.setAttribute('aria-hidden', 'true');
  glow.loading = 'lazy';
  glow.decoding = 'async';
  glow.referrerPolicy = 'no-referrer';
  glow.addEventListener('error', () => glow.remove(), {once: true});
  glow.src = url;
  cover.append(glow);
}

/**
 * One log as a card (or a row, in list view).
 * @param {Object} entry A log from listEntries(): {id, category, title,
 *     creator, coverImageUrl, status, rating, date, ...}.
 * @param {{heart: (string|undefined)}=} options
 *     heart  'button' on your own shelf: a heart on every card that
 *            marks a favorite. 'badge' on someone else's shelf: a filled
 *            heart on their favorites only, just for show. Leave out for
 *            no heart.
 * @return {HTMLLIElement}
 */
export function buildCard(entry, {heart = ''} = {}) {
  const item = make('li', 'media-item');
  item.dataset.entryId = entry.id;

  const cover = make('div', 'cover');
  cover.append(make('span', 'badge', categoryLabel(entry.category)));
  setCover(cover, entry.coverImageUrl);
  addCoverGlow(cover, entry.coverImageUrl);

  // The title is a button; CSS stretches its click area over the whole
  // card. shelf.js opens the Edit log dialog when it's clicked.
  const open = make('button', 'media-item__open', entry.title);
  open.type = 'button';
  const title = make('p', 'media-item__title');
  title.append(open);

  const body = make('div', 'media-item__body');
  body.append(title);
  if (entry.creator) {
    body.append(make('p', 'media-item__creator', entry.creator));
  }

  const meta = make('p', 'media-item__meta');
  const stars = buildStars(entry.rating);
  if (stars) {
    const dot = make('span', 'media-item__dot', '·');
    dot.setAttribute('aria-hidden', 'true');
    meta.append(stars, dot);
  }
  meta.append(make('span', 'media-item__date', shortDate(entry.date)));
  body.append(meta);

  const status = make('p', 'media-item__status', statusLabel(entry.status));
  status.dataset.status = entry.status;
  body.append(status);

  item.append(cover, body);
  if (heart === 'button') item.append(buildFavoriteButton(entry));
  if (heart === 'badge' && entry.favorite) item.append(buildFavoriteBadge());
  return item;
}

/**
 * The heart in a card's top-right corner. shelf.js saves the click; CSS
 * shows it on hover, and always once it's a favorite.
 * @param {Object} entry The log.
 * @return {HTMLButtonElement}
 */
function buildFavoriteButton(entry) {
  const isFavorite = Boolean(entry.favorite);
  const button = make('button', 'media-item__favorite');
  button.type = 'button';
  button.title = favoriteTitle(isFavorite);
  button.setAttribute('aria-label', `Favorite: ${entry.title}`);
  button.setAttribute('aria-pressed', String(isFavorite));
  button.append(createHeartIcon());
  return button;
}

/**
 * A filled heart on someone else's favorite, in the same spot as the
 * button but not clickable (clicks go through to the card).
 * @return {HTMLSpanElement}
 */
function buildFavoriteBadge() {
  const badge = make(
    'span',
    'media-item__favorite media-item__favorite--badge',
  );
  badge.setAttribute('role', 'img');
  badge.setAttribute('aria-label', 'Favorite');
  badge.title = 'Favorite';
  badge.append(createHeartIcon());
  return badge;
}

/**
 * The "Clear filters" button shown next to the filter pills on the first
 * heading, and in the "nothing matches" message. shelf.js clears the
 * filters when any .shelf-clear-filters is clicked.
 * @return {HTMLButtonElement}
 */
export function buildClearFiltersButton() {
  const button = make('button', 'shelf-clear-filters', 'Clear filters');
  button.type = 'button';
  return button;
}

/**
 * A section of cards with a heading, e.g. "October 2026  8 logged".
 * @param {string} id A unique id for the heading.
 * @param {string} title The heading text.
 * @param {Array<Object>} entries The logs in this section, in order.
 * @param {{card: (Object|undefined), rating: (string|undefined),
 *     status: (string|undefined), favorites: (boolean|undefined)}=} options
 *     card       passed to buildCard() for each log.
 *     rating     a rating filter in use, as its label ('4 stars'),
 *     status     a status filter in use ('completed', ...) and
 *     favorites  whether the Favorites filter is on: shown as pills at
 *                the right end of the heading, with Clear filters.
 * @return {HTMLElement}
 */
export function buildSection(
  id,
  title,
  entries,
  {card = {}, rating = '', status = '', favorites = false} = {},
) {
  const section = make('section', 'month');
  section.setAttribute('aria-labelledby', id);

  const heading = make('h2', 'month__title', title);
  heading.id = id;
  heading.append(' ', make('span', 'month__count', `${entries.length} logged`));
  const pills = make('span', 'month__filters');
  if (rating) pills.append(make('span', 'month__filter', rating));
  if (status) {
    const pill = make('span', 'month__filter', statusLabel(status));
    pill.dataset.status = status;
    pills.append(pill);
  }
  if (favorites) {
    pills.append(
      make('span', 'month__filter month__filter--favorite', 'Favorites'),
    );
  }
  if (pills.childElementCount > 0) {
    pills.append(buildClearFiltersButton());
    heading.append(pills);
  }

  const list = make('ul', 'media-grid');
  list.append(...entries.map((entry) => buildCard(entry, card)));

  section.append(heading, list);
  return section;
}

/**
 * The message shown when there's nothing to list.
 * @param {string} message e.g. "Your shelf is empty. Log something!"
 * @param {boolean} withLogButton Whether to add a "+ Log Media" button.
 * @param {string=} category The category the button should open Log Media
 *     on (e.g. 'music'); leave out for the default (Film).
 * @return {HTMLElement}
 */
export function buildEmptyState(message, withLogButton, category = '') {
  const box = make('div', 'shelf__empty');
  box.append(make('p', 'shelf__empty-text', message));
  if (withLogButton) {
    // logModal.js opens the Log Media modal for any [data-open-log], on
    // the type named in it (if any).
    const button = make('button', 'btn btn--primary', '+ Log Media');
    button.type = 'button';
    button.dataset.openLog = category;
    box.append(button);
  }
  return box;
}
