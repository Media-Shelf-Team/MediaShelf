// Builds the rows for friends and friend requests. Used by the
// Friends card and Friend Requests card on My Shelf (friendsSidebar.js) and
// by the Friends page (friendsPage.js).
//
// A "person" is what js/database/friends.js returns: a user's public card
// plus their uid, e.g. {uid, displayName, username, avatarId,
// accentColor, sentAt}.
//
// Each person's avatar and name link to their shelf (main-page.html?u=).
//
// Everything is built with createElement and textContent (see
// .eslintrc.js).
import {HOME_PAGE} from '../constants.js';
import {avatarSrc} from './display.js';
import {buildStars} from './shelfCards.js';

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

/**
 * Creates an element with a class and, optionally, text.
 * @param {string} tag e.g. 'p'.
 * @param {string} className The class to give it.
 * @param {string=} text Its text.
 * @return {HTMLElement}
 */
function createEl(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/**
 * A round avatar picture with a ring in that person's theme color (see
 * [data-accent] in css/theme.css). alt is '' because the name is shown
 * next to it.
 * @param {{avatarId: string, accentColor: string}} person From their card.
 * @param {string} className The class to give it.
 * @return {HTMLImageElement}
 */
function createAvatar(person, className) {
  const img = createEl('img', className);
  img.src = avatarSrc(person.avatarId);
  img.dataset.accent = person.accentColor;
  img.alt = '';
  img.loading = 'lazy';
  return img;
}

/**
 * The link to a user's shelf.
 * @param {string} uid The user's ID.
 * @return {string} e.g. 'main-page.html?u=abc123'
 */
function shelfUrl(uid) {
  return `${HOME_PAGE}?u=${encodeURIComponent(uid)}`;
}

/**
 * "@username", or '' for a card made before usernames were on the card.
 * @param {Object} person From js/database/friends.js.
 * @return {string}
 */
function handleText(person) {
  return person.username ? `@${person.username}` : '';
}

/**
 * When a request was sent: "Sent today", "Sent yesterday", "Sent 3 days
 * ago".
 * @param {?Date} sentAt null while the server time isn't in yet.
 * @return {string}
 */
export function sentText(sentAt) {
  if (!sentAt) return 'Sent just now';
  const oneDay = 24 * 60 * 60 * 1000;
  const daysAgo = Math.round((Date.now() - sentAt.getTime()) / oneDay);
  const relative = new Intl.RelativeTimeFormat(undefined, {numeric: 'auto'});
  return `Sent ${relative.format(-daysAgo, 'day')}`;
}

/**
 * A small square button with an icon: a check mark or an X.
 * @param {string} icon 'check' or 'cross'.
 * @param {string} label What the button does, for screen readers.
 * @param {string} className The class to give it.
 * @return {HTMLButtonElement}
 */
function createIconButton(icon, label, className) {
  const button = createEl('button', className);
  button.type = 'button';
  button.setAttribute('aria-label', label);

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svgNs, 'path');
  path.setAttribute(
    'd',
    icon === 'check' ? 'M5 12.5l4.5 4.5L19 7' : 'M6 6l12 12M18 6L6 18',
  );
  svg.append(path);
  button.append(svg);
  return button;
}

/**
 * Runs a button's action with every given button turned off, so it can't
 * be clicked twice. The buttons come back on only if the action fails (on
 * success the list is reloaded and the row replaced).
 * @param {HTMLButtonElement[]} buttons The row's buttons.
 * @param {function(): Promise<*>} action What the click does.
 */
async function runOnce(buttons, action) {
  buttons.forEach((b) => (b.disabled = true));
  try {
    await action();
  } catch (error) {
    buttons.forEach((b) => (b.disabled = false));
  }
}

/**
 * Avatar, name and @username, side by side, linking to their shelf.
 * @param {Object} person From js/database/friends.js.
 * @param {string=} extraText A second small line, e.g. "Sent 2 days ago".
 * @return {HTMLAnchorElement}
 */
function createPersonInfo(person, extraText) {
  const info = createEl('a', 'person');
  info.href = shelfUrl(person.uid);
  info.append(createAvatar(person, 'person__avatar'));

  const text = createEl('div', 'person__text');
  text.append(createEl('p', 'person__name', person.displayName));
  const handle = handleText(person);
  if (handle) text.append(createEl('p', 'person__handle', handle));
  if (extraText) text.append(createEl('p', 'person__meta', extraText));
  info.append(text);

  return info;
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/**
 * An incoming friend request with Accept (check) and Decline (X) buttons.
 * Each handler should throw if it fails, so the buttons come back on.
 * @param {Object} person The sender.
 * @param {{onAccept: function(): Promise<*>,
 *     onDecline: function(): Promise<*>}} handlers
 * @return {HTMLLIElement}
 */
export function createRequestRow(person, handlers) {
  const row = createEl('li', 'person-row');
  row.append(createPersonInfo(person, sentText(person.sentAt)));

  const accept = createIconButton(
    'check',
    `Accept friend request from ${person.displayName}`,
    'icon-btn icon-btn--accept',
  );
  const decline = createIconButton(
    'cross',
    `Decline friend request from ${person.displayName}`,
    'icon-btn',
  );
  const buttons = [accept, decline];
  accept.addEventListener('click', () => runOnce(buttons, handlers.onAccept));
  decline.addEventListener('click', () => runOnce(buttons, handlers.onDecline));

  const actions = createEl('div', 'person-row__actions');
  actions.append(accept, decline);
  row.append(actions);
  return row;
}

/**
 * A friend request the signed-in user sent, marked Pending.
 * @param {Object} person Who it was sent to.
 * @return {HTMLLIElement}
 */
export function createSentRow(person) {
  const row = createEl('li', 'person-row');
  row.append(createPersonInfo(person, sentText(person.sentAt)));
  row.append(createEl('span', 'pending-tag', 'Pending'));
  return row;
}

/**
 * A friend with a Remove button. onRemove should throw if it fails (or is
 * cancelled), so the button comes back on.
 * @param {Object} person The friend.
 * @param {function(): Promise<*>} onRemove What Remove does.
 * @return {HTMLLIElement}
 */
export function createFriendRow(person, onRemove) {
  const row = createEl('li', 'person-row');
  row.append(createPersonInfo(person));

  const remove = createEl('button', 'btn btn--outline btn--small', 'Remove');
  remove.type = 'button';
  remove.setAttribute('aria-label', `Remove ${person.displayName}`);
  remove.addEventListener('click', () => runOnce([remove], onRemove));

  row.append(remove);
  return row;
}

/**
 * The small line under a friend's name in the My Shelf Friends card: what
 * they logged last ("Dune" and its stars), or why that can't show.
 * @param {Object} person The friend, with `latestLog` (see
 *     createFriendActivityRow).
 * @return {?HTMLElement} null when their latest log couldn't be loaded.
 */
function createLatestLogLine(person) {
  if (person.visibility === 'private') {
    return createEl('p', 'person__meta', 'Private shelf');
  }
  if (person.latestLog === undefined) return null;
  if (person.latestLog === null) {
    return createEl('p', 'person__meta', 'Nothing logged yet');
  }

  const line = createEl('p', 'person__meta person__latest');
  line.append(createEl('span', 'person__latest-title', person.latestLog.title));
  const stars = buildStars(person.latestLog.rating);
  if (stars) line.append(stars);
  return line;
}

/**
 * A friend in the My Shelf Friends card: avatar, name and their latest
 * log, linking to their shelf.
 * @param {Object} person The friend, plus `latestLog`: their newest log,
 *     null if they have none, or undefined if it couldn't be loaded.
 * @return {HTMLLIElement}
 */
export function createFriendActivityRow(person) {
  const link = createEl('a', 'person');
  link.href = shelfUrl(person.uid);
  link.title = handleText(person) || person.displayName;
  link.append(createAvatar(person, 'person__avatar'));

  const text = createEl('div', 'person__text');
  text.append(createEl('p', 'person__name', person.displayName));
  const latest = createLatestLogLine(person);
  if (latest) text.append(latest);
  link.append(text);

  const row = createEl('li', 'person-row');
  row.append(link);
  return row;
}

/**
 * Fills a list with one item per person, or shows its empty message.
 * @param {HTMLElement} listEl The <ul>.
 * @param {?HTMLElement} emptyEl Shown when there's nobody; may be null.
 * @param {Array<Object>} people From js/database/friends.js.
 * @param {function(Object): HTMLElement} buildItem e.g. createSentRow.
 */
export function showPeople(listEl, emptyEl, people, buildItem) {
  listEl.replaceChildren(...people.map(buildItem));
  listEl.hidden = people.length === 0;
  if (emptyEl) emptyEl.hidden = people.length > 0;
}
