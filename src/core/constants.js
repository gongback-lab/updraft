/**
 * UPDRAFT — scoring constants.
 *
 * Kept in their own module so scoring.js stays importable from tests without
 * pulling the whole config table (and so the renderer can read the same cap).
 */

/** Heat is an integer 0‥40; 5 heat = +0.25 multiplier. */
export const HEAT_MAX = 40;
