import React, { useState } from 'react';
import {
  assertUnreachable,
  getCurrentPageUnfollowers,
  getMaxPage,
  getUsersForDisplay,
} from '../utils/utils';
import { State } from '../model/state';
import { UserNode } from '../model/user';
import { Timings } from '../model/timings';
import { SortMode } from '../model/scanning-filter';
import { saveWhitelist } from '../utils/whitelist-manager';
import {
  AlertIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  LockIcon,
  PauseIcon,
  PlayIcon,
  StopIcon,
  VerifiedIcon,
} from './icons/ActionIcons';

type RelationshipMode = 'non_followers' | 'all' | 'mutuals';

export interface SearchingProps {
  readonly state: State;
  readonly setState: (state: State) => void;
  readonly timings: Timings;
  readonly scanningPaused: boolean;
  readonly pauseScan: () => void;
  readonly stopScanEarly: () => void;
  readonly handleScanFilter: (e: React.ChangeEvent<HTMLInputElement>) => void;
  readonly toggleUser: (checked: boolean, user: UserNode) => void;
  readonly onRetryScan: () => void;
  readonly onOpenSettings?: () => void;
  readonly UserCheckIcon: React.FC;
  readonly UserUncheckIcon: React.FC;
}

function getInitials(name: string): string {
  const clean = name.trim().replace(/^@/, '');
  if (!clean) {
    return 'X';
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export const Searching = ({
  state,
  setState,
  timings,
  scanningPaused,
  pauseScan,
  stopScanEarly,
  handleScanFilter,
  toggleUser,
  onRetryScan,
  onOpenSettings,
  UserCheckIcon,
  UserUncheckIcon,
}: SearchingProps) => {
  const [confirmUnfollow, setConfirmUnfollow] = useState(false);

  if (state.status !== 'scanning') {
    return null;
  }

  const relationshipMode: RelationshipMode =
    state.filter.showNonFollowers && state.filter.showFollowers
      ? 'all'
      : state.filter.showFollowers
        ? 'mutuals'
        : 'non_followers';

  const setRelationshipMode = (mode: RelationshipMode) => {
    const showNonFollowers = mode === 'non_followers' || mode === 'all';
    const showFollowers = mode === 'mutuals' || mode === 'all';
    if (
      state.filter.showNonFollowers === showNonFollowers &&
      state.filter.showFollowers === showFollowers
    ) {
      return;
    }
    setConfirmUnfollow(false);
    setState({
      ...state,
      page: 1,
      selectedResults: [],
      filter: {
        ...state.filter,
        showNonFollowers,
        showFollowers,
      },
    });
  };

  const setSortMode = (sortMode: SortMode) => {
    if (state.filter.sortMode === sortMode) {
      return;
    }
    setState({
      ...state,
      page: 1,
      filter: {
        ...state.filter,
        sortMode,
      },
    });
  };

  const usersForDisplay = getUsersForDisplay(
    state.results,
    state.whitelistedResults,
    state.currentTab,
    state.searchTerm,
    state.filter,
  );

  const nonFollowersModeCount = getUsersForDisplay(
    state.results,
    state.whitelistedResults,
    state.currentTab,
    state.searchTerm,
    { ...state.filter, showNonFollowers: true, showFollowers: false },
  ).length;

  const allFollowingModeCount = getUsersForDisplay(
    state.results,
    state.whitelistedResults,
    state.currentTab,
    state.searchTerm,
    { ...state.filter, showNonFollowers: true, showFollowers: true },
  ).length;

  const mutualsModeCount = getUsersForDisplay(
    state.results,
    state.whitelistedResults,
    state.currentTab,
    state.searchTerm,
    { ...state.filter, showNonFollowers: false, showFollowers: true },
  ).length;

  const nonWhitelistedTotal = getUsersForDisplay(
    state.results,
    state.whitelistedResults,
    'non_whitelisted',
    state.searchTerm,
    state.filter,
  ).length;

  const whitelistedMatchingTotal = getUsersForDisplay(
    state.results,
    state.whitelistedResults,
    'whitelisted',
    state.searchTerm,
    state.filter,
  ).length;

  const maxPage = getMaxPage(usersForDisplay);
  const safePage = Math.min(state.page, maxPage);
  const pageUsers = getCurrentPageUnfollowers(usersForDisplay, safePage, state.filter.sortMode);
  const isScanning = state.percentage < 100 && !state.scanError;

  let currentLetter = '';
  const renderAlphabetHeading = (firstLetter: string) => {
    currentLetter = firstLetter;
    return <div className='alphabet-character'>{currentLetter}</div>;
  };

  const toggleWhitelistUser = (user: UserNode) => {
    let whitelistedResults: readonly UserNode[] = [];
    switch (state.currentTab) {
      case 'non_whitelisted':
        if (state.whitelistedResults.some(r => r.id.toLowerCase() === user.id.toLowerCase())) {
          whitelistedResults = state.whitelistedResults;
        } else {
          whitelistedResults = [...state.whitelistedResults, user];
        }
        break;
      case 'whitelisted':
        whitelistedResults = state.whitelistedResults.filter(
          result => result.id.toLowerCase() !== user.id.toLowerCase(),
        );
        break;
      default:
        assertUnreachable(state.currentTab);
    }
    saveWhitelist(whitelistedResults);
    setState({
      ...state,
      whitelistedResults,
      selectedResults: state.selectedResults.filter(s => s.id.toLowerCase() !== user.id.toLowerCase()),
    });
  };

  const startUnfollow = () => {
    if (state.selectedResults.length === 0) {
      return;
    }
    setConfirmUnfollow(false);
    setState({
      status: 'unfollowing',
      searchTerm: '',
      percentage: 0,
      selectedResults: state.selectedResults,
      unfollowLog: [],
      filter: {
        showSucceeded: true,
        showFailed: true,
      },
      previousResults: state.results,
      activeHandle: state.activeHandle,
      whitelistedResults: state.whitelistedResults,
      previousTab: state.currentTab,
      previousScanFilter: state.filter,
      finished: false,
    });
  };

  const actionVerb = timings.dryRun ? 'Simulate' : 'Unfollow';

  return (
    <section className='workspace-layout'>
      <aside className='app-sidebar'>
        <div className='sidebar-section'>
          <p className='sidebar-heading'>View</p>
          <div className='mode-group' role='radiogroup' aria-label='Relationship view'>
            <button
              type='button'
              role='radio'
              aria-checked={relationshipMode === 'non_followers'}
              className={`mode-btn ${relationshipMode === 'non_followers' ? 'mode-btn--active' : ''}`}
              onClick={() => setRelationshipMode('non_followers')}
            >
              <span>Non-followers</span>
              <span className='mode-count iu-tabular'>{nonFollowersModeCount}</span>
            </button>
            <button
              type='button'
              role='radio'
              aria-checked={relationshipMode === 'all'}
              className={`mode-btn ${relationshipMode === 'all' ? 'mode-btn--active' : ''}`}
              onClick={() => setRelationshipMode('all')}
            >
              <span>All following</span>
              <span className='mode-count iu-tabular'>{allFollowingModeCount}</span>
            </button>
            <button
              type='button'
              role='radio'
              aria-checked={relationshipMode === 'mutuals'}
              className={`mode-btn ${relationshipMode === 'mutuals' ? 'mode-btn--active' : ''}`}
              onClick={() => setRelationshipMode('mutuals')}
            >
              <span>Mutuals</span>
              <span className='mode-count iu-tabular'>{mutualsModeCount}</span>
            </button>
          </div>
        </div>

        <div className='sidebar-section'>
          <p className='sidebar-heading'>Account types</p>
          <div className='filter-group'>
            <label className='filter-row'>
              <input
                type='checkbox'
                name='showVerified'
                checked={state.filter.showVerified}
                onChange={handleScanFilter}
              />
              <span>Include verified</span>
            </label>
            <label className='filter-row'>
              <input
                type='checkbox'
                name='showPrivate'
                checked={state.filter.showPrivate}
                onChange={handleScanFilter}
              />
              <span>Include protected</span>
            </label>
            <label className='filter-row'>
              <input
                type='checkbox'
                name='showWithOutProfilePicture'
                checked={state.filter.showWithOutProfilePicture}
                onChange={handleScanFilter}
              />
              <span>Include default avatars</span>
            </label>
          </div>
        </div>

        <div className='sidebar-section'>
          <p className='sidebar-heading'>Sort</p>
          <div className='sort-group' role='radiogroup' aria-label='Sort order'>
            <button
              type='button'
              role='radio'
              aria-checked={state.filter.sortMode === 'scan_order'}
              className={`sort-btn ${state.filter.sortMode === 'scan_order' ? 'sort-btn--active' : ''}`}
              onClick={() => setSortMode('scan_order')}
            >
              Scan order
            </button>
            <button
              type='button'
              role='radio'
              aria-checked={state.filter.sortMode === 'alphabetical'}
              className={`sort-btn ${state.filter.sortMode === 'alphabetical' ? 'sort-btn--active' : ''}`}
              onClick={() => setSortMode('alphabetical')}
            >
              A–Z
            </button>
          </div>
        </div>

        <div className='sidebar-stats'>
          <div className='stat-row'>
            <span className='stat-label'>Displayed</span>
            <span className='stat-value iu-tabular'>{usersForDisplay.length}</span>
          </div>
          <div className='stat-row'>
            <span className='stat-label'>Scanned</span>
            <span className='stat-value iu-tabular'>
              {state.results.length}
              {state.expectedFollowingCount !== undefined ? ` / ${state.expectedFollowingCount}` : ''}
            </span>
          </div>
          <div className='stat-row'>
            <span className='stat-label'>Whitelisted</span>
            <span className='stat-value iu-tabular'>{state.whitelistedResults.length}</span>
          </div>
          <div className='stat-row'>
            <span className='stat-label'>Selected</span>
            <span className='stat-value iu-tabular stat-value--accent'>{state.selectedResults.length}</span>
          </div>
          {onOpenSettings && (
            <button
              type='button'
              className='iu-btn iu-btn--secondary iu-btn--sm iu-btn--full sidebar-whitelist-btn'
              onClick={onOpenSettings}
            >
              Manage whitelist (JSON)
            </button>
          )}
        </div>

        {isScanning && (
          <div className='controls-stack'>
            <button
              type='button'
              className='iu-btn iu-btn--secondary iu-btn--full'
              onClick={pauseScan}
            >
              {scanningPaused ? <PlayIcon /> : <PauseIcon />}
              <span>{scanningPaused ? 'Resume scan' : 'Pause scan'}</span>
            </button>
            <button
              type='button'
              className='iu-btn iu-btn--ghost iu-btn--full'
              onClick={stopScanEarly}
            >
              <StopIcon />
              <span>Stop &amp; show results</span>
            </button>
          </div>
        )}

        <div className='sidebar-pagination'>
          <span className='sidebar-heading'>Page</span>
          <div className='pagination-controls'>
            <button
              type='button'
              className='page-btn'
              disabled={safePage <= 1}
              aria-label='Previous page'
              onClick={() => {
                if (safePage > 1) {
                  setState({ ...state, page: safePage - 1 });
                }
              }}
            >
              <ChevronLeftIcon />
            </button>
            <span className='page-indicator iu-tabular'>
              {safePage} / {maxPage}
            </span>
            <button
              type='button'
              className='page-btn'
              disabled={safePage >= maxPage}
              aria-label='Next page'
              onClick={() => {
                if (safePage < maxPage) {
                  setState({ ...state, page: safePage + 1 });
                }
              }}
            >
              <ChevronRightIcon />
            </button>
          </div>
        </div>

        <div className='sidebar-footer-action'>
          {!confirmUnfollow ? (
            <button
              type='button'
              className='iu-btn iu-btn--danger iu-btn--full'
              disabled={state.selectedResults.length === 0 || isScanning}
              onClick={() => setConfirmUnfollow(true)}
            >
              {actionVerb} ({state.selectedResults.length})
            </button>
          ) : (
            <div className='inline-confirm-box inline-confirm-box--stacked' role='alert'>
              <span>
                {timings.dryRun ? 'Simulate unfollowing' : 'Unfollow'} {state.selectedResults.length}{' '}
                selected {state.selectedResults.length === 1 ? 'account' : 'accounts'}?
              </span>
              <div className='inline-confirm-actions'>
                <button
                  type='button'
                  className='iu-btn iu-btn--secondary iu-btn--sm'
                  onClick={() => setConfirmUnfollow(false)}
                >
                  Cancel
                </button>
                <button
                  type='button'
                  className='iu-btn iu-btn--danger iu-btn--sm'
                  onClick={startUnfollow}
                >
                  Confirm
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      <article className='results-container'>
        <nav className='tabs-container' role='tablist' aria-label='Account whitelist filter'>
          <button
            type='button'
            role='tab'
            aria-selected={state.currentTab === 'non_whitelisted'}
            className={`tab ${state.currentTab === 'non_whitelisted' ? 'tab-active' : ''}`}
            onClick={() => {
              if (state.currentTab === 'non_whitelisted') {
                return;
              }
              setConfirmUnfollow(false);
              setState({
                ...state,
                page: 1,
                currentTab: 'non_whitelisted',
                selectedResults: [],
              });
            }}
          >
            <span>Non-whitelisted</span>
            <span className='tab-count iu-tabular'>{nonWhitelistedTotal}</span>
          </button>

          <button
            type='button'
            role='tab'
            aria-selected={state.currentTab === 'whitelisted'}
            className={`tab ${state.currentTab === 'whitelisted' ? 'tab-active' : ''}`}
            onClick={() => {
              if (state.currentTab === 'whitelisted') {
                return;
              }
              setConfirmUnfollow(false);
              setState({
                ...state,
                page: 1,
                currentTab: 'whitelisted',
                selectedResults: [],
              });
            }}
          >
            <span>Whitelisted</span>
            <span className='tab-count iu-tabular'>{whitelistedMatchingTotal}</span>
          </button>
        </nav>

        {isScanning && (
          <div className='status-banner' role='status'>
            <span className={`iu-status-dot ${scanningPaused ? 'iu-status-dot--warn' : 'iu-status-dot--live'}`} aria-hidden='true' />
            <span>
              {scanningPaused
                ? `Scan paused at ${state.percentage}%`
                : state.scanStatusText || `Scanning X following list (${state.percentage}%)`}
            </span>
          </div>
        )}

        {state.scanError && (
          <div className='error-banner' role='alert'>
            <div className='error-banner-text'>
              <AlertIcon />
              <div>
                <span>{state.scanError}</span>
                {state.needsFollowingNavigation && (
                  <p className='error-banner-hint'>
                    Open your Following page, then paste the script again after the page loads.
                  </p>
                )}
              </div>
            </div>
            <div className='error-banner-actions'>
              {state.needsFollowingNavigation && state.followingPath && (
                <button
                  type='button'
                  className='iu-btn iu-btn--primary iu-btn--sm'
                  onClick={() => location.assign(state.followingPath!)}
                >
                  Open Following page
                </button>
              )}
              <button
                type='button'
                className='iu-btn iu-btn--secondary iu-btn--sm'
                onClick={onRetryScan}
              >
                Retry scan
              </button>
            </div>
          </div>
        )}

        {isScanning && state.results.length === 0 && (
          <div className='skeleton-list' aria-hidden='true'>
            {[1, 2, 3, 4, 5].map(idx => (
              <div className='skeleton-row' key={idx}>
                <div className='skeleton-avatar' />
                <div className='skeleton-lines'>
                  <div className='skeleton-line skeleton-line--name' />
                  <div className='skeleton-line skeleton-line--sub' />
                </div>
              </div>
            ))}
          </div>
        )}

        {!isScanning && !state.scanError && usersForDisplay.length === 0 && (
          <div className='empty-state'>
            <h3>
              {state.searchTerm !== ''
                ? `No accounts match "${state.searchTerm}"`
                : state.currentTab === 'whitelisted'
                  ? 'No whitelisted accounts match the active view'
                  : relationshipMode === 'mutuals'
                    ? 'No mutual followers found'
                    : relationshipMode === 'all'
                      ? 'No matching following accounts found'
                      : 'No matching non-followers found'}
            </h3>
            <p>
              {state.searchTerm !== ''
                ? 'Clear the search filter or switch views to inspect other accounts.'
                : state.currentTab === 'whitelisted'
                  ? 'Use the Whitelist button on any account row to keep it protected.'
                  : relationshipMode === 'non_followers' && state.results.length > 0
                    ? 'Everyone scanned follows you back. Switch to All following or Mutuals in the sidebar to view them.'
                    : 'Adjust your Account types filters or switch views in the sidebar.'}
            </p>
            <div className='empty-state-actions'>
              {state.searchTerm !== '' && (
                <button
                  type='button'
                  className='iu-btn iu-btn--secondary iu-btn--sm'
                  onClick={() => setState({ ...state, searchTerm: '', page: 1 })}
                >
                  Clear search
                </button>
              )}
              {relationshipMode === 'non_followers' &&
                state.results.length > 0 &&
                allFollowingModeCount > 0 && (
                  <button
                    type='button'
                    className='iu-btn iu-btn--secondary iu-btn--sm'
                    onClick={() => setRelationshipMode('all')}
                  >
                    View all following ({allFollowingModeCount})
                  </button>
                )}
            </div>
          </div>
        )}

        <div className='results-list'>
          {pageUsers.map(user => {
            const firstLetter = user.username.substring(0, 1).toUpperCase();
            const isChecked = state.selectedResults.some(s => s.id === user.id);
            const showHeader = state.filter.sortMode === 'alphabetical' && firstLetter !== currentLetter;
            const hasDistinctDisplayName =
              Boolean(user.full_name) && user.full_name.toLowerCase() !== user.username.toLowerCase();

            return (
              <React.Fragment key={user.id}>
                {showHeader && renderAlphabetHeading(firstLetter)}
                <div className={`result-item ${isChecked ? 'result-item--selected' : ''}`}>
                  <label className='result-select-area'>
                    <input
                      className='account-checkbox'
                      type='checkbox'
                      checked={isChecked}
                      aria-label={`Select @${user.username}`}
                      onChange={e => toggleUser(e.currentTarget.checked, user)}
                    />
                    <div
                      className='avatar-container'
                      onClick={e => {
                        e.preventDefault();
                        e.stopPropagation();
                        toggleWhitelistUser(user);
                      }}
                      title={
                        state.currentTab === 'non_whitelisted'
                          ? `Whitelist @${user.username}`
                          : `Remove @${user.username} from whitelist`
                      }
                    >
                      {user.profile_pic_url ? (
                        <img
                          className='avatar'
                          alt={`${user.username} avatar`}
                          src={user.profile_pic_url}
                          loading='lazy'
                        />
                      ) : (
                        <span className='avatar avatar--fallback' aria-hidden='true'>
                          {getInitials(user.full_name || user.username)}
                        </span>
                      )}
                    </div>
                    <div className='user-meta'>
                      <div className='user-name-line'>
                        <a
                          className='username-link'
                          target='_blank'
                          href={`https://x.com/${encodeURIComponent(user.username)}`}
                          rel='noreferrer'
                          onClick={e => e.stopPropagation()}
                        >
                          {hasDistinctDisplayName ? (
                            <>
                              <span className='user-display-name'>{user.full_name}</span>
                              <span className='user-handle-muted'>@{user.username}</span>
                            </>
                          ) : (
                            <span>@{user.username}</span>
                          )}
                          <ExternalLinkIcon />
                        </a>
                        {user.is_verified && (
                          <span className='account-tag account-tag--verified' title='Verified account'>
                            <VerifiedIcon />
                            <span>Verified</span>
                          </span>
                        )}
                        {user.is_private && (
                          <span className='account-tag account-tag--protected' title='Protected account'>
                            <LockIcon />
                            <span>Protected</span>
                          </span>
                        )}
                      </div>
                      <span
                        className={`user-status-sub ${user.follows_viewer ? 'user-status-sub--mutual' : ''}`}
                      >
                        {user.follows_viewer ? 'Follows you' : 'Does not follow back'}
                      </span>
                      {user.bio && <span className='user-bio-line'>{user.bio}</span>}
                    </div>
                  </label>

                  <div className='result-row-actions'>
                    <button
                      type='button'
                      className={`iu-btn iu-btn--sm ${
                        state.currentTab === 'whitelisted' ? 'iu-btn--accent-soft' : 'iu-btn--secondary'
                      }`}
                      onClick={() => toggleWhitelistUser(user)}
                      title={
                        state.currentTab === 'non_whitelisted'
                          ? `Protect @${user.username} in whitelist`
                          : `Remove @${user.username} from whitelist`
                      }
                    >
                      {state.currentTab === 'non_whitelisted' ? <UserCheckIcon /> : <UserUncheckIcon />}
                      <span>{state.currentTab === 'non_whitelisted' ? 'Whitelist' : 'Remove'}</span>
                    </button>
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </article>
    </section>
  );
};
