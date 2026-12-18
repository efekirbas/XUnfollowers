import { UserNode } from '../model/user';
import { WHITELISTED_RESULTS_STORAGE_KEY } from '../constants/constants';
import { sanitizeAvatarUrl } from './utils';

const HANDLE_RE = /^[A-Za-z0-9_]{1,30}$/;

function normalizeImportedUser(raw: unknown): UserNode | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const rawUsername = typeof obj.username === 'string' ? obj.username.trim().replace(/^@/, '') : '';
  const rawId = typeof obj.id === 'string' ? obj.id.trim().replace(/^@/, '') : rawUsername;

  if (!rawUsername || !HANDLE_RE.test(rawUsername) || !rawId) {
    return null;
  }

  return {
    id: rawId.toLowerCase(),
    username: rawUsername,
    full_name: typeof obj.full_name === 'string' && obj.full_name.trim() ? obj.full_name.trim() : rawUsername,
    profile_pic_url: sanitizeAvatarUrl(obj.profile_pic_url),
    bio: typeof obj.bio === 'string' ? obj.bio.slice(0, 280) : undefined,
    is_private: Boolean(obj.is_private),
    is_verified: Boolean(obj.is_verified),
    is_default_avatar: Boolean(obj.is_default_avatar),
    followed_by_viewer: obj.followed_by_viewer !== false,
    follows_viewer: Boolean(obj.follows_viewer),
  };
}

/**
 * Export whitelist to a JSON file
 */
export const exportWhitelist = (whitelistedUsers: readonly UserNode[]): boolean => {
  if (whitelistedUsers.length === 0) {
    return false;
  }

  const dataStr = JSON.stringify(whitelistedUsers, null, 2);
  const dataBlob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(dataBlob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `x-unfollowers-whitelist-${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
  return true;
};

/**
 * Import whitelist from a JSON file
 */
export const importWhitelist = (
  file: File,
  onSuccess: (users: readonly UserNode[]) => void,
  onError: (message: string) => void,
): void => {
  if (file.size > 5 * 1024 * 1024) {
    onError('File too large: Maximum whitelist size is 5 MB');
    return;
  }

  const reader = new FileReader();

  reader.onload = e => {
    try {
      const content = e.target?.result;
      if (typeof content !== 'string') {
        onError('Unable to read file contents');
        return;
      }

      const parsed = JSON.parse(content) as unknown;
      if (!Array.isArray(parsed)) {
        onError('Invalid file format: Expected a JSON array of accounts');
        return;
      }

      const normalized: UserNode[] = [];
      const seen = new Set<string>();
      for (const item of parsed) {
        const user = normalizeImportedUser(item);
        if (!user) {
          onError('Invalid entry found: Each account needs a valid username');
          return;
        }
        if (!seen.has(user.id)) {
          seen.add(user.id);
          normalized.push(user);
        }
      }

      onSuccess(normalized);
    } catch (error) {
      onError(`Failed to parse JSON file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  reader.onerror = () => {
    onError('Failed to read file');
  };

  reader.readAsText(file);
};

/**
 * Clear all whitelist data from localStorage
 */
export const clearWhitelist = (): void => {
  try {
    localStorage.removeItem(WHITELISTED_RESULTS_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
};

/**
 * Load whitelist from localStorage safely
 */
export const loadWhitelist = (): readonly UserNode[] => {
  try {
    const raw = localStorage.getItem(WHITELISTED_RESULTS_STORAGE_KEY);
    if (raw === null) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const result: UserNode[] = [];
    for (const item of parsed) {
      const user = normalizeImportedUser(item);
      if (user) {
        result.push(user);
      }
    }
    return result;
  } catch {
    return [];
  }
};

/**
 * Save whitelist to localStorage
 */
export const saveWhitelist = (whitelistedUsers: readonly UserNode[]): void => {
  try {
    localStorage.setItem(WHITELISTED_RESULTS_STORAGE_KEY, JSON.stringify(whitelistedUsers));
  } catch {
    // ignore storage errors
  }
};

/**
 * Merge imported whitelist with existing whitelist (avoiding duplicates case-insensitively)
 */
export const mergeWhitelists = (
  existing: readonly UserNode[],
  imported: readonly UserNode[],
): readonly UserNode[] => {
  const existingIds = new Set(existing.map(user => user.id.toLowerCase()));
  const uniqueImported = imported.filter(user => !existingIds.has(user.id.toLowerCase()));
  return [...existing, ...uniqueImported];
};
