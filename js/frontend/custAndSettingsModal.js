// js/frontend/custAndSettingsModal.js
// The Settings modal on My Shelf, with three tabs:
//   Profile   avatar, display name, bio   -> updateUserCard + updateBio
//   Privacy   private, friends or public  -> updateUserCard
//   Security  change password, delete account (Firebase Auth)
//
// Each tab saves only its own fields. users/{uid} must always have all
// three of displayName, avatarId and visibility, so each save sends all three:
// its own new values plus the saved values of the other tab's fields.
//
// Closing (X or Escape) with unsaved Profile or Privacy changes asks
// "Discard them?" first, on the tab that has them (so its Save button is
// right there). A click outside it works like the X.
import {signedInUser} from '../auth/signedInPage.js';
import {closeOnOutsideClick} from './dialogs.js';
import {
  changePassword,
  deleteAccount,
  getPasswordErrorMessage,
} from '../auth/auth.js';
import {
  getBio,
  getUserCard,
  updateBio,
  updateUserCard,
} from '../database/profile.js';
import {
  checkAccentColor,
  checkAvatarId,
  checkBio,
  checkDisplayName,
} from '../media/validate.js';
import {
  LANDING_PAGE,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PROFILE_CHANGED_EVENT,
  VISIBILITIES,
} from '../constants.js';
import {createStatusLine} from './display.js';

const modal = document.getElementById('settings-modal');
const tabs = modal.querySelectorAll('[role="tab"]');
const panels = modal.querySelectorAll('[role="tabpanel"]');
const discardBar = modal.querySelector('.settings-modal__discard');

const profileForm = document.getElementById('sm-panel-customization');
const privacyForm = document.getElementById('sm-panel-settings');
const passwordForm = document.getElementById('sm-password-form');
const deleteForm = document.getElementById('sm-delete-form');

const displayNameInput = document.getElementById('sm-display-name');
const bioInput = document.getElementById('sm-bio');

const profileStatus = createStatusLine(
  document.getElementById('sm-profile-status'),
);
const privacyStatus = createStatusLine(
  document.getElementById('sm-privacy-status'),
);
const passwordStatus = createStatusLine(
  document.getElementById('sm-password-status'),
);
const deleteStatus = createStatusLine(
  document.getElementById('sm-delete-status'),
);

// The profile as last loaded or saved: {displayName, avatarId, visibility,
// accentColor, bio}. null until it loads.
let saved = null;
let lastFocused = null;

// Shown after the Privacy tab saves.
const VISIBILITY_SAVED_MESSAGES = {
  [VISIBILITIES.PUBLIC]: 'Your shelf is now public.',
  [VISIBILITIES.FRIENDS]: 'Your shelf is now visible to friends only.',
  [VISIBILITIES.PRIVATE]: 'Your shelf is now private.',
};

// ---------------------------------------------------------------------------
// Reading the forms
// ---------------------------------------------------------------------------

/**
 * The Profile tab's values, the way they'd be saved.
 * @return {{avatarId: ?string, accentColor: ?string, displayName: string,
 *     bio: string}}
 */
function profileValues() {
  const avatar = profileForm.querySelector('input[name="sm-avatar"]:checked');
  const accent = profileForm.querySelector('input[name="sm-accent"]:checked');
  return {
    avatarId: avatar ? avatar.value : null,
    accentColor: accent ? accent.value : null,
    displayName: displayNameInput.value.trim(),
    bio: bioInput.value,
  };
}

/**
 * The Privacy tab's value.
 * @return {?string} 'public', 'friends' or 'private', or null if none is
 *     picked.
 */
function visibilityValue() {
  const picked = privacyForm.querySelector('input[name="sm-privacy"]:checked');
  return picked ? picked.value : null;
}

/**
 * Whether the Profile tab differs from what's saved.
 * @return {boolean}
 */
function profileChanged() {
  if (!saved) return false;
  const now = profileValues();
  return (
    now.avatarId !== saved.avatarId ||
    now.accentColor !== saved.accentColor ||
    now.displayName !== saved.displayName ||
    now.bio !== saved.bio
  );
}

/**
 * Whether the Privacy tab differs from what's saved.
 * @return {boolean}
 */
function privacyChanged() {
  return saved !== null && visibilityValue() !== saved.visibility;
}

/**
 * Turns each Save button on only when its tab has changes. Once nothing is
 * unsaved (after a save), the "Discard them?" prompt goes away too.
 */
function updateSaveButtons() {
  profileForm.querySelector('[type="submit"]').disabled = !profileChanged();
  privacyForm.querySelector('[type="submit"]').disabled = !privacyChanged();
  if (!profileChanged() && !privacyChanged()) discardBar.hidden = true;
}

// ---------------------------------------------------------------------------
// Filling the forms
// ---------------------------------------------------------------------------

/**
 * Updates the "0 / 30" counter under each field.
 */
function updateCounters() {
  modal.querySelectorAll('[data-counter-for]').forEach((counter) => {
    const field = document.getElementById(counter.dataset.counterFor);
    counter.textContent = `${field.value.length} / ${field.maxLength}`;
  });
}

/**
 * Puts the saved profile into the Profile and Privacy tabs.
 */
function fillForms() {
  profileForm.querySelectorAll('input[name="sm-avatar"]').forEach((radio) => {
    radio.checked = radio.value === saved.avatarId;
  });
  profileForm.querySelectorAll('input[name="sm-accent"]').forEach((radio) => {
    radio.checked = radio.value === saved.accentColor;
  });
  displayNameInput.value = saved.displayName;
  bioInput.value = saved.bio;

  privacyForm.querySelectorAll('input[name="sm-privacy"]').forEach((radio) => {
    radio.checked = radio.value === saved.visibility;
  });

  updateCounters();
  updateSaveButtons();
}

/**
 * Loads the profile from Firestore and fills the forms.
 */
async function loadProfile() {
  saved = null;
  updateSaveButtons();
  profileStatus.loading();
  try {
    const uid = signedInUser.uid;
    const [card, bio] = await Promise.all([getUserCard(uid), getBio(uid)]);
    saved = {...card, bio};
    fillForms();
    profileStatus.clear();
  } catch (error) {
    console.error('Could not load the profile', error);
    profileStatus.error("Couldn't load your profile. Close and try again.");
  }
}

/**
 * Tells the header, menu and profile card to show the new profile.
 */
function announceProfileChange() {
  document.dispatchEvent(new Event(PROFILE_CHANGED_EVENT));
}

// ---------------------------------------------------------------------------
// Tabs, opening and closing
// ---------------------------------------------------------------------------

/**
 * Shows one tab.
 * @param {string} name 'customization', 'settings' or 'security'.
 */
function selectTab(name) {
  tabs.forEach((tab) => {
    tab.setAttribute('aria-selected', String(tab.dataset.tab === name));
  });
  panels.forEach((panel) => {
    panel.hidden = panel.dataset.panel !== name;
  });
}

/**
 * Clears every message and the password fields.
 */
function resetMessages() {
  [profileStatus, privacyStatus, passwordStatus, deleteStatus].forEach(
    (status) => status.clear(),
  );
  passwordForm.reset();
  deleteForm.reset();
  discardBar.hidden = true;
}

/**
 * Opens the modal on a tab and loads the profile.
 * @param {string} tabName 'customization', 'settings' or 'security'.
 * @param {HTMLElement} trigger What opened it; focus goes back there.
 */
function openModal(tabName, trigger) {
  resetMessages();
  selectTab(tabName || 'customization');
  lastFocused = trigger;
  modal.showModal();
  loadProfile();
}

/**
 * Closes the modal and returns focus to what opened it. A theme color that
 * was only previewed (not saved) goes back to the saved one.
 */
function closeModal() {
  if (saved) window.setAccentColor(saved.accentColor);
  discardBar.hidden = true;
  modal.close();
  if (lastFocused) lastFocused.focus();
}

/**
 * The tabs with unsaved changes, by name ('customization' for Profile,
 * 'settings' for Privacy). Security saves right away, so it never has any.
 * @return {Array<string>}
 */
function tabsWithChanges() {
  const changed = [];
  if (profileChanged()) changed.push('customization');
  if (privacyChanged()) changed.push('settings');
  return changed;
}

/**
 * Asks "Discard them?" on a tab that has the unsaved changes, and names
 * the tabs. Without this, closing from another tab (e.g. Security) asked
 * about changes whose Save button wasn't on screen.
 */
function showDiscardPrompt() {
  const changed = tabsWithChanges();
  const current = [...tabs].find(
    (tab) => tab.getAttribute('aria-selected') === 'true',
  );
  if (!current || !changed.includes(current.dataset.tab)) {
    selectTab(changed[0]);
  }

  // The tab buttons' own text: "Profile", "Privacy".
  const names = [...tabs]
    .filter((tab) => changed.includes(tab.dataset.tab))
    .map((tab) => tab.textContent.trim());
  discardBar.querySelector('p').textContent =
    `You have unsaved changes in ${names.join(' and ')}. ` +
    'Save or discard them?';

  discardBar.hidden = false;
  modal.querySelector('[data-settings-keep]').focus();
}

/**
 * Closes the modal, or asks first if there are unsaved changes.
 */
function requestClose() {
  if (profileChanged() || privacyChanged()) {
    showDiscardPrompt();
  } else {
    closeModal();
  }
}

// Any element with data-open-settings="customization", "settings" or
// "security" opens it.
document.addEventListener('click', (e) => {
  const trigger = e.target.closest('[data-open-settings]');
  if (!trigger) return;
  e.preventDefault(); // the settings icon is a href="#" link
  openModal(trigger.dataset.openSettings, trigger);
});

tabs.forEach((tab) => {
  tab.addEventListener('click', () => selectTab(tab.dataset.tab));
});

modal
  .querySelector('[data-settings-close]')
  .addEventListener('click', requestClose);

// A click outside it: same as the X button.
closeOnOutsideClick(modal, requestClose);

// Escape: same as the X button.
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  requestClose();
});

modal.querySelector('[data-settings-keep]').addEventListener('click', () => {
  discardBar.hidden = true;
});

modal
  .querySelector('[data-settings-discard]')
  .addEventListener('click', closeModal);

// Typing or picking updates the counters and the Save buttons.
modal.addEventListener('input', () => {
  updateCounters();
  updateSaveButtons();
});

// ---------------------------------------------------------------------------
// Profile tab
// ---------------------------------------------------------------------------

// Picking a theme color shows it right away (a preview). Save profile
// keeps it; closing without saving puts the saved one back (closeModal).
profileForm.addEventListener('change', (e) => {
  if (e.target.name === 'sm-accent') window.setAccentColor(e.target.value);
});

profileForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  profileStatus.clear();
  if (!profileChanged()) return;

  const now = profileValues();
  const problem =
    checkAvatarId(now.avatarId) ||
    checkAccentColor(now.accentColor) ||
    checkDisplayName(now.displayName) ||
    checkBio(now.bio);
  if (problem) {
    profileStatus.error(problem);
    return;
  }

  const submit = profileForm.querySelector('[type="submit"]');
  submit.disabled = true;
  profileStatus.loading('Saving…');
  try {
    const uid = signedInUser.uid;
    const cardChanged =
      now.avatarId !== saved.avatarId ||
      now.accentColor !== saved.accentColor ||
      now.displayName !== saved.displayName;
    if (cardChanged) {
      await updateUserCard(uid, {
        displayName: now.displayName,
        avatarId: now.avatarId,
        accentColor: now.accentColor,
        visibility: saved.visibility, // the Privacy tab saves its own value
      });
      saved = {
        ...saved,
        displayName: now.displayName,
        avatarId: now.avatarId,
        accentColor: now.accentColor,
      };
    }
    if (now.bio !== saved.bio) {
      await updateBio(uid, now.bio);
      saved = {...saved, bio: now.bio};
    }
  } catch (error) {
    console.error('Could not save the profile', error);
    profileStatus.error("Couldn't save your profile. Please try again.");
    updateSaveButtons();
    announceProfileChange(); // in case the name or avatar saved first
    return;
  }

  // The trimmed name is what was saved, so show that.
  displayNameInput.value = saved.displayName;
  updateCounters();
  updateSaveButtons();
  profileStatus.success('Profile saved.');
  announceProfileChange();
});

// ---------------------------------------------------------------------------
// Privacy tab
// ---------------------------------------------------------------------------

privacyForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  privacyStatus.clear();
  if (!privacyChanged()) return;

  const visibility = visibilityValue();
  const submit = privacyForm.querySelector('[type="submit"]');
  submit.disabled = true;
  privacyStatus.loading('Saving…');
  try {
    await updateUserCard(signedInUser.uid, {
      displayName: saved.displayName, // the Profile tab saves its own values
      avatarId: saved.avatarId,
      visibility,
    });
    saved = {...saved, visibility};
  } catch (error) {
    console.error('Could not save privacy', error);
    privacyStatus.error(
      "Couldn't save your privacy setting. Please try again.",
    );
    updateSaveButtons();
    return;
  }

  updateSaveButtons();
  privacyStatus.success(VISIBILITY_SAVED_MESSAGES[visibility]);
  announceProfileChange();
});

// ---------------------------------------------------------------------------
// Security tab: change password
// ---------------------------------------------------------------------------

/**
 * Checks the change-password form.
 * @param {{currentPassword: string, newPassword: string,
 *     confirmPassword: string}} values The form values.
 * @return {?string} An error message, or null if it's fine.
 */
function checkPasswordForm({currentPassword, newPassword, confirmPassword}) {
  if (!currentPassword) return 'Enter your current password.';
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    return `New password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  }
  if (newPassword !== confirmPassword) return 'New passwords do not match.';
  if (newPassword === currentPassword) {
    return 'New password must be different from the current one.';
  }
  return null;
}

passwordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  passwordStatus.clear();

  const formData = new FormData(passwordForm);
  const values = {
    currentPassword: formData.get('currentPassword') || '',
    newPassword: formData.get('newPassword') || '',
    confirmPassword: formData.get('confirmPassword') || '',
  };
  const problem = checkPasswordForm(values);
  if (problem) {
    passwordStatus.error(problem);
    return;
  }

  const submit = passwordForm.querySelector('[type="submit"]');
  submit.disabled = true;
  passwordStatus.loading('Changing password…');
  try {
    await changePassword(values.currentPassword, values.newPassword);
    passwordForm.reset();
    passwordStatus.success('Password changed.');
  } catch (error) {
    console.error('Could not change the password', error);
    passwordStatus.error(getPasswordErrorMessage(error));
  } finally {
    submit.disabled = false;
  }
});

// ---------------------------------------------------------------------------
// Security tab: delete account
// ---------------------------------------------------------------------------

deleteForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  deleteStatus.clear();

  const password = new FormData(deleteForm).get('password') || '';
  if (!password) {
    deleteStatus.error('Enter your password to confirm.');
    return;
  }

  const submit = deleteForm.querySelector('[type="submit"]');
  submit.disabled = true;
  deleteStatus.loading('Deleting your account…');
  try {
    await deleteAccount(password);
  } catch (error) {
    console.error('Could not delete the account', error);
    deleteStatus.error(getPasswordErrorMessage(error));
    submit.disabled = false;
    return;
  }

  // onUserDeleted removes the rest. Leave without adding a history entry,
  // so Back doesn't return to a shelf that no longer exists.
  location.replace(LANDING_PAGE);
});
