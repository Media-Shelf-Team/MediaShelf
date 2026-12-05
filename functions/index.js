// Media Shelf Cloud Functions.
//
// The browser can't be trusted with API keys or with creating profiles and
// media logs, so that work happens here:
//   createUserProfile   sign-up: reserve the username, create the profile
//   searchMedia         search a category (cached, rate limited)
//   addMediaEntry       add a search result to the user's collection
//   sendFriendRequest   ask another user (by username) to be friends
//   respondToFriendRequest   accept or decline a request sent to you
//   removeFriend        stop being friends with someone
//   onUserDeleted       delete a user's data when their account is deleted

const {setGlobalOptions} = require('firebase-functions');
const {onCall, HttpsError} = require('firebase-functions/https');
const {onUserDeleted} = require('firebase-functions/identity');
const {defineSecret} = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');

const {
  MAX_QUERY_LENGTH,
  MAX_NOTES_LENGTH,
  MAX_SEARCH_PAGE,
  hasOnlyKeys,
  isValidUsername,
  isValidUid,
  isValidAvatarId,
  isValidCategory,
  isValidStatus,
  isValidRating,
  isValidLogDate,
  isValidNotes,
  isValidExternalId,
  isValidPage,
  todayUtc,
  normalizeQuery,
} = require('./lib/validate');
const {
  getCachedSearch,
  saveSearch,
  saveCreator,
  apiCacheRef,
  isFresh,
} = require('./lib/cache');
const {consumeRateLimit} = require('./lib/rateLimit');
const {friendRequestRef, friendRef, makeFriends} = require('./lib/friends');
const tmdb = require('./adapters/tmdb');
const openlibrary = require('./adapters/openlibrary');
const igdb = require('./adapters/igdb');
const musicbrainz = require('./adapters/musicbrainz');

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

// For cost control: at most 10 copies of each function running at once.
setGlobalOptions({maxInstances: 10});

// Start the Admin SDK. No config needed: Firebase provides the project and
// credentials when the function runs.
initializeApp();
const db = getFirestore();

// API keys, stored in Secret Manager (and functions/.secret.local for the
// emulator). Set them with: firebase functions:secrets:set NAME
const TMDB_READ_TOKEN = defineSecret('TMDB_READ_TOKEN');
const IGDB_CLIENT_ID = defineSecret('IGDB_CLIENT_ID');
const IGDB_CLIENT_SECRET = defineSecret('IGDB_CLIENT_SECRET');

// Which adapter searches each category.
const ADAPTERS = {
  movie: tmdb,
  show: tmdb,
  book: openlibrary,
  game: igdb,
  music: musicbrainz,
};

// How many results one search returns. 20 is one page from TMDB, and one
// call for the other APIs too, so it costs no extra API calls.
const SEARCH_RESULT_LIMIT = 20;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Builds the error the client receives. The optional reason goes in
 * err.details.reason so the client can tell errors with the same code apart
 * (e.g. 'username-taken' vs 'profile-exists').
 * @param {string} code HttpsError code, e.g. 'invalid-argument'.
 * @param {string} message Message shown to the user.
 * @param {string=} reason Optional machine-readable reason.
 * @return {HttpsError}
 */
function error(code, message, reason) {
  if (reason) {
    return new HttpsError(code, message, {reason: reason});
  }
  return new HttpsError(code, message);
}

/**
 * Creates a function the browser can call. It only runs for requests from
 * the real Media Shelf site (App Check) by a signed-in user whose email is
 * verified (so nobody can make a profile or log anything with an email
 * they don't own). The handler
 * gets the user's uid from their login token, never from the request data,
 * so nobody can act as another user.
 * @param {Object} options Extra options, e.g. {secrets: [...]}.
 * @param {function(string, *): *} handler (uid, data) => result
 * @return {CallableFunction}
 */
function callable(options, handler) {
  return onCall({enforceAppCheck: true, ...options}, (request) => {
    if (!request.auth) {
      throw error('unauthenticated', 'You must be signed in.');
    }
    if (request.auth.token.email_verified !== true) {
      throw error(
        'permission-denied',
        'Please verify your email first.',
        'email-not-verified',
      );
    }
    return handler(request.auth.uid, request.data);
  });
}

// ---------------------------------------------------------------------------
// createUserProfile
// ---------------------------------------------------------------------------

/**
 * createUserProfile
 *
 * Called once by the client right after the Firebase Auth account is
 * created. Reserves the username and creates the user's four profile
 * documents:
 *   usernames/{username}           {uid}
 *   users/{uid}                    {displayName, avatarId, visibility,
 *                                   username}
 *   users/{uid}/profile/details    {bio}
 *   users/{uid}/private/account    {username}
 *
 * Request data: {username, avatarId}
 * Returns: {username}
 *
 * Errors (code / details.reason):
 *   unauthenticated                     not signed in
 *   invalid-argument                    bad or extra fields
 *   already-exists / 'username-taken'   someone already has this username;
 *                                       the client deletes the new account
 *   already-exists / 'profile-exists'   this account already has a profile
 */
exports.createUserProfile = callable({}, async (uid, data) => {
  // 1. Check the request.
  if (!hasOnlyKeys(data, ['username', 'avatarId'])) {
    throw error('invalid-argument', 'Invalid sign-up data.');
  }

  const username = data.username;
  const avatarId = data.avatarId;

  if (!isValidUsername(username)) {
    throw error(
      'invalid-argument',
      'Username must be 3–30 characters: lowercase letters, numbers, and ' +
        'underscores.',
    );
  }
  if (!isValidAvatarId(avatarId)) {
    throw error('invalid-argument', 'Please choose an avatar.');
  }

  // 2. The four documents this function creates.
  const usernameRef = db.doc(`usernames/${username}`);
  const userRef = db.doc(`users/${uid}`);
  const detailsRef = db.doc(`users/${uid}/profile/details`);
  const accountRef = db.doc(`users/${uid}/private/account`);

  // 3. Read and write in one transaction, so two people can't claim the
  //    same username at the same moment.
  await db.runTransaction(async (tx) => {
    const [usernameDoc, userDoc] = await tx.getAll(usernameRef, userRef);

    if (userDoc.exists) {
      throw error(
        'already-exists',
        'This account already has a profile.',
        'profile-exists',
      );
    }
    if (usernameDoc.exists) {
      throw error(
        'already-exists',
        'That username is already taken. Please choose another.',
        'username-taken',
      );
    }

    // create() fails if the document already exists, so nothing can be
    // overwritten.
    tx.create(usernameRef, {uid: uid});
    tx.create(userRef, {
      displayName: username, // starts as the username; editable later
      avatarId: avatarId,
      visibility: 'private', // new collections start private
      username: username, // public and read-only, so friends can find you
    });
    tx.create(detailsRef, {bio: ''});
    tx.create(accountRef, {username: username});
  });

  // 4. Tell the client which username it got.
  return {username: username};
});

// ---------------------------------------------------------------------------
// searchMedia
// ---------------------------------------------------------------------------

/**
 * searchMedia
 *
 * Searches one category by title. Returns cached results when it can;
 * otherwise calls the API (within the rate limit) and caches what it finds
 * for 30 days.
 *
 * Request data: {category, query, page}
 *   page is optional (default 1), 1 to MAX_SEARCH_PAGE (5). Each page is
 *   the next 20 results, for the "Load more" button.
 * Returns: {results: [{externalId, title, creator, year, coverImageUrl}],
 *     hasMore, fromCache}
 *   Up to 20 results. An empty list on page 1 means "No results found".
 *   hasMore is true when the API gave a full page and page is below
 *   MAX_SEARCH_PAGE, so another page may have more.
 *   creator is filled in for books, games and music; it is null for movies
 *   and shows, because TMDB's search doesn't include it (addMediaEntry looks
 *   it up instead).
 *
 * Errors (code):
 *   unauthenticated      not signed in
 *   invalid-argument     bad category, search text or page, or extra fields
 *   resource-exhausted   'Too many requests, try again shortly.'
 *   unavailable          the API is down or sent bad data
 */
exports.searchMedia = callable(
  {secrets: [TMDB_READ_TOKEN, IGDB_CLIENT_ID, IGDB_CLIENT_SECRET]},
  async (uid, data) => {
    // 1. Check the request.
    if (!hasOnlyKeys(data, ['category', 'query', 'page'])) {
      throw error('invalid-argument', 'Invalid search request.');
    }

    const category = data.category;
    if (!isValidCategory(category)) {
      throw error('invalid-argument', 'Unknown media category.');
    }

    const query = normalizeQuery(data.query);
    if (query === null) {
      throw error(
        'invalid-argument',
        `Search text must be 1–${MAX_QUERY_LENGTH} characters.`,
      );
    }

    const page = data.page === undefined ? 1 : data.page;
    if (!isValidPage(page)) {
      throw error(
        'invalid-argument',
        `Page must be a whole number from 1 to ${MAX_SEARCH_PAGE}.`,
      );
    }

    // 2. Use the cache if we already have this page of this search.
    const cached = await getCachedSearch(db, category, query, page);
    if (cached !== null) {
      return {
        results: cached.results,
        hasMore: cached.hasMore,
        fromCache: true,
      };
    }

    // 3. Use up one call from the API's rate limit.
    const adapter = ADAPTERS[category];
    await consumeRateLimit(db, adapter.name);

    // 4. Call the API, and drop results the adapter marked as unusable.
    const secrets = {
      tmdbReadToken: TMDB_READ_TOKEN.value(),
      igdbClientId: IGDB_CLIENT_ID.value(),
      igdbClientSecret: IGDB_CLIENT_SECRET.value(),
    };
    const found = await adapter.search(
      category,
      query,
      SEARCH_RESULT_LIMIT,
      page,
      secrets,
    );
    const results = found
      .filter((result) => result !== null)
      .slice(0, SEARCH_RESULT_LIMIT);

    // A full page from the API (counting unusable results too) means there
    // may be another one.
    const hasMore =
      found.length >= SEARCH_RESULT_LIMIT && page < MAX_SEARCH_PAGE;

    // 5. Save the results for next time. If saving fails, the search still
    //    worked, so log it instead of failing. Empty results aren't saved,
    //    so new titles show up as soon as the API has them.
    if (results.length > 0) {
      try {
        await saveSearch(
          db,
          category,
          adapter.name,
          query,
          page,
          results,
          hasMore,
        );
      } catch (err) {
        logger.error('Failed to cache search results', err);
      }
    }

    return {results: results, hasMore: hasMore, fromCache: false};
  },
);

// ---------------------------------------------------------------------------
// addMediaEntry
// ---------------------------------------------------------------------------

/**
 * Finds the creator for a movie or show the first time it's added, and
 * saves it in apiCache so later adds of the same title can reuse it.
 *
 * This must never stop the add: if TMDB is down, the rate limit is used
 * up, or anything else goes wrong, the log is saved with creator: null. A
 * failed lookup isn't saved, so the next add of that title tries again.
 * @param {string} category 'movie' or 'show'.
 * @param {string} externalId The title's TMDB ID.
 * @return {Promise<?string>} The creator's name, or null.
 */
async function lookUpTmdbCreator(category, externalId) {
  let creator;
  try {
    await consumeRateLimit(db, tmdb.name);
    creator = await tmdb.lookupCreator(category, externalId, {
      tmdbReadToken: TMDB_READ_TOKEN.value(),
    });
  } catch (err) {
    logger.warn('Creator lookup failed; saving the log without it', {
      category: category,
      externalId: externalId,
      error: err.message,
    });
    return null;
  }

  // Saving to the cache is a bonus; the add still works if it fails.
  try {
    await saveCreator(db, category, externalId, creator);
  } catch (err) {
    logger.error('Failed to cache the creator', err);
  }
  return creator;
}

/**
 * addMediaEntry
 *
 * Adds a title to the user's collection. The title, creator and cover come
 * from apiCache (saved there by searchMedia), never from the client, so
 * users can't make up their own titles, names or image links. For movies
 * and shows, the creator (director / show creator) is looked up from TMDB
 * the first time anyone adds the title, then reused from apiCache.
 *
 * Request data: {category, externalId, status, rating?, date?, notes?}
 *   status   'completed', 'in_progress' or 'planned'
 *   rating   whole number 1-5, or null/left out for "not rated"
 *   date     'YYYY-MM-DD', the day it was watched/read/played; not in the
 *            future (up to one day past today's UTC date is allowed, for
 *            time zones east of UTC). Left out = today's UTC date.
 *   notes    up to 500 characters; left out = ''
 *
 * Returns the new entry:
 *   {id, category, source, externalId, title, creator, coverImageUrl,
 *    status, rating, date, notes}
 *
 * Errors (code / details.reason):
 *   unauthenticated                              not signed in
 *   invalid-argument                             bad or extra fields
 *   failed-precondition / 'no-profile'           the user has no profile
 *   already-exists / 'already-in-collection'     'Already in your collection'
 *   failed-precondition / 'search-again'         the title's cache entry is
 *                                                missing or expired
 */
exports.addMediaEntry = callable(
  {secrets: [TMDB_READ_TOKEN]},
  async (uid, data) => {
    // 1. Check the request.
    const allowedKeys = [
      'category',
      'externalId',
      'status',
      'rating',
      'date',
      'notes',
    ];
    if (!hasOnlyKeys(data, allowedKeys)) {
      throw error('invalid-argument', 'Invalid request.');
    }

    const category = data.category;
    const externalId = data.externalId;
    const status = data.status;
    // Optional fields get their default when they're left out.
    const rating = data.rating === undefined ? null : data.rating;
    const date = data.date === undefined ? todayUtc() : data.date;
    const notes = data.notes === undefined ? '' : data.notes;

    if (!isValidCategory(category)) {
      throw error('invalid-argument', 'Unknown media category.');
    }
    if (!isValidExternalId(externalId)) {
      throw error('invalid-argument', 'Invalid title ID.');
    }
    if (!isValidStatus(status)) {
      throw error(
        'invalid-argument',
        'Status must be Completed, In progress, or Planned.',
      );
    }
    if (!isValidRating(rating)) {
      throw error(
        'invalid-argument',
        'Rating must be a whole number from 1 to 5.',
      );
    }
    if (!isValidLogDate(date)) {
      throw error(
        'invalid-argument',
        'Date must be a real day (YYYY-MM-DD) and not in the future.',
      );
    }
    if (!isValidNotes(notes)) {
      throw error(
        'invalid-argument',
        `Notes must be ${MAX_NOTES_LENGTH} characters or fewer.`,
      );
    }

    // 2. The documents this function reads and writes.
    const entryId = `${category}_${externalId}`; // e.g. movie_603
    const userRef = db.doc(`users/${uid}`);
    const entryRef = db.doc(`users/${uid}/mediaEntries/${entryId}`);
    const cacheRef = apiCacheRef(db, category, externalId);

    // 3. Movies and shows: if nobody has looked up this title's creator yet,
    //    do it now. It happens before the transaction because a transaction
    //    may run more than once, and we only want one TMDB call.
    //    - A creator saved as null means "TMDB doesn't list one", so we only
    //      look up when the field is missing altogether.
    //    - These reads only skip a TMDB call that can't lead to a new log;
    //      the transaction below still makes every check.
    let lookedUpCreator;
    if (ADAPTERS[category] === tmdb) {
      const [userDoc, entryDoc, cacheDoc] = await db.getAll(
        userRef,
        entryRef,
        cacheRef,
      );
      const cached = cacheDoc.data();
      const canAdd = userDoc.exists && !entryDoc.exists && isFresh(cached);
      if (canAdd && cached.creator === undefined) {
        lookedUpCreator = await lookUpTmdbCreator(category, externalId);
      }
    }

    // 4. Check and write in one transaction, so two clicks on Add can't both
    //    create the entry.
    return db.runTransaction(async (tx) => {
      const [userDoc, entryDoc, cacheDoc] = await tx.getAll(
        userRef,
        entryRef,
        cacheRef,
      );

      if (!userDoc.exists) {
        throw error(
          'failed-precondition',
          'Your profile is not set up yet.',
          'no-profile',
        );
      }

      // Checked before the cache, so a duplicate never asks the user to
      // search again.
      if (entryDoc.exists) {
        throw error(
          'already-exists',
          'Already in your collection',
          'already-in-collection',
        );
      }

      const cached = cacheDoc.data();
      if (!isFresh(cached)) {
        throw error(
          'failed-precondition',
          'Please search for this title again.',
          'search-again',
        );
      }

      // Use the creator we just looked up, otherwise the cached one, and
      // null if there's neither.
      let creator = cached.creator === undefined ? null : cached.creator;
      if (lookedUpCreator !== undefined) {
        creator = lookedUpCreator;
      }

      const entry = {
        category: category,
        source: ADAPTERS[category].name,
        externalId: externalId,
        title: cached.title,
        creator: creator,
        coverImageUrl: cached.coverImageUrl,
        status: status,
        rating: rating,
        date: date,
        notes: notes,
      };

      // createdAt is set by Firestore's clock when the write happens, so the
      // client can't fake it.
      tx.create(entryRef, {
        ...entry,
        createdAt: FieldValue.serverTimestamp(),
      });

      return {id: entryId, ...entry};
    });
  },
);

// ---------------------------------------------------------------------------
// sendFriendRequest
// ---------------------------------------------------------------------------

/**
 * sendFriendRequest
 *
 * Asks another user, found by their username, to be friends. Creates
 * friendRequests/{uid}_{theirUid}. If they had already asked you, the two
 * of you become friends right away instead.
 *
 * Request data: {username}
 * Returns: {status: 'sent'}       the request is waiting for them
 *          {status: 'accepted'}   they had asked you, so you're now friends
 *
 * Errors (code / details.reason):
 *   unauthenticated                       not signed in
 *   invalid-argument                      bad or extra fields
 *   failed-precondition / 'no-profile'    the caller has no profile
 *   not-found / 'user-not-found'          nobody has that username
 *   invalid-argument / 'self-request'     it's the caller's own username
 *   already-exists / 'already-friends'    they're already friends
 *   already-exists / 'already-sent'       the caller already asked them
 */
exports.sendFriendRequest = callable({}, async (uid, data) => {
  // 1. Check the request.
  if (!hasOnlyKeys(data, ['username'])) {
    throw error('invalid-argument', 'Invalid friend request.');
  }
  const username = data.username;
  if (!isValidUsername(username)) {
    throw error('invalid-argument', 'That is not a valid username.');
  }

  // 2. Read and write in one transaction, so two requests sent at the same
  //    moment can't both be created.
  return db.runTransaction(async (tx) => {
    const [usernameDoc, userDoc] = await tx.getAll(
      db.doc(`usernames/${username}`),
      db.doc(`users/${uid}`),
    );

    if (!userDoc.exists) {
      throw error(
        'failed-precondition',
        'Finish creating your profile first.',
        'no-profile',
      );
    }
    if (!usernameDoc.exists) {
      throw error('not-found', 'No user has that username.', 'user-not-found');
    }
    const theirUid = usernameDoc.data().uid;
    if (theirUid === uid) {
      throw error(
        'invalid-argument',
        "You can't send a friend request to yourself.",
        'self-request',
      );
    }

    const [friendDoc, sentDoc, receivedDoc] = await tx.getAll(
      friendRef(db, uid, theirUid),
      friendRequestRef(db, uid, theirUid),
      friendRequestRef(db, theirUid, uid),
    );

    if (friendDoc.exists) {
      throw error(
        'already-exists',
        "You're already friends.",
        'already-friends',
      );
    }
    if (sentDoc.exists) {
      throw error(
        'already-exists',
        'You already sent them a friend request.',
        'already-sent',
      );
    }

    // They already asked us, so asking back means yes.
    if (receivedDoc.exists) {
      makeFriends(db, tx, theirUid, uid);
      return {status: 'accepted'};
    }

    tx.create(friendRequestRef(db, uid, theirUid), {
      from: uid,
      to: theirUid,
      createdAt: FieldValue.serverTimestamp(),
    });
    return {status: 'sent'};
  });
});

// ---------------------------------------------------------------------------
// respondToFriendRequest
// ---------------------------------------------------------------------------

/**
 * respondToFriendRequest
 *
 * Accepts or declines a friend request sent to the caller. Only the person
 * the request was sent to can answer it, because the request is looked up
 * as friendRequests/{fromUid}_{uid}, using the caller's own uid.
 *
 * Request data: {fromUid, accept}   accept is true or false
 * Returns: {status: 'accepted'} or {status: 'declined'}
 *
 * Errors (code / details.reason):
 *   unauthenticated                   not signed in
 *   invalid-argument                  bad or extra fields
 *   not-found / 'request-not-found'   no request from that user
 */
exports.respondToFriendRequest = callable({}, async (uid, data) => {
  // 1. Check the request.
  if (!hasOnlyKeys(data, ['fromUid', 'accept'])) {
    throw error('invalid-argument', 'Invalid request.');
  }
  const fromUid = data.fromUid;
  const accept = data.accept;
  if (!isValidUid(fromUid) || typeof accept !== 'boolean') {
    throw error('invalid-argument', 'Invalid request.');
  }

  // 2. Read and write in one transaction, so the request can't be answered
  //    twice.
  const requestRef = friendRequestRef(db, fromUid, uid);
  return db.runTransaction(async (tx) => {
    const requestDoc = await tx.get(requestRef);
    if (!requestDoc.exists) {
      throw error(
        'not-found',
        'That friend request no longer exists.',
        'request-not-found',
      );
    }

    if (accept) {
      makeFriends(db, tx, fromUid, uid);
      return {status: 'accepted'};
    }

    tx.delete(requestRef);
    return {status: 'declined'};
  });
});

// ---------------------------------------------------------------------------
// removeFriend
// ---------------------------------------------------------------------------

/**
 * removeFriend
 *
 * Ends a friendship: removes each user from the other's friends list in
 * one batch, so it's never left half removed. Removing someone who isn't a
 * friend does nothing, so calling it twice is fine.
 *
 * Request data: {friendUid}
 * Returns: {}
 *
 * Errors (code):
 *   unauthenticated    not signed in
 *   invalid-argument   bad or extra fields
 */
exports.removeFriend = callable({}, async (uid, data) => {
  if (!hasOnlyKeys(data, ['friendUid']) || !isValidUid(data.friendUid)) {
    throw error('invalid-argument', 'Invalid request.');
  }
  const friendUid = data.friendUid;

  const batch = db.batch();
  batch.delete(friendRef(db, uid, friendUid));
  batch.delete(friendRef(db, friendUid, uid));
  await batch.commit();

  return {};
});

// ---------------------------------------------------------------------------
// onUserDeleted
// ---------------------------------------------------------------------------

/**
 * onUserDeleted
 *
 * Runs automatically when a Firebase Auth account is deleted. The Settings
 * page deletes the Auth account; this function removes everything else:
 *   1. the username reservation, so someone else can use the name
 *   2. the user, from each of their friends' friends lists
 *   3. friend requests the user sent or received
 *   4. users/{uid} and everything under it (profile, account, media logs,
 *      their own friends list)
 *
 * retry: true means a failed run is tried again until it works. That's safe
 * because deleting something twice does no harm.
 *
 * Only runs for accounts deleted one at a time, not bulk deletes.
 */
exports.onUserDeleted = onUserDeleted({retry: true}, async (event) => {
  const uid = event.data.uid;

  // 1. Free the username. Finding it by uid works even if the user's
  //    private/account document is missing.
  const usernames = await db
    .collection('usernames')
    .where('uid', '==', uid)
    .get();
  for (const usernameDoc of usernames.docs) {
    await usernameDoc.ref.delete();
  }

  // 2. Take the user out of each friend's list. This reads the user's own
  //    list, so it has to happen before step 4 deletes it.
  const friends = await db.collection(`users/${uid}/friends`).get();
  for (const friendDoc of friends.docs) {
    await friendRef(db, friendDoc.id, uid).delete();
  }

  // 3. Delete friend requests the user sent or received.
  const sent = await db
    .collection('friendRequests')
    .where('from', '==', uid)
    .get();
  const received = await db
    .collection('friendRequests')
    .where('to', '==', uid)
    .get();
  for (const requestDoc of [...sent.docs, ...received.docs]) {
    await requestDoc.ref.delete();
  }

  // 4. Delete users/{uid} and all of its subcollections.
  await db.recursiveDelete(db.doc(`users/${uid}`));

  logger.info('Deleted user data', {uid: uid});
});
