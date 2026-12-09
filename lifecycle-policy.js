/** Fixed run bounds: stop verification after five minutes; allow one minute for cleanup. */
module.exports = Object.freeze({ RUN_TIMEOUT_MS: 300000, RUN_LEASE_MS: 360000, CLEANUP_TIMEOUT_MS: 5000 });
