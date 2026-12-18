export const X_HOSTNAMES = [
  'x.com',
  'www.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.x.com',
  'mobile.twitter.com',
] as const;

export const XUF_ROOT_ID = 'xuf-root';
export const UNFOLLOWERS_PER_PAGE = 50;
export const WHITELISTED_RESULTS_STORAGE_KEY = 'xuf_whitelisted-results';
export const THEME_STORAGE_KEY = 'xuf_theme';
export const TIMINGS_STORAGE_KEY = 'xuf_timings';
export const FAILED_SESSION_STORAGE_KEY = '__UF_FAILED';

// TIMING CONSTANTS (X DOM automation pacing)
export const DEFAULT_TIME_BETWEEN_SEARCH_CYCLES = 500;
export const DEFAULT_TIME_TO_WAIT_AFTER_FIVE_SEARCH_CYCLES = 2500;
export const DEFAULT_TIME_BETWEEN_UNFOLLOWS = 1400;
export const DEFAULT_TIME_TO_WAIT_AFTER_BATCH = 15000;
export const DEFAULT_RATE_LIMIT_COOLDOWN = 45000;
export const DEFAULT_MAX_STALL_ROUNDS = 3;
export const DEFAULT_MAX_PROFILE_FIXES = 40;
