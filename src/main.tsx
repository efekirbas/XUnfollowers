import React, { ChangeEvent, useEffect, useRef, useState } from 'react';
// eslint-disable-next-line react/no-deprecated
import { render } from 'react-dom';
import './styles.scss';

import { UserNode } from './model/user';
import { Toast } from './components/Toast';
import { UserCheckIcon } from './components/icons/UserCheckIcon';
import { UserUncheckIcon } from './components/icons/UserUncheckIcon';
import { ExpandIcon } from './components/icons/ActionIcons';
import { Logo } from './components/icons/Logo';
import {
  DEFAULT_RATE_LIMIT_COOLDOWN,
  DEFAULT_TIME_BETWEEN_SEARCH_CYCLES,
  DEFAULT_TIME_BETWEEN_UNFOLLOWS,
  DEFAULT_TIME_TO_WAIT_AFTER_BATCH,
  DEFAULT_TIME_TO_WAIT_AFTER_FIVE_SEARCH_CYCLES,
  THEME_STORAGE_KEY,
  TIMINGS_STORAGE_KEY,
  XUF_ROOT_ID,
} from './constants/constants';
import { assertUnreachable, getUsersForDisplay } from './utils/utils';
import {
  FollowingNavigationError,
  getCurrentXHandle,
  isSupportedXHostname,
  loadPreviousFailedUsernames,
  scanXFollowing,
  unfollowXBatch,
} from './utils/x-dom';
import { NotSearching } from './components/NotSearching';
import { State } from './model/state';
import { Searching } from './components/Searching';
import { Toolbar } from './components/Toolbar';
import { SettingMenu } from './components/SettingMenu';
import { Unfollowing } from './components/Unfollowing';
import { Timings } from './model/timings';
import { loadWhitelist, saveWhitelist } from './utils/whitelist-manager';

type ThemeMode = 'dark' | 'light';

interface ToastState {
  readonly show: boolean;
  readonly text?: string;
  readonly style?: 'success' | 'error' | 'warning' | 'info';
}

const DEFAULT_TIMINGS: Timings = {
  timeBetweenSearchCycles: DEFAULT_TIME_BETWEEN_SEARCH_CYCLES,
  timeToWaitAfterFiveSearchCycles: DEFAULT_TIME_TO_WAIT_AFTER_FIVE_SEARCH_CYCLES,
  timeBetweenUnfollows: DEFAULT_TIME_BETWEEN_UNFOLLOWS,
  timeToWaitAfterBatch: DEFAULT_TIME_TO_WAIT_AFTER_BATCH,
  rateLimitCooldown: DEFAULT_RATE_LIMIT_COOLDOWN,
  dryRun: false,
  enableProfileFallback: true,
};

function parseValidNumber(value: unknown, fallback: number, min: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(min, value);
  }
  return fallback;
}

function loadTimings(): Timings {
  try {
    const raw = localStorage.getItem(TIMINGS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_TIMINGS;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return DEFAULT_TIMINGS;
    }
    const record = parsed as Record<string, unknown>;
    return {
      timeBetweenSearchCycles: parseValidNumber(
        record.timeBetweenSearchCycles,
        DEFAULT_TIMINGS.timeBetweenSearchCycles,
        150,
      ),
      timeToWaitAfterFiveSearchCycles: parseValidNumber(
        record.timeToWaitAfterFiveSearchCycles,
        DEFAULT_TIMINGS.timeToWaitAfterFiveSearchCycles,
        0,
      ),
      timeBetweenUnfollows: parseValidNumber(
        record.timeBetweenUnfollows,
        DEFAULT_TIMINGS.timeBetweenUnfollows,
        600,
      ),
      timeToWaitAfterBatch: parseValidNumber(
        record.timeToWaitAfterBatch,
        DEFAULT_TIMINGS.timeToWaitAfterBatch,
        0,
      ),
      rateLimitCooldown: parseValidNumber(
        record.rateLimitCooldown,
        DEFAULT_TIMINGS.rateLimitCooldown,
        10000,
      ),
      dryRun: typeof record.dryRun === 'boolean' ? record.dryRun : DEFAULT_TIMINGS.dryRun,
      enableProfileFallback:
        typeof record.enableProfileFallback === 'boolean'
          ? record.enableProfileFallback
          : DEFAULT_TIMINGS.enableProfileFallback,
    };
  } catch {
    return DEFAULT_TIMINGS;
  }
}

function saveTimings(timings: Timings): void {
  try {
    localStorage.setItem(TIMINGS_STORAGE_KEY, JSON.stringify(timings));
  } catch {
    // ignore storage errors
  }
}

function detectInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }

  try {
    const bg = getComputedStyle(document.body).backgroundColor;
    const match = bg.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
    if (match) {
      const r = Number(match[1]) / 255;
      const g = Number(match[2]) / 255;
      const b = Number(match[3]) / 255;
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      return luminance < 0.5 ? 'dark' : 'light';
    }
  } catch {
    // ignore computed style errors
  }

  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

const INITIAL_DETECTED_THEME: ThemeMode = detectInitialTheme();

interface AppProps {
  readonly rootEl: HTMLElement;
  readonly onDestroy: () => void;
}

function App({ rootEl, onDestroy }: AppProps) {
  const [state, setState] = useState<State>({
    status: 'initial',
  });
  const [theme, setTheme] = useState<ThemeMode>(INITIAL_DETECTED_THEME);
  const [minimized, setMinimized] = useState(false);
  const [settingMenuOpen, setSettingMenuOpen] = useState(false);

  const [scanningPaused, setScanningPaused] = useState(false);
  const scanningPausedRef = useRef(false);
  const scanStopEarlyRef = useRef(false);
  const [scanAttempt, setScanAttempt] = useState(0);
  const executedScanRef = useRef(0);
  const scanControllerRef = useRef<AbortController | null>(null);

  const [unfollowPaused, setUnfollowPaused] = useState(false);
  const unfollowPausedRef = useRef(false);
  const unfollowStopRef = useRef(false);
  const [unfollowAttempt, setUnfollowAttempt] = useState(0);
  const executedUnfollowRef = useRef(0);
  const unfollowControllerRef = useRef<AbortController | null>(null);

  const [toast, setToast] = useState<ToastState>({
    show: false,
  });
  const toastTimerRef = useRef<number | null>(null);

  const [timings, setTimingsState] = useState<Timings>(loadTimings);
  const timingsRef = useRef(timings);
  timingsRef.current = timings;

  const setTimings = (next: Timings) => {
    setTimingsState(next);
    saveTimings(next);
  };

  useEffect(() => {
    rootEl.setAttribute('data-theme', theme);
  }, [rootEl, theme]);

  useEffect(() => {
    if (minimized) {
      rootEl.classList.add('xuf--minimized');
    } else {
      rootEl.classList.remove('xuf--minimized');
    }
  }, [rootEl, minimized]);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const showToast = (text: string, style: 'success' | 'error' | 'warning' | 'info' = 'info') => {
    setToast({ show: true, text, style });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast({ show: false });
    }, 3600);
  };

  const pauseScan = () => {
    scanningPausedRef.current = !scanningPausedRef.current;
    setScanningPaused(scanningPausedRef.current);
  };

  const stopScanEarly = () => {
    scanStopEarlyRef.current = true;
    scanningPausedRef.current = false;
    setScanningPaused(false);
  };

  const pauseUnfollow = () => {
    unfollowPausedRef.current = !unfollowPausedRef.current;
    setUnfollowPaused(unfollowPausedRef.current);
  };

  const stopUnfollow = () => {
    unfollowStopRef.current = true;
    unfollowPausedRef.current = false;
    setUnfollowPaused(false);
  };

  let isActiveProcess: boolean;
  switch (state.status) {
    case 'initial':
      isActiveProcess = false;
      break;
    case 'scanning':
      isActiveProcess = state.percentage < 100 && !state.scanError;
      break;
    case 'unfollowing':
      isActiveProcess = !state.finished;
      break;
    default:
      assertUnreachable(state);
  }

  const handleClose = () => {
    scanControllerRef.current?.abort();
    unfollowControllerRef.current?.abort();
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    onDestroy();
  };

  const onScan = () => {
    if (state.status !== 'initial') {
      return;
    }
    scanningPausedRef.current = false;
    scanStopEarlyRef.current = false;
    setScanningPaused(false);
    const whitelistedResults = loadWhitelist();
    setScanAttempt(prev => prev + 1);
    setState({
      status: 'scanning',
      page: 1,
      searchTerm: '',
      currentTab: 'non_whitelisted',
      percentage: 0,
      results: [],
      selectedResults: [],
      whitelistedResults,
      filter: {
        showNonFollowers: true,
        showFollowers: false,
        showVerified: true,
        showPrivate: true,
        showWithOutProfilePicture: true,
        sortMode: 'scan_order',
      },
    });
  };

  const onRescan = () => {
    if (isActiveProcess) {
      return;
    }
    scanningPausedRef.current = false;
    scanStopEarlyRef.current = false;
    setScanningPaused(false);
    const whitelistedResults =
      state.status === 'scanning' || state.status === 'unfollowing'
        ? state.whitelistedResults
        : loadWhitelist();

    setScanAttempt(prev => prev + 1);

    if (state.status === 'scanning') {
      setState({
        ...state,
        page: 1,
        percentage: 0,
        results: [],
        selectedResults: [],
        whitelistedResults,
        scanError: undefined,
        needsFollowingNavigation: false,
        followingPath: undefined,
        scanStatusText: undefined,
      });
      return;
    }

    if (state.status === 'unfollowing') {
      setState({
        status: 'scanning',
        page: 1,
        searchTerm: '',
        currentTab: state.previousTab,
        percentage: 0,
        results: [],
        selectedResults: [],
        whitelistedResults,
        filter: state.previousScanFilter,
      });
    }
  };

  const onBackToResults = () => {
    if (state.status !== 'unfollowing') {
      return;
    }
    const unfollowedLowerIds = new Set(
      state.unfollowLog
        .filter(entry => entry.unfollowedSuccessfully && entry.stage !== 'dry_run')
        .map(entry => entry.user.id.toLowerCase()),
    );
    const updatedResults = state.previousResults.filter(
      user => !unfollowedLowerIds.has(user.id.toLowerCase()),
    );
    setState({
      status: 'scanning',
      page: 1,
      searchTerm: '',
      currentTab: state.previousTab,
      percentage: 100,
      results: updatedResults,
      activeHandle: state.activeHandle,
      whitelistedResults: state.whitelistedResults,
      selectedResults: [],
      filter: state.previousScanFilter,
    });
  };

  const handleScanFilter = (e: ChangeEvent<HTMLInputElement>) => {
    if (state.status !== 'scanning') {
      return;
    }
    const hadSelection = state.selectedResults.length > 0;
    setState({
      ...state,
      page: 1,
      selectedResults: [],
      filter: {
        ...state.filter,
        [e.currentTarget.name]: e.currentTarget.checked,
      },
    });
    if (hadSelection) {
      showToast('Filter updated and previous selection cleared', 'info');
    }
  };

  const handleUnfollowFilter = (e: ChangeEvent<HTMLInputElement>) => {
    if (state.status !== 'unfollowing') {
      return;
    }
    setState({
      ...state,
      filter: {
        ...state.filter,
        [e.currentTarget.name]: e.currentTarget.checked,
      },
    });
  };

  const toggleUser = (newStatus: boolean, user: UserNode) => {
    if (state.status !== 'scanning') {
      return;
    }
    if (newStatus) {
      if (state.selectedResults.some(s => s.id === user.id)) {
        return;
      }
      setState({
        ...state,
        selectedResults: [...state.selectedResults, user],
      });
    } else {
      setState({
        ...state,
        selectedResults: state.selectedResults.filter(result => result.id !== user.id),
      });
    }
  };

  const toggleAllUsers = (e: ChangeEvent<HTMLInputElement>) => {
    if (state.status !== 'scanning') {
      return;
    }
    if (e.currentTarget.checked) {
      setState({
        ...state,
        selectedResults: getUsersForDisplay(
          state.results,
          state.whitelistedResults,
          state.currentTab,
          state.searchTerm,
          state.filter,
        ),
      });
    } else {
      setState({
        ...state,
        selectedResults: [],
      });
    }
  };

  const onWhitelistUpdate = (updatedWhitelist: readonly UserNode[]) => {
    saveWhitelist(updatedWhitelist);
    if (state.status === 'scanning') {
      const whiteIds = new Set(updatedWhitelist.map(u => u.id.toLowerCase()));
      setState({
        ...state,
        whitelistedResults: updatedWhitelist,
        selectedResults: state.selectedResults.filter(s => !whiteIds.has(s.id.toLowerCase())),
      });
    } else if (state.status === 'unfollowing') {
      setState({
        ...state,
        whitelistedResults: updatedWhitelist,
      });
    }
  };

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isActiveProcess) {
        return;
      }
      e.preventDefault();
      e.returnValue = 'Changes you made may not be saved.';
      return 'Changes you made may not be saved.';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isActiveProcess]);

  useEffect(() => {
    if (state.status !== 'scanning' || scanAttempt === 0 || executedScanRef.current === scanAttempt) {
      return;
    }
    executedScanRef.current = scanAttempt;
    const controller = new AbortController();
    scanControllerRef.current = controller;

    const scan = async () => {
      if (!isSupportedXHostname(location.hostname)) {
        setState(prev => {
          if (prev.status !== 'scanning') {
            return prev;
          }
          return { ...prev, scanError: 'This tool only runs on x.com' };
        });
        return;
      }

      try {
        const scanResult = await scanXFollowing({
          timings: timingsRef.current,
          signal: controller.signal,
          isPaused: () => scanningPausedRef.current,
          shouldStopEarly: () => scanStopEarlyRef.current,
          onProgress: (pct, users, statusText, expectedFollowingCount) => {
            setState(prev => {
              if (prev.status !== 'scanning' || prev.percentage >= 100) {
                return prev;
              }
              return {
                ...prev,
                percentage: Math.min(99, pct),
                results: users,
                scanStatusText: statusText,
                expectedFollowingCount,
              };
            });
          },
        });
        if (controller.signal.aborted) {
          return;
        }

        const prevFailedSet = new Set(loadPreviousFailedUsernames().map(n => n.toLowerCase()));

        setState(prev => {
          if (prev.status !== 'scanning') {
            return prev;
          }
          const whiteIds = new Set(prev.whitelistedResults.map(u => u.id.toLowerCase()));
          const preselected =
            prevFailedSet.size > 0
              ? scanResult.users.filter(
                  u =>
                    prevFailedSet.has(u.username.toLowerCase()) &&
                    !whiteIds.has(u.id.toLowerCase()),
                )
              : [];
          return {
            ...prev,
            activeHandle: scanResult.activeHandle,
            results: scanResult.users,
            expectedFollowingCount: scanResult.expectedFollowingCount,
            selectedResults: preselected,
            percentage: 100,
            scanError: undefined,
            needsFollowingNavigation: false,
            followingPath: undefined,
          };
        });

        const nonFollowers = scanResult.users.filter(u => !u.follows_viewer).length;
        showToast(
          `Scan complete — ${scanResult.users.length} following, ${nonFollowers} non-followers`,
          'success',
        );
      } catch (e) {
        if (controller.signal.aborted) {
          return;
        }
        if (e instanceof FollowingNavigationError) {
          setState(prev => {
            if (prev.status !== 'scanning') {
              return prev;
            }
            return {
              ...prev,
              scanError: e.message,
              needsFollowingNavigation: true,
              followingPath: e.followingPath,
            };
          });
          showToast('Navigate to your Following page to scan', 'warning');
          return;
        }
        const message = (e as Error).message || 'Unknown error while scanning';
        setState(prev => {
          if (prev.status !== 'scanning') {
            return prev;
          }
          return { ...prev, scanError: message };
        });
        showToast(`Scan failed: ${message}`, 'error');
      }
    };

    scan();
    return () => {
      controller.abort();
      if (scanControllerRef.current === controller) {
        scanControllerRef.current = null;
      }
    };
  }, [state.status, scanAttempt]);

  useEffect(() => {
    if (state.status !== 'unfollowing') {
      return;
    }
    const nextAttempt = unfollowAttempt + 1;
    if (executedUnfollowRef.current === nextAttempt) {
      return;
    }
    executedUnfollowRef.current = nextAttempt;
    setUnfollowAttempt(nextAttempt);

    unfollowPausedRef.current = false;
    unfollowStopRef.current = false;
    setUnfollowPaused(false);

    const controller = new AbortController();
    unfollowControllerRef.current = controller;
    const selectedSnapshot = state.selectedResults;
    const activeHandle = state.activeHandle || getCurrentXHandle() || '';

    const runUnfollow = async () => {
      if (!isSupportedXHostname(location.hostname)) {
        return;
      }
      try {
        const finalLog = await unfollowXBatch(selectedSnapshot, {
          activeHandle,
          timings: timingsRef.current,
          signal: controller.signal,
          isPaused: () => unfollowPausedRef.current,
          shouldStop: () => unfollowStopRef.current,
          onProgress: (pct, log, statusText, cooldownSecondsRemaining) => {
            setState(prev => {
              if (prev.status !== 'unfollowing') {
                return prev;
              }
              return {
                ...prev,
                percentage: pct,
                unfollowLog: log,
                unfollowStatusText: statusText,
                cooldownSecondsRemaining,
              };
            });
          },
        });
        if (controller.signal.aborted) {
          return;
        }
        const okCount = finalLog.filter(entry => entry.unfollowedSuccessfully).length;
        const failCount = finalLog.length - okCount;
        setState(prev => {
          if (prev.status !== 'unfollowing') {
            return prev;
          }
          return {
            ...prev,
            percentage: 100,
            unfollowLog: finalLog,
            cooldownSecondsRemaining: undefined,
            finished: true,
          };
        });
        showToast(
          timingsRef.current.dryRun
            ? `Dry run finished — ${okCount} simulated`
            : `Unfollow batch complete: ${okCount} succeeded, ${failCount} failed`,
          failCount > 0 ? 'warning' : 'success',
        );
      } catch (e) {
        if (controller.signal.aborted) {
          return;
        }
        const msg = (e as Error).message || 'Unfollow batch interrupted';
        setState(prev => {
          if (prev.status !== 'unfollowing') {
            return prev;
          }
          return {
            ...prev,
            percentage: 100,
            unfollowStatusText: msg,
            cooldownSecondsRemaining: undefined,
            finished: true,
          };
        });
        showToast(msg, 'error');
      }
    };

    runUnfollow();
    return () => {
      controller.abort();
      if (unfollowControllerRef.current === controller) {
        unfollowControllerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  if (minimized) {
    let pillStatus = 'Ready';
    if (state.status === 'scanning') {
      pillStatus =
        state.percentage < 100 && !state.scanError
          ? `Scanning ${state.percentage}%`
          : `${state.results.length} scanned`;
    } else if (state.status === 'unfollowing') {
      pillStatus = state.finished
        ? `Done (${state.unfollowLog.length})`
        : `Unfollowing ${state.unfollowLog.length}/${state.selectedResults.length}`;
    }

    return (
      <div className='xuf-minimized-pill' role='region' aria-label='X Unfollowers minimized'>
        <Logo size={24} />
        <span className='xuf-pill-title'>X Unfollowers</span>
        <span className='xuf-pill-status iu-tabular'>{pillStatus}</span>
        <button
          type='button'
          className='iu-btn iu-btn--secondary iu-btn--sm'
          onClick={() => setMinimized(false)}
          aria-label='Expand X Unfollowers'
        >
          <ExpandIcon />
          <span>Expand</span>
        </button>
      </div>
    );
  }

  let markup: React.JSX.Element;
  const currentWhitelisted =
    state.status === 'scanning' || state.status === 'unfollowing'
      ? state.whitelistedResults
      : loadWhitelist();

  switch (state.status) {
    case 'initial':
      markup = <NotSearching onScan={onScan} whitelistedCount={currentWhitelisted.length} />;
      break;

    case 'scanning':
      markup = (
        <Searching
          state={state}
          timings={timings}
          handleScanFilter={handleScanFilter}
          toggleUser={toggleUser}
          pauseScan={pauseScan}
          stopScanEarly={stopScanEarly}
          setState={setState}
          scanningPaused={scanningPaused}
          onRetryScan={onRescan}
          onOpenSettings={() => setSettingMenuOpen(true)}
          UserCheckIcon={UserCheckIcon}
          UserUncheckIcon={UserUncheckIcon}
        />
      );
      break;

    case 'unfollowing':
      markup = (
        <Unfollowing
          state={state}
          handleUnfollowFilter={handleUnfollowFilter}
          unfollowPaused={unfollowPaused}
          onPauseUnfollow={pauseUnfollow}
          onStopUnfollow={stopUnfollow}
          onBackToResults={onBackToResults}
          onRescan={onRescan}
        />
      );
      break;

    default:
      assertUnreachable(state);
  }

  return (
    <main className='overlay' role='main'>
      <Toolbar
        state={state}
        setState={setState}
        isActiveProcess={isActiveProcess}
        toggleAllUsers={toggleAllUsers}
        onRescan={onRescan}
        onOpenSettings={() => setSettingMenuOpen(true)}
        onMinimize={() => setMinimized(true)}
        onClose={handleClose}
        theme={theme}
        onToggleTheme={toggleTheme}
        onNotify={showToast}
      />

      {markup}

      {settingMenuOpen && (
        <SettingMenu
          setSettingState={setSettingMenuOpen}
          currentTimings={timings}
          setTimings={setTimings}
          whitelistedUsers={currentWhitelisted}
          onWhitelistUpdate={onWhitelistUpdate}
        />
      )}

      {toast.show && (
        <Toast
          show={toast.show}
          style={toast.style}
          message={toast.text || ''}
          onClose={() => setToast({ show: false })}
        />
      )}
    </main>
  );
}

function destroyExistingRoot(): void {
  const existing = document.getElementById(XUF_ROOT_ID);
  if (existing) {
    // eslint-disable-next-line react/no-deprecated
    render(null, existing);
    existing.remove();
  }
  const styles = document.querySelectorAll('style[data-xuf-style]');
  for (let i = 0; i < styles.length - 1; i++) {
    styles[i].remove();
  }
}

if (isSupportedXHostname(location.hostname)) {
  destroyExistingRoot();

  const root = document.createElement('div');
  root.id = XUF_ROOT_ID;
  root.className = 'xuf';
  root.setAttribute('data-theme', INITIAL_DETECTED_THEME);

  const stopHotkeyLeak = (e: Event) => {
    e.stopPropagation();
  };
  root.addEventListener('keydown', stopHotkeyLeak);
  root.addEventListener('keyup', stopHotkeyLeak);
  root.addEventListener('keypress', stopHotkeyLeak);

  document.body.appendChild(root);

  const onDestroy = () => {
    root.removeEventListener('keydown', stopHotkeyLeak);
    root.removeEventListener('keyup', stopHotkeyLeak);
    root.removeEventListener('keypress', stopHotkeyLeak);
    // eslint-disable-next-line react/no-deprecated
    render(null, root);
    root.remove();
    document.querySelectorAll('style[data-xuf-style]').forEach(el => el.remove());
  };

  // eslint-disable-next-line react/no-deprecated
  render(<App rootEl={root} onDestroy={onDestroy} />, root);
} else {
  alert('X Unfollowers can only run on x.com.');
}
