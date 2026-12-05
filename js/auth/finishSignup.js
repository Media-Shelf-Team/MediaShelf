// Finish-signup page script.
//
// For a signed-in user with a verified email but no profile. verifyEmail.js
// creates the profile itself and only sends users here when that failed
// (e.g. the username was taken in the meantime) or when the sign-up picks
// weren't remembered (another browser). signedInPage.js also sends users
// without a profile here.
//
// With remembered picks (pendingProfile.js), the form is filled in and
// tried once more, which shows why it failed. Then they fix the username
// or avatar here, or log out.
import {
  getProfileErrorMessage,
  logout,
  requireSignedInUser,
  showError,
} from './auth.js';
import {clearPendingProfile, loadPendingProfile} from './pendingProfile.js';
import {createUserProfile, getFunctionErrorReason} from '../functions.js';
import {getUserCard} from '../database/profile.js';
import {checkAvatarId, checkUsername} from '../media/validate.js';
import {HOME_PAGE, VERIFY_EMAIL_PAGE} from '../constants.js';

const form = document.getElementById('finish-signup-form');
const errorElement = document.getElementById('finish-signup-error');
const submitButton = form.querySelector('button[type="submit"]');
const submitLabel = submitButton.textContent;
const logoutButton = document.querySelector('.logout-button');

/**
 * Whether the user already has a profile. If the check fails, show the
 * form anyway: createUserProfile answers 'profile-exists' if they do.
 * @param {string} uid The signed-in user's ID.
 * @return {Promise<boolean>}
 */
async function hasProfile(uid) {
  try {
    return (await getUserCard(uid)) !== null;
  } catch (error) {
    console.error('Could not check for a profile', error);
    return false;
  }
}

/**
 * Turns the submit button off while the profile is being created.
 * @param {boolean} busy Whether a request is in progress.
 */
function setBusy(busy) {
  submitButton.disabled = busy;
  submitButton.textContent = busy ? 'Creating your shelf...' : submitLabel;
  form.setAttribute('aria-busy', String(busy));
}

/**
 * Puts the remembered picks into the form, so a failed try only needs the
 * part that went wrong fixed.
 * @param {{username: string, avatarId: string}} picks
 */
function fillForm({username, avatarId}) {
  form.elements.username.value = username;
  const avatar = form.querySelector(
    `input[name="avatar"][value="${avatarId}"]`,
  );
  if (avatar) avatar.checked = true;
}

/**
 * Creates the profile and goes to My Shelf, or shows why it couldn't.
 * @param {string} username Already lowercased.
 * @param {string} avatarId One of AVATAR_IDS.
 */
async function createProfile(username, avatarId) {
  showError(errorElement, '');
  const formError = checkUsername(username) || checkAvatarId(avatarId);
  if (formError) {
    showError(errorElement, formError);
    return;
  }

  setBusy(true);
  try {
    await createUserProfile(username, avatarId);
  } catch (error) {
    // 'profile-exists' means a profile was made after all, so carry on.
    if (getFunctionErrorReason(error) !== 'profile-exists') {
      console.error('createUserProfile failed', error);
      showError(errorElement, getProfileErrorMessage(error));
      setBusy(false);
      return;
    }
  }
  clearPendingProfile();
  location.replace(HOME_PAGE);
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = new FormData(form);
  const username = (formData.get('username') || '').trim().toLowerCase();
  createProfile(username, formData.get('avatar'));
});

logoutButton.addEventListener('click', () => {
  logoutButton.disabled = true;
  logout();
});

// Start: signed-out visitors go to log in; unverified emails go to verify
// first; users who already have a profile go to My Shelf. Everyone else
// sees the form, and it's sent right away if the picks were remembered.
const user = await requireSignedInUser();
if (user && !user.emailVerified) {
  location.replace(VERIFY_EMAIL_PAGE);
} else if (user && (await hasProfile(user.uid))) {
  clearPendingProfile();
  location.replace(HOME_PAGE);
} else if (user) {
  document.documentElement.removeAttribute('data-auth');
  const picks = loadPendingProfile(user.uid);
  if (picks) {
    fillForm(picks);
    createProfile(picks.username, picks.avatarId);
  }
}
