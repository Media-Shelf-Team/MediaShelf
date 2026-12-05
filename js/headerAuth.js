// js/headerAuth.js
// Header buttons on pages that don't load Firebase (landing and About).
// Shows "My Shelf" to signed-in users and "Log in / Sign up" to everyone
// else, using the "signed in" note from js/auth/signedInFlag.js.
//
// A plain script (not a module) placed right after the header, so it runs
// before the page is drawn and the buttons never flicker:
//
//   <script src="js/headerAuth.js"></script>

(function () {
  // Same key as SIGNED_IN_KEY in js/auth/signedInFlag.js.
  const SIGNED_IN_KEY = 'signedIn';

  let isSignedIn = false;
  try {
    // localStorage with "Keep me signed in", sessionStorage without.
    isSignedIn =
      localStorage.getItem(SIGNED_IN_KEY) === 'true' ||
      sessionStorage.getItem(SIGNED_IN_KEY) === 'true';
  } catch (e) {
    // Storage blocked; treat the visitor as signed out.
  }

  document.querySelectorAll('[data-signed-out]').forEach((el) => {
    el.hidden = isSignedIn;
  });
  document.querySelectorAll('[data-signed-in]').forEach((el) => {
    el.hidden = !isSignedIn;
  });
})();
