// This file is for shared authentication helpers such as error messages, routing, and firebase config import.
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  sendEmailVerification,
  reload,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from 'https://www.gstatic.com/firebasejs/13.0.0/firebase-auth.js';
import {auth} from '../firebase-config.js';

import {MIN_PASSWORD_LENGTH, LOGIN_PAGE, HOME_PAGE} from '../constants.js';
import {
  forgetSignedIn,
  isSignedInNoted,
  rememberSignedIn,
} from './signedInFlag.js';

// Firebase error codes. Maps Firebase auth error codes to user-friendly messages.
const ERROR_MESSAGES = {
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/weak-password': `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
  'auth/email-already-in-use': 'Email is already in use.',
  'auth/invalid-email': 'Invalid email address.',
  'auth/user-not-found': 'Invalid email or password.',
  'auth/too-many-requests':
    'Too many unsuccessful login attempts. Please try again later.',
  'auth/network-request-failed':
    'Network error. Please check your internet connection and try again.',
  'auth/wrong-password': 'Incorrect email or password.',
};
// Generic error message for unknown errors so that the user sees a friendly message even if the error code is not recognized.
const GENERIC_ERROR_MESSAGE = 'An unknown error occurred.';

/**
 * Returns a user-friendly error message for a given Firebase auth error code.
 * If the error code is not recognized, it returns a generic error message.
 * @param {Object} error - The Firebase auth error object.
 * @return {string} - The user-friendly error message.
 */
export function getAuthErrorMessage(error) {
  return ERROR_MESSAGES[error.code] || GENERIC_ERROR_MESSAGE;
}

/**
 * Sets how long the next sign-in lasts: until Log out (keepAfterClose), or
 * only until the browser is closed. Firebase's default is until Log out,
 * which leaves a shared computer signed in to someone else's account.
 * @param {boolean} keepAfterClose Whether "Keep me signed in" is ticked.
 * @return {Promise<void>}
 */
function keepSignedIn(keepAfterClose) {
  const persistence = keepAfterClose
    ? browserLocalPersistence
    : browserSessionPersistence;
  return setPersistence(auth, persistence);
}

/**
 * Signup a new user with email and password. The new account is signed in
 * only until the browser is closed (they can choose "Keep me signed in"
 * on their next login).
 * @param {string} email - The user's email address.
 * @param {string} password - The user's password.
 * @return {Promise} - A promise that resolves with the user credentials if successful, or rejects with an error.
 */
export async function signup(email, password) {
  await keepSignedIn(false);
  const credential = await createUserWithEmailAndPassword(
    auth,
    email.trim(),
    password,
  );
  rememberSignedIn(false);
  return credential;
}

// Shown when createUserProfile fails for a reason the user can't fix by
// changing the form (network, App Check, server error).
const PROFILE_ERROR_MESSAGE =
  "We couldn't finish creating your account. Please try again.";

/**
 * Returns a user-friendly message for a createUserProfile error (see
 * js/functions.js). The server's own message is shown for errors the user
 * can fix (bad username, username taken); everything else gets a generic
 * message.
 * @param {Object} error The error thrown by createUserProfile.
 * @return {string}
 */
export function getProfileErrorMessage(error) {
  const userFixable = [
    'functions/invalid-argument',
    'functions/already-exists',
  ];
  if (error && userFixable.includes(error.code) && error.message) {
    return error.message;
  }
  return PROFILE_ERROR_MESSAGE;
}

/**
 * Deletes the signed-in user's Firebase Auth account. Used to undo a
 * sign-up whose profile couldn't be created, so the email can be used
 * again. onUserDeleted cleans up anything left in Firestore.
 * @return {Promise<void>}
 */
export function deleteCurrentUser() {
  return deleteUser(auth.currentUser);
}

/**
 * Emails the signed-in user a link that verifies their email address.
 * @return {Promise<void>} Rejects with auth/too-many-requests if too many
 *     were sent recently.
 */
export function sendVerificationEmail() {
  return sendEmailVerification(auth.currentUser);
}

/**
 * Asks Firebase whether the signed-in user has clicked the link yet. If
 * they have, also gets a fresh login token: the rules and Cloud Functions
 * read "verified" from the token, and the old one still says "not
 * verified".
 * @return {Promise<boolean>} Whether the email is verified.
 */
export async function checkEmailVerified() {
  const user = auth.currentUser;
  await reload(user);
  if (!user.emailVerified) return false;
  await user.getIdToken(true);
  return true;
}

/**
 * Checks the signed-in user's password again. Firebase requires this before
 * changing the password or deleting the account.
 * @param {string} password The user's current password.
 * @return {Promise<void>} Rejects with auth/invalid-credential if it's wrong.
 */
async function reauthenticate(password) {
  const user = auth.currentUser;
  const credential = EmailAuthProvider.credential(user.email, password);
  await reauthenticateWithCredential(user, credential);
}

/**
 * Changes the signed-in user's password.
 * @param {string} currentPassword Their current password.
 * @param {string} newPassword The new password.
 * @return {Promise<void>}
 */
export async function changePassword(currentPassword, newPassword) {
  await reauthenticate(currentPassword);
  await updatePassword(auth.currentUser, newPassword);
}

/**
 * Deletes the signed-in user's account after checking their password. The
 * onUserDeleted Cloud Function then deletes their username and everything
 * under users/{uid}.
 * @param {string} password Their current password.
 * @return {Promise<void>}
 */
export async function deleteAccount(password) {
  await reauthenticate(password);
  await deleteUser(auth.currentUser);
  forgetSignedIn();
}

/**
 * Like getAuthErrorMessage, but for forms that only ask for a password
 * (change password, delete account), where "email or password" would be
 * confusing.
 * @param {Object} error The Firebase auth error.
 * @return {string}
 */
export function getPasswordErrorMessage(error) {
  const wrongPassword = ['auth/invalid-credential', 'auth/wrong-password'];
  if (error && wrongPassword.includes(error.code)) {
    return 'Incorrect password.';
  }
  if (error && error.code === 'auth/too-many-requests') {
    return 'Too many tries. Please wait a few minutes and try again.';
  }
  return getAuthErrorMessage(error);
}

/**
 * Signs the current user out without leaving the page.
 * @return {Promise<void>}
 */
export async function signOutQuietly() {
  await signOut(auth);
  forgetSignedIn();
}

/**
 * Sign in an existing user with email and password.
 * @param {string} email - The user's email address.
 * @param {string} password - The user's password.
 * @param {boolean} keepAfterClose Whether "Keep me signed in" is ticked:
 *     stay signed in after the browser closes.
 * @return {Promise} - A promise that resolves with the user credentials if successful, or rejects with an error.
 */
export async function login(email, password, keepAfterClose) {
  await keepSignedIn(keepAfterClose);
  const credential = await signInWithEmailAndPassword(
    auth,
    email.trim(),
    password,
  );
  rememberSignedIn(keepAfterClose);
  return credential;
}

/**
 * Logs out the current user and redirects to the login page.
 */
export async function logout() {
  await signOut(auth);
  forgetSignedIn();
  location.replace(LOGIN_PAGE);
}

/**
 * Sends a password reset email to the specified email address.
 * @param {string} email - The user's email address.
 * @return {Promise} - A promise that resolves if the email was sent successfully, or rejects with an error.
 */
export function resetPassword(email) {
  return sendPasswordResetEmail(auth, email.trim());
}

/**
 * Resolves with the current user (or null) once Firebase has restored the
 * session. Also updates the "signed in" note the header uses on pages
 * without Firebase (see signedInFlag.js).
 * @return {Promise<?Object>}
 */
export function getCurrentUser() {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      // Signed in but no note (e.g. it was cleared): add one that lasts
      // until the browser closes, the safe choice.
      if (user && !isSignedInNoted()) {
        rememberSignedIn(false);
      } else if (!user) {
        forgetSignedIn();
      }
      resolve(user);
    });
  });
}

/**
 * Ensures that a user is signed in. If not, redirects to the login page.
 * @return {Promise<?Object>} - The currently signed-in user, or null if redirected.
 */
export async function requireSignedInUser() {
  const user = await getCurrentUser();
  if (!user) {
    location.replace(LOGIN_PAGE);
  }
  return user;
}

/**
 * Redirect if a user is already signed in.
 * @return {Promise<?Object>} - The currently signed-in user redirected if already signed in, or null if not signed in.
 */
export async function redirectIfSignedIn() {
  const user = await getCurrentUser();
  if (user) {
    location.replace(HOME_PAGE);
  }
  return user;
}

/**
 * Shows a message in a form's message box (error or success), or hides the
 * box when the message is ''.
 * @param {HTMLElement} element - The message box.
 * @param {string} message - The message to show, or '' to hide the box.
 */
export function showMessage(element, message) {
  if (element) {
    element.textContent = message;
    element.hidden = !message;
  }
}

/**
 * Shows an error message inside the form's error box ('' hides it).
 * @param {HTMLElement} element - The error box.
 * @param {string} message - The error message to display.
 */
export function showError(element, message) {
  showMessage(element, message);
}
