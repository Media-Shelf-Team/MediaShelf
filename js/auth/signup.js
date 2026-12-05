// Sign-up page script.
//
// 1. Checks the form (username, avatar, passwords).
// 2. Creates the Firebase Auth account.
// 3. Remembers the username and avatar in the browser (pendingProfile.js)
//    and goes to the verify-email page, which sends the verification email.
//
// The profile (and the username) is only created after the email is
// verified: finishSignup.js does that with what was remembered here.
import {
  getAuthErrorMessage,
  redirectIfSignedIn,
  signup,
  showError,
} from './auth.js';
import {savePendingProfile} from './pendingProfile.js';
import {checkAvatarId, checkUsername} from '../media/validate.js';

import {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  MAX_EMAIL_LENGTH,
  VERIFY_EMAIL_PAGE,
} from '../constants.js';

redirectIfSignedIn();

const signUpForm = document.getElementById('signup-form');
const errorElement = document.getElementById('signup-error');
const submitButton = signUpForm.querySelector('button[type="submit"]');
const submitLabel = submitButton.textContent;

/**
 * Turns the submit button off while a sign-up is running, and back on.
 * @param {boolean} busy Whether a sign-up is in progress.
 */
function setBusy(busy) {
  submitButton.disabled = busy;
  submitButton.textContent = busy ? 'Creating your account...' : submitLabel;
  signUpForm.setAttribute('aria-busy', String(busy));
}

/**
 * Checks the form values. Returns an error message, or null if they're fine.
 * @param {{username: string, avatarId: ?string, email: string,
 *     password: string, confirmPassword: string}} values The form values.
 * @return {?string}
 */
function checkForm({username, avatarId, email, password, confirmPassword}) {
  const profileError = checkUsername(username) || checkAvatarId(avatarId);
  if (profileError) {
    return profileError;
  }
  if (email.trim().length > MAX_EMAIL_LENGTH) {
    return `Email must be ${MAX_EMAIL_LENGTH} characters or fewer.`;
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  }
  return null;
}

signUpForm.addEventListener('submit', async (event) => {
  // Prevent the default form submission behavior
  event.preventDefault();

  // Clear any previous error messages
  showError(errorElement, '');

  // Get the form data values
  const formData = new FormData(signUpForm);
  const values = {
    username: (formData.get('username') || '').trim().toLowerCase(),
    avatarId: formData.get('avatar'),
    email: formData.get('email') || '',
    password: formData.get('password') || '',
    confirmPassword: formData.get('confirmPassword') || '',
  };

  const formError = checkForm(values);
  if (formError) {
    showError(errorElement, formError);
    return;
  }

  // Disable the submit button to prevent multiple submissions
  setBusy(true);

  // 1. Create the Firebase Auth account.
  let credential;
  try {
    credential = await signup(values.email, values.password);
  } catch (error) {
    showError(errorElement, getAuthErrorMessage(error));
    setBusy(false);
    return;
  }

  // 2. Remember the picks for after the email is verified, then go verify.
  savePendingProfile(credential.user.uid, values.username, values.avatarId);
  location.replace(VERIFY_EMAIL_PAGE);
});
