// Verify-email page script.
//
// Signed-in users whose email isn't verified are sent here (by sign-up,
// signedInPage.js and finishSignup.js). Until it's verified, the rules and
// Cloud Functions refuse everything, so this page doesn't touch Firestore.
//
// 1. If the email is already verified (e.g. the link was clicked in
//    another tab), go on (step 3).
// 2. Otherwise send the email (unless one was sent in the last minute) and
//    show the buttons: check again, resend, start over (right after sign-up
//    only), log out.
// 3. Once verified: if the username and avatar from the sign-up form were
//    remembered (pendingProfile.js), create the profile here and go to My
//    Shelf. finish-signup.html only opens if that fails (e.g. the username
//    was taken), or with nothing remembered; it also sends users who
//    already have a profile to My Shelf.
import {
  checkEmailVerified,
  deleteCurrentUser,
  logout,
  requireSignedInUser,
  sendVerificationEmail,
  showError,
  showMessage,
} from './auth.js';
import {clearPendingProfile, loadPendingProfile} from './pendingProfile.js';
import {forgetSignedIn} from './signedInFlag.js';
import {createUserProfile, getFunctionErrorReason} from '../functions.js';
import {FINISH_SIGNUP_PAGE, HOME_PAGE, SIGNUP_PAGE} from '../constants.js';

// Wait this long before sending another email. Firebase also limits how
// many it sends, so this keeps people from hitting that limit by accident.
const RESEND_WAIT_MS = 60 * 1000;
const SENT_AT_KEY = 'verificationSentAt';

const errorElement = document.getElementById('verify-error');
const successElement = document.getElementById('verify-success');
const checkButton = document.getElementById('verify-check');
const resendButton = document.getElementById('verify-resend');
const startOverButton = document.getElementById('verify-start-over');
const logoutButton = document.querySelector('.logout-button');

/**
 * Clears both message boxes.
 */
function clearMessages() {
  showError(errorElement, '');
  showMessage(successElement, '');
}

/**
 * Whether an email was sent less than RESEND_WAIT_MS ago (in this tab).
 * @return {boolean}
 */
function sentRecently() {
  const sentAt = Number(sessionStorage.getItem(SENT_AT_KEY));
  return Date.now() - sentAt < RESEND_WAIT_MS;
}

/**
 * Turns the Resend button off until RESEND_WAIT_MS after the last email.
 */
function waitBeforeResend() {
  const sentAt = Number(sessionStorage.getItem(SENT_AT_KEY));
  const waitMs = Math.max(0, sentAt + RESEND_WAIT_MS - Date.now());
  resendButton.disabled = true;
  setTimeout(() => {
    resendButton.disabled = false;
  }, waitMs);
}

/**
 * Sends the verification email and shows whether it worked.
 * @param {boolean} showSent Whether to say "sent" (not on page load, where
 *     the text above already says so).
 */
async function sendEmail(showSent) {
  clearMessages();
  resendButton.disabled = true;
  try {
    await sendVerificationEmail();
  } catch (error) {
    console.error('Could not send the verification email', error);
    const message =
      error.code === 'auth/too-many-requests'
        ? 'Too many emails sent. Please wait a few minutes and try again.'
        : "We couldn't send the email. Please try again.";
    showError(errorElement, message);
    resendButton.disabled = false;
    return;
  }
  sessionStorage.setItem(SENT_AT_KEY, String(Date.now()));
  waitBeforeResend();
  if (showSent) {
    showMessage(successElement, 'Sent. Check your inbox and spam folder.');
  }
}

/**
 * Creates the profile from the remembered picks. 'profile-exists' means it
 * already exists (e.g. a retried request went through), so that counts.
 * @param {{username: string, avatarId: string}} picks
 * @return {Promise<boolean>} Whether the user has a profile now.
 */
async function createProfile({username, avatarId}) {
  try {
    await createUserProfile(username, avatarId);
    return true;
  } catch (error) {
    if (getFunctionErrorReason(error) === 'profile-exists') return true;
    console.error('createUserProfile failed', error);
    return false;
  }
}

/**
 * The email is verified: create the profile and go to My Shelf. Without
 * remembered picks, or if creating it fails, go to finish-signup.html,
 * which tries again with the picks filled in and shows why it failed.
 * @param {string} uid The signed-in user's ID.
 */
async function goOn(uid) {
  const picks = loadPendingProfile(uid);
  if (!picks) {
    location.replace(FINISH_SIGNUP_PAGE);
    return;
  }
  clearMessages();
  checkButton.disabled = true;
  checkButton.textContent = 'Creating your shelf...';
  if (await createProfile(picks)) {
    clearPendingProfile();
    location.replace(HOME_PAGE);
  } else {
    location.replace(FINISH_SIGNUP_PAGE);
  }
}

/**
 * Goes on if the email is verified now; otherwise says it isn't yet.
 */
async function checkAgain() {
  clearMessages();
  checkButton.disabled = true;
  try {
    if (await checkEmailVerified()) {
      goOn(user.uid);
      return;
    }
    showError(
      errorElement,
      'Not verified yet. Click the link in the email, then try again.',
    );
  } catch (error) {
    console.error('Could not check the email', error);
    showError(errorElement, "We couldn't check. Please try again.");
  }
  checkButton.disabled = false;
}

/**
 * Like checkEmailVerified, but a failed check (e.g. no network) counts as
 * "not yet", so the page still shows and the user can try again.
 * @return {Promise<boolean>}
 */
async function isVerifiedOnLoad() {
  try {
    return await checkEmailVerified();
  } catch (error) {
    console.error('Could not check the email', error);
    return false;
  }
}

/**
 * Deletes the unverified account and goes back to sign-up, so a mistyped
 * email isn't left "in use". If that fails, logs out instead.
 */
async function startOver() {
  clearMessages();
  startOverButton.disabled = true;
  clearPendingProfile();
  try {
    await deleteCurrentUser();
    forgetSignedIn();
    location.replace(SIGNUP_PAGE);
  } catch (error) {
    console.error('Could not delete the unverified account', error);
    logout();
  }
}

// Start: signed-out visitors go to log in.
const user = await requireSignedInUser();
if (user) {
  document.getElementById('verify-email-address').textContent = user.email;
  // Only someone who just signed up on this browser can start over; for
  // an older account it would delete their profile and logs.
  startOverButton.hidden = !loadPendingProfile(user.uid);
  document.documentElement.removeAttribute('data-auth');

  if (await isVerifiedOnLoad()) {
    goOn(user.uid);
  } else if (sentRecently()) {
    waitBeforeResend();
  } else {
    sendEmail(false);
  }
}

checkButton.addEventListener('click', checkAgain);
resendButton.addEventListener('click', () => sendEmail(true));
startOverButton.addEventListener('click', startOver);
logoutButton.addEventListener('click', () => {
  logoutButton.disabled = true;
  logout();
});
