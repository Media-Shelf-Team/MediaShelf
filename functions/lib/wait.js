// A pause, for code that has to wait before trying again (rateLimit.js and
// http.js use it).

/**
 * Waits the given time.
 * @param {number} ms How long to wait, in milliseconds.
 * @return {Promise<void>} Resolves when the time is up.
 */
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {wait};
