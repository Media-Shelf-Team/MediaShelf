// Marking a log as a favorite: the heart on shelf cards (shelf.js) and in
// the log details (editModal.js). Saving tells the page with
// SHELF_CHANGED_EVENT, so the shelf, the Favorites card and the counts
// update.
import {updateEntry} from '../database/entries.js';
import {SHELF_CHANGED_EVENT} from '../constants.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Same heart as the one in the log details (main-page.html).
const HEART_PATH =
  'M12 20.5s-7.6-4.6-9.4-9.3C1.3 7.9 3.6 4.5 7.1 4.5c2 0 3.6 1.1 4.9 ' +
  '2.9 1.3-1.8 2.9-2.9 4.9-2.9 3.5 0 5.8 3.4 4.5 6.7-1.8 4.7-9.4 ' +
  '9.3-9.4 9.3z';

/**
 * Marks or unmarks a log as a favorite, then announces the change.
 * @param {string} uid The signed-in user's ID.
 * @param {Object} entry The log.
 * @param {boolean} favorite true to mark it, false to unmark it.
 * @return {Promise<Object>} The log with the new favorite value.
 */
export async function saveFavorite(uid, entry, favorite) {
  await updateEntry(uid, entry.id, {favorite});
  const updated = {...entry, favorite};
  document.dispatchEvent(
    new CustomEvent(SHELF_CHANGED_EVENT, {detail: {updated}}),
  );
  return updated;
}

/**
 * The heart outline. CSS fills it in for a favorite.
 * @return {SVGSVGElement}
 */
export function createHeartIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', HEART_PATH);
  svg.append(path);
  return svg;
}

/**
 * Tooltip text for a heart button.
 * @param {boolean} isFavorite
 * @return {string}
 */
export function favoriteTitle(isFavorite) {
  return isFavorite ? 'Remove from favorites' : 'Add to favorites';
}
