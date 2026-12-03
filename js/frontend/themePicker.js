// js/frontend/themePicker.js
// Wires up every theme picker on the page: the avatar menu and
// Settings > Customization. Each picker is a group of radios marked
// data-theme-choice (values: system, light, dark).
//
// Picking an option applies and saves it right away through
// window.setTheme() from js/applyTheme.js, then checks the same option in
// every picker so they stay in sync.

const themeRadios = document.querySelectorAll('input[data-theme-choice]');

/** Checks the option that matches the current choice, in every picker. */
function showCurrentChoice() {
  const choice = window.getThemeChoice();
  themeRadios.forEach((radio) => {
    radio.checked = radio.value === choice;
  });
}

themeRadios.forEach((radio) => {
  radio.addEventListener('change', () => {
    window.setTheme(radio.value);
    showCurrentChoice();
  });
});

showCurrentChoice();
