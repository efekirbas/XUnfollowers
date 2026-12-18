import { UserNode } from '../model/user';
import { UNFOLLOWERS_PER_PAGE } from '../constants/constants';
import { ScanningTab } from '../model/scanning-tab';
import { ScanningFilter } from '../model/scanning-filter';
import { UnfollowLogEntry } from '../model/unfollow-log-entry';
import { UnfollowFilter } from '../model/unfollow-filter';

/**
 * Exhaustiveness guard for discriminated unions.
 */
export function assertUnreachable(_value: never): never {
  throw new Error('Statement should be unreachable');
}

export function compareUsernames(a: UserNode, b: UserNode): number {
  return a.username.toLowerCase().localeCompare(b.username.toLowerCase());
}

function compareScanOrder(a: UserNode, b: UserNode): number {
  return (a.scan_index ?? Number.MAX_SAFE_INTEGER) - (b.scan_index ?? Number.MAX_SAFE_INTEGER);
}

export function sortUsersForMode(users: readonly UserNode[], filter: ScanningFilter): readonly UserNode[] {
  const copy = [...users];
  if (filter.sortMode === 'alphabetical') {
    return copy.sort(compareUsernames);
  }
  return copy.sort(compareScanOrder);
}

export async function copyListToClipboard(nonFollowersList: readonly UserNode[]): Promise<void> {
  const sortedList = [...nonFollowersList].sort(compareUsernames);
  const output = sortedList.map(user => `@${user.username}`).join('\n') + (sortedList.length > 0 ? '\n' : '');
  await navigator.clipboard.writeText(output);
}

export function getMaxPage(usersList: readonly UserNode[]): number {
  const pageCalc = Math.ceil(usersList.length / UNFOLLOWERS_PER_PAGE);
  return pageCalc < 1 ? 1 : pageCalc;
}

export function getCurrentPageUnfollowers(
  usersList: readonly UserNode[],
  currentPage: number,
  sortMode: ScanningFilter['sortMode'] = 'scan_order',
): readonly UserNode[] {
  const ordered =
    sortMode === 'alphabetical'
      ? [...usersList].sort(compareUsernames)
      : [...usersList].sort(compareScanOrder);
  const start = UNFOLLOWERS_PER_PAGE * (Math.max(1, currentPage) - 1);
  return ordered.slice(start, start + UNFOLLOWERS_PER_PAGE);
}

export function getUsersForDisplay(
  results: readonly UserNode[],
  whitelistedResults: readonly UserNode[],
  currentTab: ScanningTab,
  searchTerm: string,
  filter: ScanningFilter,
): readonly UserNode[] {
  const users: UserNode[] = [];
  const whitelistedLower = new Set(whitelistedResults.map(u => u.id.toLowerCase()));
  const normalizedSearch = searchTerm.trim().toLowerCase().replace(/^@/, '');

  for (const result of results) {
    const isWhitelisted = whitelistedLower.has(result.id.toLowerCase());
    switch (currentTab) {
      case 'non_whitelisted':
        if (isWhitelisted) {
          continue;
        }
        break;
      case 'whitelisted':
        if (!isWhitelisted) {
          continue;
        }
        break;
      default:
        assertUnreachable(currentTab);
    }

    if (!filter.showPrivate && result.is_private) {
      continue;
    }
    if (!filter.showVerified && result.is_verified) {
      continue;
    }
    if (!filter.showFollowers && result.follows_viewer) {
      continue;
    }
    if (!filter.showNonFollowers && !result.follows_viewer) {
      continue;
    }
    if (!filter.showWithOutProfilePicture && result.is_default_avatar) {
      continue;
    }

    if (normalizedSearch !== '') {
      const matches =
        result.username.toLowerCase().includes(normalizedSearch) ||
        result.full_name.toLowerCase().includes(normalizedSearch) ||
        (result.bio ? result.bio.toLowerCase().includes(normalizedSearch) : false);
      if (!matches) {
        continue;
      }
    }

    users.push(result);
  }

  return sortUsersForMode(users, filter);
}

export function getUnfollowLogForDisplay(
  log: readonly UnfollowLogEntry[],
  searchTerm: string,
  filter: UnfollowFilter,
): readonly UnfollowLogEntry[] {
  const entries: UnfollowLogEntry[] = [];
  const normalizedSearch = searchTerm.trim().toLowerCase().replace(/^@/, '');

  for (const entry of log) {
    if (!filter.showSucceeded && entry.unfollowedSuccessfully) {
      continue;
    }
    if (!filter.showFailed && !entry.unfollowedSuccessfully) {
      continue;
    }
    if (normalizedSearch !== '') {
      const matches =
        entry.user.username.toLowerCase().includes(normalizedSearch) ||
        entry.user.full_name.toLowerCase().includes(normalizedSearch);
      if (!matches) {
        continue;
      }
    }
    entries.push(entry);
  }
  return entries;
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

export function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return signal?.aborted ? Promise.reject(new Error('Operation cancelled')) : Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Operation cancelled'));
      return;
    }

    let timer = 0;

    const onAbort = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Operation cancelled'));
    };

    timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function randBetween(minMs: number, maxMs: number): number {
  const lo = Math.min(minMs, maxMs);
  const hi = Math.max(minMs, maxMs);
  return Math.round(lo + Math.random() * (hi - lo));
}

export function sanitizeAvatarUrl(url: unknown): string {
  if (typeof url !== 'string' || url.trim() === '') {
    return '';
  }
  try {
    const parsed = new URL(url, 'https://x.com');
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}
