import {
  DEFAULT_MAX_PROFILE_FIXES,
  DEFAULT_MAX_STALL_ROUNDS,
  FAILED_SESSION_STORAGE_KEY,
  XUF_ROOT_ID,
  X_HOSTNAMES,
} from '../constants/constants';
import { Timings } from '../model/timings';
import { UnfollowLogEntry } from '../model/unfollow-log-entry';
import { UserNode } from '../model/user';
import { randBetween, sanitizeAvatarUrl, sleepWithAbort } from './utils';

const SEL_UNFOLLOW_BTN = [
  'button[aria-label*="takibi bırak" i]',
  'button[aria-label*="unfollow" i]',
  'button[data-testid$="-unfollow"]',
  '[role="button"][aria-label*="takibi bırak" i]',
  '[role="button"][aria-label*="unfollow" i]',
  '[role="button"][data-testid$="-unfollow"]',
].join(', ');

const SEL_FOLLOW_BTN = [
  'button[data-testid$="-follow"]',
  'button[aria-label*="takip et" i]',
  'button[aria-label^="follow @" i]',
  '[role="button"][data-testid$="-follow"]',
].join(', ');

const SEL_DLG = '[role="dialog"], [data-testid="sheetDialog"]';

const RESERVED_X_ROUTES = new Set([
  'home',
  'explore',
  'notifications',
  'messages',
  'i',
  'search',
  'settings',
  'compose',
  'hashtag',
  'tos',
  'privacy',
  'login',
  'logout',
  'signup',
  'account',
  'jobs',
]);

export interface ScanXOptions {
  readonly timings: Pick<Timings, 'timeBetweenSearchCycles' | 'timeToWaitAfterFiveSearchCycles'>;
  readonly signal?: AbortSignal;
  readonly isPaused?: () => boolean;
  readonly shouldStopEarly?: () => boolean;
  readonly onProgress?: (
    percentage: number,
    users: readonly UserNode[],
    statusText: string,
    expectedFollowingCount?: number,
  ) => void;
}

export interface ScanXResult {
  readonly activeHandle: string;
  readonly users: readonly UserNode[];
  readonly expectedFollowingCount?: number;
}

export interface UnfollowXOptions {
  readonly activeHandle: string;
  readonly timings: Timings;
  readonly signal?: AbortSignal;
  readonly isPaused?: () => boolean;
  readonly shouldStop?: () => boolean;
  readonly onProgress?: (
    percentage: number,
    log: readonly UnfollowLogEntry[],
    statusText: string,
    cooldownSecondsRemaining?: number,
  ) => void;
}

export class FollowingNavigationError extends Error {
  readonly followingPath: string;

  constructor(message: string, followingPath: string) {
    super(message);
    this.name = 'FollowingNavigationError';
    this.followingPath = followingPath;
  }
}

export function isSupportedXHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (X_HOSTNAMES as readonly string[]).includes(lower) || /(^|\.)(x|twitter)\.com$/i.test(lower);
}

function isInOverlay(el: Element | null): boolean {
  return Boolean(el && el.closest(`#${XUF_ROOT_ID}`));
}

function queryOutsideOverlay<T extends Element>(selector: string, root: ParentNode = document): T[] {
  return Array.from(root.querySelectorAll<T>(selector)).filter(el => !isInOverlay(el));
}

function queryFirstOutsideOverlay<T extends Element>(selector: string, root: ParentNode = document): T | null {
  const list = queryOutsideOverlay<T>(selector, root);
  return list.length > 0 ? list[0] : null;
}

export function getCurrentXHandle(): string | null {
  const win = window as unknown as { __INITIAL_DATA__?: { viewerScreenName?: string } };
  const initialName = win.__INITIAL_DATA__?.viewerScreenName;
  if (typeof initialName === 'string' && initialName.trim()) {
    return initialName.trim().replace(/^@/, '');
  }

  const profileLinks = queryOutsideOverlay<HTMLAnchorElement>(
    'a[data-testid="AppTabBar_Profile_Link"], a[aria-label="Profil"], a[aria-label="Profile"]',
  );
  for (const link of profileLinks) {
    const href = link.getAttribute('href') || '';
    const match = href.match(/^\/([A-Za-z0-9_]{1,30})\/?$/);
    if (match && !RESERVED_X_ROUTES.has(match[1].toLowerCase())) {
      return match[1];
    }
  }

  const pathMatch = location.pathname.match(/^\/([A-Za-z0-9_]{1,30})\/(?:following|followers|verified_followers)\/?/i);
  if (pathMatch && !RESERVED_X_ROUTES.has(pathMatch[1].toLowerCase())) {
    return pathMatch[1];
  }

  const accountBtn = queryFirstOutsideOverlay<HTMLElement>(
    '[data-testid="SideNav_AccountSwitcher_Button"]',
  );
  if (accountBtn) {
    const atMatch = (accountBtn.textContent || '').match(/@([A-Za-z0-9_]{1,30})/);
    if (atMatch) {
      return atMatch[1];
    }
  }

  return null;
}

function isMePath(pathname: string, me: string): boolean {
  return pathname.replace(/\/+$/, '').toLowerCase() === `/${me.toLowerCase()}`;
}

export function isOnFollowingPath(me: string): boolean {
  const clean = location.pathname.replace(/\/+$/, '');
  return /\/following$/i.test(clean) && isMePath(clean.replace(/\/following$/i, ''), me);
}

function getScrollingElement(): HTMLElement {
  return (document.scrollingElement || document.documentElement) as HTMLElement;
}

function getTimelineRows(): HTMLElement[] {
  const indexedItems = queryOutsideOverlay<HTMLElement>('li[data-index]');
  if (indexedItems.length > 0) {
    return indexedItems
      .map(li => li.querySelector<HTMLElement>('div[role="link"], [data-testid="UserCell"]') ?? li)
      .filter(el => !isInOverlay(el));
  }

  const cells = queryOutsideOverlay<HTMLElement>('[data-testid="UserCell"], [data-testid="cellInnerDiv"] div[role="link"]');
  if (cells.length > 0) {
    return cells;
  }

  // Fallback for minimalist DOM layouts that expose rows with unfollow buttons directly
  const btnParents = new Set<HTMLElement>();
  for (const btn of queryOutsideOverlay<HTMLElement>(SEL_UNFOLLOW_BTN)) {
    const row = btn.closest<HTMLElement>('li[data-index], div[role="link"], [data-testid="UserCell"]');
    if (row && !isInOverlay(row)) {
      btnParents.add(row);
    }
  }
  return Array.from(btnParents);
}

function findUnfollowButton(row: Element | null): HTMLElement | null {
  if (!row || isInOverlay(row)) {
    return null;
  }
  return row.querySelector<HTMLElement>(SEL_UNFOLLOW_BTN);
}

function extractHandleFromRow(row: HTMLElement): string | null {
  const anchors = Array.from(row.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')).filter(
    a => !a.closest('[data-testid="UserDescription"]'),
  );

  // First pass: look for explicit @handle anchor text matching the route
  for (const a of anchors) {
    const href = (a.getAttribute('href') || '').split('?')[0];
    const match = href.match(/^\/([A-Za-z0-9_]{1,30})\/?$/);
    if (!match) {
      continue;
    }
    const text = (a.textContent || '').trim();
    if (text.toLowerCase() === `@${match[1].toLowerCase()}`) {
      return match[1];
    }
  }

  // Second pass: any profile anchor outside bio
  for (const a of anchors) {
    const href = (a.getAttribute('href') || '').split('?')[0];
    const match = href.match(/^\/([A-Za-z0-9_]{1,30})\/?$/);
    if (match && !RESERVED_X_ROUTES.has(match[1].toLowerCase())) {
      return match[1];
    }
  }

  // Third pass: fallback to @handle text anywhere in header region
  const handleMatch = (row.textContent || '').match(/@([A-Za-z0-9_]{1,30})/);
  return handleMatch ? handleMatch[1] : null;
}

function extractDisplayNameFromRow(row: HTMLElement, username: string): string {
  const lowerHandle = username.toLowerCase();
  const anchors = Array.from(row.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')).filter(
    a => !a.closest('[data-testid="UserDescription"]'),
  );

  for (const a of anchors) {
    const href = (a.getAttribute('href') || '').split('?')[0].replace(/^\/+|\/+$/g, '');
    if (href.toLowerCase() !== lowerHandle) {
      continue;
    }
    const text = (a.textContent || '').trim();
    if (text && text.toLowerCase() !== `@${lowerHandle}`) {
      return text;
    }
  }

  return username;
}

function extractUserFromRow(row: HTMLElement, fallbackIndex: number): UserNode | null {
  const username = extractHandleFromRow(row);
  if (!username) {
    return null;
  }

  const lowerId = username.toLowerCase();
  const fullName = extractDisplayNameFromRow(row, username);
  const avatarImg = row.querySelector<HTMLImageElement>(
    'img[src*="profile_images"], img[src*="pbs.twimg.com"], img[src*="abs.twimg.com"], img',
  );
  const avatarUrl = sanitizeAvatarUrl(avatarImg?.getAttribute('src') || avatarImg?.src || '');
  const isDefaultAvatar = !avatarUrl || /default_profile/i.test(avatarUrl);

  const followsViewer =
    Boolean(row.querySelector('[data-testid="userFollowIndicator"]')) ||
    /seni takip ediyor|follows you/i.test(row.textContent || '');

  const isVerified = Boolean(
    row.querySelector('svg[data-testid="icon-verified"], [aria-label*="Verified" i], [aria-label*="Onaylı" i]'),
  );
  const isPrivate = Boolean(
    row.querySelector('svg[data-testid="icon-lock"], [aria-label*="Protected" i], [aria-label*="Korumalı" i]'),
  );
  const bioEl = row.querySelector<HTMLElement>('[data-testid="UserDescription"]');
  const bio = bioEl ? (bioEl.textContent || '').trim().slice(0, 220) : undefined;

  const li = row.closest('li[data-index]');
  const parsedIdx = li ? Number(li.getAttribute('data-index')) : NaN;
  const scanIndex = Number.isFinite(parsedIdx) ? parsedIdx : fallbackIndex;

  const rect = row.getBoundingClientRect();
  const scrollY = Math.max(0, Math.round(window.scrollY + rect.top - window.innerHeight * 0.35));

  return {
    id: lowerId,
    username,
    full_name: fullName,
    profile_pic_url: avatarUrl,
    bio: bio || undefined,
    is_private: isPrivate,
    is_verified: isVerified,
    is_default_avatar: isDefaultAvatar,
    followed_by_viewer: Boolean(findUnfollowButton(row)),
    follows_viewer: followsViewer,
    scan_index: scanIndex,
    scroll_y: scrollY,
  };
}

function rowOf(username: string): HTMLElement | null {
  const lower = username.toLowerCase();
  const rows = getTimelineRows();
  for (const row of rows) {
    const h = extractHandleFromRow(row);
    if (h && h.toLowerCase() === lower) {
      return row;
    }
  }
  return null;
}

function dlgNow(): HTMLElement | null {
  const dlgs = queryOutsideOverlay<HTMLElement>(SEL_DLG);
  return dlgs.find(d => d.offsetParent !== null) || dlgs[0] || null;
}

function toastText(): string {
  const toastEl = queryFirstOutsideOverlay<HTMLElement>('[data-testid="toast"]');
  return (toastEl?.textContent || '').trim();
}

function findTabLink(hrefPath: string): HTMLAnchorElement | null {
  const targetLower = hrefPath.toLowerCase();
  const links = queryOutsideOverlay<HTMLAnchorElement>('a[role="tab"], a[href^="/"]');
  return (
    links.find(a => {
      const href = (a.getAttribute('href') || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
      return href === targetLower && a.offsetParent !== null;
    }) || null
  );
}

async function waitFor<T>(
  fn: () => T | null | undefined | false,
  timeoutMs = 12000,
  signal?: AbortSignal,
): Promise<T | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (signal?.aborted) {
      throw new Error('Operation cancelled');
    }
    const v = fn();
    if (v) {
      return v;
    }
    await sleepWithAbort(150, signal);
  }
  return null;
}

async function waitWhilePaused(
  isPaused?: () => boolean,
  signal?: AbortSignal,
): Promise<void> {
  while (isPaused?.()) {
    if (signal?.aborted) {
      throw new Error('Operation cancelled');
    }
    await sleepWithAbort(220, signal);
  }
  if (signal?.aborted) {
    throw new Error('Operation cancelled');
  }
}

async function closeDialogs(signal?: AbortSignal): Promise<void> {
  if (dlgNow()) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    await waitFor(() => !dlgNow(), 4000, signal);
  }
}

async function clickSafely(el: HTMLElement, signal?: AbortSignal): Promise<boolean> {
  const overlayRoot = document.getElementById(XUF_ROOT_ID);
  for (let i = 0; i < 3; i++) {
    el.scrollIntoView({ block: 'center' });
    await sleepWithAbort(220, signal);
    const r = el.getBoundingClientRect();
    let hit: Element | null = null;
    const prevPointer = overlayRoot ? overlayRoot.style.pointerEvents : '';
    try {
      if (overlayRoot) {
        overlayRoot.style.pointerEvents = 'none';
      }
      hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    } finally {
      if (overlayRoot) {
        overlayRoot.style.pointerEvents = prevPointer;
      }
    }
    if (hit && (el === hit || el.contains(hit))) {
      el.click();
      return true;
    }
    await sleepWithAbort(180, signal);
  }
  el.click();
  return false;
}

async function confirmDialog(prev: HTMLElement | null, patience = 35, signal?: AbortSignal): Promise<boolean> {
  for (let i = 0; i < patience; i++) {
    if (signal?.aborted) {
      throw new Error('Operation cancelled');
    }
    const dlgs = queryOutsideOverlay<HTMLElement>(SEL_DLG);
    const dlg = dlgs.find(d => d !== prev && d.offsetParent !== null) || dlgs.find(d => d !== prev);
    if (dlg) {
      const confirmBtn =
        dlg.querySelector<HTMLElement>('[data-testid="confirmationSheetConfirm"]') ||
        Array.from(dlg.querySelectorAll<HTMLElement>('button, [role="button"]')).find(x =>
          /^(takibi bırak|unfollow|bırak)$/i.test((x.textContent || '').trim()),
        );
      if (confirmBtn) {
        confirmBtn.click();
        return true;
      }
    }
    await sleepWithAbort(100, signal);
  }
  return false;
}

function detectExpectedFollowingCount(): number | undefined {
  const win = window as unknown as { __INITIAL_DATA__?: { followingCount?: number } };
  if (typeof win.__INITIAL_DATA__?.followingCount === 'number' && win.__INITIAL_DATA__.followingCount > 0) {
    return win.__INITIAL_DATA__.followingCount;
  }

  const headerCandidates = queryOutsideOverlay<HTMLElement>(
    '[data-testid="primaryColumn"] h2, [data-testid="primaryColumn"] [dir="ltr"], a[href$="/following"]',
  );
  for (const el of headerCandidates) {
    const text = (el.textContent || '').trim();
    const m = text.match(/([\d.,\s]+)\s*(Following|Takip edilen)/i);
    if (m) {
      const digits = m[1].replace(/[^\d]/g, '');
      const parsed = Number(digits);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  return undefined;
}

async function ensureOnFollowingPage(me: string, signal?: AbortSignal): Promise<void> {
  const exact = `/${me}/following`;
  if (isOnFollowingPath(me)) {
    return;
  }

  const directLink = findTabLink(exact);
  if (directLink) {
    directLink.click();
    if (await waitFor(() => isOnFollowingPath(me), 10000, signal)) {
      return;
    }
  }

  if (!isMePath(location.pathname, me)) {
    const profileLink = queryFirstOutsideOverlay<HTMLAnchorElement>(
      `a[data-testid="AppTabBar_Profile_Link"], a[aria-label="Profil"], a[aria-label="Profile"], a[href="/${me}" i]`,
    );
    if (profileLink) {
      profileLink.click();
      await waitFor(() => isMePath(location.pathname, me), 10000, signal);
    }
  }

  if (isMePath(location.pathname, me)) {
    const tabLink = await waitFor(() => findTabLink(exact), 8000, signal);
    if (tabLink) {
      tabLink.click();
      if (await waitFor(() => isOnFollowingPath(me), 12000, signal)) {
        return;
      }
    }
  }

  throw new FollowingNavigationError(
    `Could not navigate automatically to ${exact}. Open your Following tab on x.com and retry the scan.`,
    exact,
  );
}

async function clickShowMoreIfPresent(): Promise<boolean> {
  const btn = queryOutsideOverlay<HTMLElement>('button, div[role="button"]').find(
    b =>
      b.offsetParent !== null &&
      /daha fazla göster|daha fazla yükle|show more|load more|yeniden dene|retry/i.test(b.textContent || ''),
  );
  if (btn) {
    btn.click();
    return true;
  }
  return false;
}

function hasVisibleProgressSpinner(): boolean {
  return queryOutsideOverlay<HTMLElement>(
    '[data-testid="primaryColumn"] [role="progressbar"], ol [role="progressbar"]',
  ).some(el => el.offsetParent !== null);
}

export async function scanXFollowing(options: ScanXOptions): Promise<ScanXResult> {
  const me = getCurrentXHandle();
  if (!me) {
    throw new Error('Could not detect your signed-in X handle. Make sure you are logged in on x.com.');
  }

  const { timings, signal, isPaused, shouldStopEarly, onProgress } = options;

  let expectedCount = detectExpectedFollowingCount();

  await ensureOnFollowingPage(me, signal);

  const initialRows = await waitFor(() => {
    const rows = getTimelineRows();
    return rows.length > 0 ? rows : null;
  }, 15000, signal);

  if (!initialRows) {
    throw new Error(`No accounts rendered on /${me}/following yet. Scroll slightly on x.com or refresh the page and retry.`);
  }

  window.scrollTo(0, 0);
  await sleepWithAbort(600, signal);

  expectedCount = expectedCount ?? detectExpectedFollowingCount();
  const collected = new Map<string, UserNode>();
  let fallbackCounter = 0;
  let stepCount = 0;
  let stalls = 0;

  const collectVisible = (): number => {
    let added = 0;
    for (const row of getTimelineRows()) {
      const parsed = extractUserFromRow(row, fallbackCounter);
      if (!parsed) {
        continue;
      }
      fallbackCounter += 1;
      const existing = collected.get(parsed.id);
      if (!existing) {
        collected.set(parsed.id, parsed);
        added += 1;
      } else {
        // Keep fresh mutual/button info if row re-rendered
        collected.set(parsed.id, {
          ...existing,
          full_name: parsed.full_name || existing.full_name,
          profile_pic_url: parsed.profile_pic_url || existing.profile_pic_url,
          bio: parsed.bio ?? existing.bio,
          follows_viewer: existing.follows_viewer || parsed.follows_viewer,
          is_verified: existing.is_verified || parsed.is_verified,
          is_private: existing.is_private || parsed.is_private,
          followed_by_viewer: parsed.followed_by_viewer,
          scroll_y: parsed.scroll_y ?? existing.scroll_y,
        });
      }
    }
    return added;
  };

  const emitProgress = (pctOverride?: number, note?: string) => {
    const list = Array.from(collected.values());
    const nonFollowers = list.filter(u => !u.follows_viewer).length;
    let pct = pctOverride;
    if (pct === undefined) {
      if (expectedCount && expectedCount > 0) {
        pct = Math.min(96, Math.max(5, Math.round((list.length / expectedCount) * 95)));
      } else {
        pct = Math.min(92, 10 + Math.round((stepCount / (stepCount + 8)) * 82));
      }
    }
    onProgress?.(
      pct,
      list,
      note || `Scanning @${me} following — ${list.length} scanned (${nonFollowers} non-followers)`,
      expectedCount,
    );
  };

  collectVisible();
  emitProgress(8);

  while (!signal?.aborted && !shouldStopEarly?.() && stalls < DEFAULT_MAX_STALL_ROUNDS) {
    await waitWhilePaused(isPaused, signal);
    if (shouldStopEarly?.()) {
      break;
    }

    // Step in overlapping ~40% viewport increments so virtualized rows never get skipped
    const scrollDelta = Math.max(180, Math.round(window.innerHeight * 0.4));
    const prevScrollY = window.scrollY;
    window.scrollBy(0, scrollDelta);
    stepCount += 1;

    await sleepWithAbort(Math.max(200, timings.timeBetweenSearchCycles), signal);
    await waitWhilePaused(isPaused, signal);

    const added = collectVisible();
    if (added > 0) {
      stalls = 0;
      emitProgress();
      if (stepCount % 10 === 0 && timings.timeToWaitAfterFiveSearchCycles > 0) {
        emitProgress(
          undefined,
          `Pausing briefly (${Math.round(timings.timeToWaitAfterFiveSearchCycles / 1000)}s) to respect X scroll pacing…`,
        );
        await sleepWithAbort(timings.timeToWaitAfterFiveSearchCycles, signal);
      }
      continue;
    }

    const sc = getScrollingElement();
    const atBottom = window.scrollY + window.innerHeight >= sc.scrollHeight - 60;
    const moved = Math.abs(window.scrollY - prevScrollY) > 12;

    if (!atBottom && moved) {
      const midAdded = await waitFor(() => {
        const c = collectVisible();
        return c > 0 ? c : null;
      }, 900, signal);
      if (midAdded) {
        stalls = 0;
        emitProgress();
      }
      continue;
    }

    // Near bottom: stay on /following (never reset tab) and wait patiently for X batch/spinner
    const prevHeight = sc.scrollHeight;
    await clickShowMoreIfPresent();
    const waitBudgetMs = hasVisibleProgressSpinner() ? 5500 : 2500;
    const bottomChange = await waitFor(() => {
      const c = collectVisible();
      if (c > 0) {
        return 'rows' as const;
      }
      if (sc.scrollHeight > prevHeight + 40) {
        return 'height' as const;
      }
      return null;
    }, waitBudgetMs, signal);

    if (bottomChange) {
      stalls = 0;
      emitProgress();
      continue;
    }

    // Gentle scroll jiggle at bottom to re-trigger IntersectionObserver without losing pagination cursor
    const jiggleUp = Math.max(220, Math.round(window.innerHeight * 0.45));
    window.scrollBy(0, -jiggleUp);
    await sleepWithAbort(400, signal);
    collectVisible();
    window.scrollTo(0, sc.scrollHeight);
    window.dispatchEvent(new Event('scroll'));
    await clickShowMoreIfPresent();

    const jiggleBudgetMs = hasVisibleProgressSpinner() ? 4500 : 2000;
    const jiggleChange = await waitFor(() => {
      const c = collectVisible();
      if (c > 0) {
        return 'rows' as const;
      }
      if (sc.scrollHeight > prevHeight + 40) {
        return 'height' as const;
      }
      return null;
    }, jiggleBudgetMs, signal);

    if (jiggleChange) {
      stalls = 0;
      emitProgress();
      continue;
    }

    stalls += 1;
    emitProgress(
      undefined,
      `Checking end of Following list (${stalls}/${DEFAULT_MAX_STALL_ROUNDS})…`,
    );
    if (stalls < DEFAULT_MAX_STALL_ROUNDS) {
      await sleepWithAbort(1200, signal);
    }
  }

  window.scrollTo(0, 0);
  const finalUsers = Array.from(collected.values());
  const nonFollowers = finalUsers.filter(u => !u.follows_viewer).length;
  onProgress?.(
    100,
    finalUsers,
    `Scan complete — ${finalUsers.length} following, ${nonFollowers} non-followers`,
    expectedCount,
  );

  return {
    activeHandle: me,
    users: finalUsers,
    expectedFollowingCount: expectedCount,
  };
}

async function locateRowInList(user: UserNode, signal?: AbortSignal): Promise<HTMLElement | null> {
  const immediate = rowOf(user.username);
  if (immediate) {
    return immediate;
  }

  if (typeof user.scroll_y === 'number') {
    window.scrollTo(0, Math.max(0, user.scroll_y));
    await sleepWithAbort(320, signal);
    const direct = rowOf(user.username);
    if (direct) {
      return direct;
    }

    const vh = window.innerHeight || 720;
    for (const offset of [-0.6 * vh, 0.6 * vh, 1.2 * vh, -1.2 * vh]) {
      window.scrollTo(0, Math.max(0, user.scroll_y + offset));
      await sleepWithAbort(240, signal);
      const nearby = rowOf(user.username);
      if (nearby) {
        return nearby;
      }
    }
  }

  // Bounded sweep from top to bottom as fallback when virtual list shifted
  window.scrollTo(0, 0);
  await sleepWithAbort(250, signal);
  const sc = getScrollingElement();
  const maxY = Math.max(sc.scrollHeight, window.innerHeight * 2);
  const step = Math.max(280, Math.round((window.innerHeight || 720) * 0.6));
  for (let y = 0; y <= maxY; y += step) {
    if (signal?.aborted) {
      throw new Error('Operation cancelled');
    }
    const found = rowOf(user.username);
    if (found) {
      return found;
    }
    window.scrollTo(0, y);
    await sleepWithAbort(180, signal);
    if (window.scrollY + window.innerHeight >= sc.scrollHeight - 4) {
      const lastTry = rowOf(user.username);
      if (lastTry) {
        return lastTry;
      }
      break;
    }
  }

  return null;
}

async function tryInList(user: UserNode, attempts: number, signal?: AbortSignal): Promise<boolean> {
  for (let a = 0; a < attempts; a++) {
    if (signal?.aborted) {
      throw new Error('Operation cancelled');
    }
    await closeDialogs(signal);
    const el = a === 0 ? await locateRowInList(user, signal) : rowOf(user.username);
    const cur = findUnfollowButton(el);
    if (el && !cur) {
      return true;
    }
    if (!el || !cur) {
      return false;
    }
    const prev = dlgNow();
    await clickSafely(cur, signal);
    if (await confirmDialog(prev, 35, signal)) {
      await sleepWithAbort(450, signal);
      if (!findUnfollowButton(rowOf(user.username))) {
        return true;
      }
    }
    await sleepWithAbort(650 + a * 450, signal);
  }
  return false;
}

async function backToList(me: string, signal?: AbortSignal): Promise<void> {
  history.back();
  await sleepWithAbort(1200, signal);
  if (!isOnFollowingPath(me)) {
    const back = findTabLink(`/${me}/following`);
    if (back) {
      back.click();
    }
  }
  await waitFor(() => getTimelineRows().length > 0, 15000, signal);
  await sleepWithAbort(500, signal);
}

async function tryViaProfile(me: string, user: UserNode, signal?: AbortSignal): Promise<boolean> {
  // Ensure the profile link is mounted by locating the row first if needed
  let profileAnchor = queryFirstOutsideOverlay<HTMLAnchorElement>(
    `a[href="/${user.username}" i]`,
  );
  if (!profileAnchor) {
    await locateRowInList(user, signal);
    profileAnchor = queryFirstOutsideOverlay<HTMLAnchorElement>(`a[href="/${user.username}" i]`);
  }
  if (!profileAnchor) {
    return false;
  }

  profileAnchor.click();
  const reachedProfile = await waitFor(
    () => location.pathname.replace(/\/+$/, '').toLowerCase() === `/${user.username.toLowerCase()}`,
    12000,
    signal,
  );
  if (!reachedProfile) {
    return false;
  }

  await sleepWithAbort(1100, signal);

  const unfollowButtons = queryOutsideOverlay<HTMLElement>(SEL_UNFOLLOW_BTN).filter(b => !b.closest(SEL_DLG));
  const btn = unfollowButtons.length > 0 ? unfollowButtons[0] : null;

  if (!btn) {
    const alreadyFollowBtn = queryOutsideOverlay<HTMLElement>(SEL_FOLLOW_BTN).some(b => !b.closest(SEL_DLG));
    await backToList(me, signal);
    return alreadyFollowBtn;
  }

  const prev = dlgNow();
  await clickSafely(btn, signal);
  const confirmed = await confirmDialog(prev, 35, signal);
  await sleepWithAbort(650, signal);
  const stillHasUnfollow = queryOutsideOverlay<HTMLElement>(SEL_UNFOLLOW_BTN).some(b => !b.closest(SEL_DLG));
  await backToList(me, signal);
  return confirmed && !stillHasUnfollow;
}

async function sleepCooldown(
  totalMs: number,
  reason: string,
  progressPct: number,
  log: readonly UnfollowLogEntry[],
  options: UnfollowXOptions,
): Promise<void> {
  if (totalMs <= 0) {
    return;
  }
  let remaining = totalMs;
  while (remaining > 0) {
    if (options.signal?.aborted) {
      throw new Error('Operation cancelled');
    }
    if (options.shouldStop?.()) {
      return;
    }
    await waitWhilePaused(options.isPaused, options.signal);
    const secs = Math.ceil(remaining / 1000);
    options.onProgress?.(progressPct, [...log], `${reason} (${secs}s remaining)`, secs);
    const chunk = Math.min(1000, remaining);
    await sleepWithAbort(chunk, options.signal);
    remaining -= chunk;
  }
}

export async function unfollowXBatch(
  selectedUsers: readonly UserNode[],
  options: UnfollowXOptions,
): Promise<readonly UnfollowLogEntry[]> {
  const { activeHandle, timings, signal, isPaused, shouldStop, onProgress } = options;
  const total = selectedUsers.length;
  const logMap = new Map<string, UnfollowLogEntry>();
  const orderedSelected = [...selectedUsers].sort((a, b) => (a.scroll_y ?? 0) - (b.scroll_y ?? 0));

  const buildLog = (): UnfollowLogEntry[] =>
    selectedUsers
      .map(u => logMap.get(u.id))
      .filter((entry): entry is UnfollowLogEntry => Boolean(entry));

  const computePct = (completedCount: number): number =>
    total === 0 ? 100 : Math.min(100, Math.round((completedCount / total) * 100));

  try {
    sessionStorage.removeItem(FAILED_SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }

  let succeededInBatch = 0;
  let failsInRow = 0;
  const retryUsers: UserNode[] = [];

  // Stage 1: Primary in-list unfollow pass
  for (let i = 0; i < orderedSelected.length; i++) {
    if (signal?.aborted || shouldStop?.()) {
      break;
    }
    await waitWhilePaused(isPaused, signal);
    if (shouldStop?.()) {
      break;
    }

    const user = orderedSelected[i];
    const currentLog = buildLog();
    onProgress?.(
      computePct(currentLog.length),
      currentLog,
      timings.dryRun
        ? `Dry run: simulating unfollow for @${user.username} (${i + 1}/${total})`
        : `Unfollowing @${user.username} (${i + 1}/${total})`,
    );

    if (timings.dryRun) {
      await sleepWithAbort(Math.min(400, Math.max(120, timings.timeBetweenUnfollows / 3)), signal);
      logMap.set(user.id, {
        user,
        unfollowedSuccessfully: true,
        stage: 'dry_run',
        note: 'Dry run simulated',
      });
      const updated = buildLog();
      onProgress?.(computePct(updated.length), updated, `Simulated @${user.username}`);
      continue;
    }

    let ok = false;
    try {
      ok = await tryInList(user, 4, signal);
    } catch (e) {
      if (signal?.aborted) {
        throw e;
      }
      ok = false;
    }

    if (ok) {
      failsInRow = 0;
      succeededInBatch += 1;
      logMap.set(user.id, {
        user,
        unfollowedSuccessfully: true,
        stage: 'list',
      });
      const updated = buildLog();
      onProgress?.(computePct(updated.length), updated, `Unfollowed @${user.username}`);

      if (i < orderedSelected.length - 1 && !shouldStop?.()) {
        if (timings.timeToWaitAfterBatch > 0 && succeededInBatch % 10 === 0) {
          await sleepCooldown(
            timings.timeToWaitAfterBatch,
            'Batch pacing cooldown',
            computePct(updated.length),
            updated,
            options,
          );
        } else {
          const jitter = randBetween(timings.timeBetweenUnfollows, timings.timeBetweenUnfollows + 450);
          await sleepWithAbort(jitter, signal);
        }
      }
    } else {
      failsInRow += 1;
      retryUsers.push(user);
      const t = toastText();
      logMap.set(user.id, {
        user,
        unfollowedSuccessfully: false,
        stage: 'list',
        note: t ? `Queued for retry (${t.slice(0, 80)})` : 'Queued for Stage 2 retry',
      });
      const updated = buildLog();
      onProgress?.(computePct(updated.length), updated, `Will retry @${user.username}`);

      if (failsInRow >= 3 && /hata|error|limit|yavaş|rate|try again|wait/i.test(t)) {
        failsInRow = 0;
        await sleepCooldown(
          timings.rateLimitCooldown,
          'X rate-limit cooldown triggered',
          computePct(updated.length),
          updated,
          options,
        );
      }
    }
  }

  // Stage 2: Patient retry in list
  const stillPendingAfterStage2: UserNode[] = [];
  if (retryUsers.length > 0 && !timings.dryRun && !signal?.aborted && !shouldStop?.()) {
    onProgress?.(
      computePct(buildLog().length),
      buildLog(),
      `Stage 2: Retrying ${retryUsers.length} account(s) with slower pacing…`,
    );
    await sleepWithAbort(2000, signal);

    for (const user of retryUsers) {
      if (signal?.aborted || shouldStop?.()) {
        stillPendingAfterStage2.push(user);
        continue;
      }
      await waitWhilePaused(isPaused, signal);
      let ok = false;
      try {
        ok = await tryInList(user, 5, signal);
      } catch (e) {
        if (signal?.aborted) {
          throw e;
        }
        ok = false;
      }

      if (ok) {
        logMap.set(user.id, {
          user,
          unfollowedSuccessfully: true,
          stage: 'retry',
          note: 'Succeeded on Stage 2 retry',
        });
        const updated = buildLog();
        onProgress?.(computePct(updated.length), updated, `Unfollowed @${user.username} (Stage 2)`);
        await sleepWithAbort(randBetween(Math.max(timings.timeBetweenUnfollows, 1500), Math.max(timings.timeBetweenUnfollows, 1500) + 900), signal);
      } else {
        stillPendingAfterStage2.push(user);
      }
    }
  }

  // Stage 3: Profile page fallback
  if (
    stillPendingAfterStage2.length > 0 &&
    timings.enableProfileFallback &&
    !timings.dryRun &&
    !signal?.aborted &&
    !shouldStop?.()
  ) {
    const capped = stillPendingAfterStage2.slice(0, DEFAULT_MAX_PROFILE_FIXES);
    onProgress?.(
      computePct(buildLog().length),
      buildLog(),
      `Stage 3: Profile fallback for ${capped.length} account(s)…`,
    );

    for (const user of capped) {
      if (signal?.aborted || shouldStop?.()) {
        break;
      }
      await waitWhilePaused(isPaused, signal);
      let ok = false;
      try {
        ok = await tryViaProfile(activeHandle, user, signal);
      } catch (e) {
        if (signal?.aborted) {
          throw e;
        }
        ok = false;
      }

      if (ok) {
        logMap.set(user.id, {
          user,
          unfollowedSuccessfully: true,
          stage: 'profile',
          note: 'Unfollowed via profile page',
        });
      } else {
        const t = toastText();
        logMap.set(user.id, {
          user,
          unfollowedSuccessfully: false,
          stage: 'profile',
          note: t ? t.slice(0, 100) : 'Failed in list and profile fallback',
        });
      }
      const updated = buildLog();
      onProgress?.(
        computePct(updated.length),
        updated,
        ok ? `Unfollowed @${user.username} (profile)` : `Could not unfollow @${user.username}`,
      );
      await sleepWithAbort(randBetween(1200, 2100), signal);
    }
  }

  const finalLog = buildLog();
  const stillFailingNames = finalLog
    .filter(e => !e.unfollowedSuccessfully)
    .map(e => e.user.username);

  try {
    if (stillFailingNames.length > 0) {
      sessionStorage.setItem(FAILED_SESSION_STORAGE_KEY, JSON.stringify(stillFailingNames));
    } else {
      sessionStorage.removeItem(FAILED_SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }

  const okCount = finalLog.filter(e => e.unfollowedSuccessfully).length;
  const failCount = finalLog.length - okCount;
  onProgress?.(
    100,
    finalLog,
    `Unfollow batch complete: ${okCount} succeeded, ${failCount} failed`,
  );

  return finalLog;
}

export function loadPreviousFailedUsernames(): readonly string[] {
  try {
    const raw = sessionStorage.getItem(FAILED_SESSION_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim() !== '')
      : [];
  } catch {
    return [];
  }
}
