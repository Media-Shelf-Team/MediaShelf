// The Date field in Log Media and in a log's Edit step: a button showing
// the date ("Dec 5, 2026") that opens our own calendar, in the same style
// as the shelf's Sort and Filters menus (popover.js). The value itself is
// in a hidden <input name="date"> as YYYY-MM-DD, so saving and checking
// work as before.
//
// The calendar shows one month: < and > change it, today is outlined, the
// picked day is filled, and days after the latest allowed one (today: a
// log can't be in the future) can't be picked. Everything is built with
// createElement, never innerHTML.
import {initPopover} from './popover.js';
import {
  parseLogDate,
  toLocalDateString,
  todayLocal,
} from '../media/validate.js';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * Makes an element with a class and (optionally) text.
 * @param {string} tag Tag name, e.g. 'button'.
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
 * "Dec 5, 2026" for a date.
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
 * A month-change button (< or >).
 * @param {number} step -1 for the month before, 1 for the month after.
 * @return {HTMLButtonElement}
 */
function createStepButton(step) {
  const button = make('button', 'date-picker__step', step < 0 ? '‹' : '›');
  button.type = 'button';
  button.setAttribute('aria-label', step < 0 ? 'Previous month' : 'Next month');
  button.dataset.step = String(step);
  return button;
}

/**
 * Turns a hidden date input into a calendar picker.
 * @param {HTMLInputElement} input The hidden <input name="date"> inside a
 *     .date-picker (see main-page.html).
 * @return {{setDate: function(string, string)}} setDate(date, latest)
 *     shows a date and sets the latest day that can be picked (both
 *     'YYYY-MM-DD').
 */
export function createDatePicker(input) {
  const root = input.closest('.date-picker');
  const toggle = root.querySelector('.popover__toggle');
  const text = root.querySelector('.date-picker__text');
  const panel = root.querySelector('.date-picker__panel');
  const popover = initPopover(root);

  let latest = todayLocal(); // the last day that can be picked
  let month = new Date(); // any day in the month being shown

  // The calendar's parts. Only the title and the days change from month to
  // month; the < > buttons stay, so a click on them doesn't count as a
  // click outside the panel.
  const title = make('p', 'date-picker__title');
  const previous = createStepButton(-1);
  const next = createStepButton(1);
  const header = make('div', 'date-picker__header');
  header.append(previous, title, next);
  const weekdays = make('div', 'date-picker__weekdays');
  weekdays.setAttribute('aria-hidden', 'true');
  weekdays.append(...WEEKDAYS.map((day) => make('span', '', day)));
  const days = make('div', 'date-picker__days');
  panel.append(header, weekdays, days);

  /**
   * One day of the shown month, as a button.
   * @param {number} dayNumber 1-31.
   * @return {HTMLButtonElement}
   */
  function createDay(dayNumber) {
    const date = toLocalDateString(
      new Date(month.getFullYear(), month.getMonth(), dayNumber),
    );
    const button = make('button', 'date-picker__day', String(dayNumber));
    button.type = 'button';
    button.dataset.date = date;
    button.setAttribute('aria-label', fullDate(date));
    button.setAttribute('aria-pressed', String(date === input.value));
    if (date === todayLocal()) button.setAttribute('aria-current', 'date');
    button.disabled = date > latest;
    return button;
  }

  /**
   * Draws the shown month.
   */
  function render() {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    title.textContent = month.toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });

    // Blank cells before the 1st, so it lands on its weekday.
    const blanks = new Date(year, monthIndex, 1).getDay();
    const dayCount = new Date(year, monthIndex + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < blanks; i++) cells.push(make('span', ''));
    for (let day = 1; day <= dayCount; day++) cells.push(createDay(day));
    days.replaceChildren(...cells);

    // No paging past the month of the latest day.
    const firstOfNext = toLocalDateString(new Date(year, monthIndex + 1, 1));
    next.disabled = firstOfNext > latest;
  }

  /**
   * Puts the calendar on the screen right below the field, or above it if
   * there's no room below. It's fixed to the screen so the dialog's
   * scrolling middle can't cut it off or hide it behind the footer.
   */
  function placePanel() {
    const field = toggle.getBoundingClientRect();
    const height = panel.offsetHeight;
    const gap = 8;
    let top = field.bottom + gap;
    if (top + height > window.innerHeight && field.top - gap - height > 0) {
      top = field.top - gap - height;
    }
    panel.style.top = `${top}px`;
    panel.style.left = `${field.left}px`;
  }

  /**
   * Shows a date on the button and stores it in the hidden input.
   * @param {string} date 'YYYY-MM-DD'
   */
  function showDate(date) {
    input.value = date;
    text.textContent = fullDate(date);
  }

  // Opening starts on the month of the picked date. (popover.js has
  // already shown the panel, so it can be measured and placed.)
  toggle.addEventListener('click', () => {
    if (panel.hidden) return;
    month = parseLogDate(input.value || latest);
    render();
    placePanel();
  });

  // Fixed to the screen, the calendar would drift away from the field if
  // the dialog scrolled or the window resized, so close it instead.
  const closeIfOpen = () => {
    if (!panel.hidden) popover.close();
  };
  document.addEventListener('scroll', closeIfOpen, true);
  window.addEventListener('resize', closeIfOpen);

  panel.addEventListener('click', (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      month = new Date(
        month.getFullYear(),
        month.getMonth() + Number(step.dataset.step),
        1,
      );
      render();
      return;
    }
    const day = e.target.closest('[data-date]');
    if (!day || day.disabled) return;
    showDate(day.dataset.date);
    popover.close();
    toggle.focus();
  });

  return {
    setDate(date, latestDay) {
      latest = latestDay;
      showDate(date);
      popover.close();
    },
  };
}
