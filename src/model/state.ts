import { UserNode } from './user';
import { ScanningTab } from './scanning-tab';
import { ScanningFilter } from './scanning-filter';
import { UnfollowLogEntry } from './unfollow-log-entry';
import { UnfollowFilter } from './unfollow-filter';

export interface ScanningState {
  readonly status: 'scanning';
  readonly page: number;
  readonly currentTab: ScanningTab;
  readonly searchTerm: string;
  readonly percentage: number;
  readonly results: readonly UserNode[];
  readonly activeHandle?: string;
  readonly expectedFollowingCount?: number;
  readonly scanStatusText?: string;
  readonly whitelistedResults: readonly UserNode[];
  readonly selectedResults: readonly UserNode[];
  readonly filter: ScanningFilter;
  readonly scanError?: string;
  readonly needsFollowingNavigation?: boolean;
  readonly followingPath?: string;
}

export interface UnfollowingState {
  readonly status: 'unfollowing';
  readonly searchTerm: string;
  readonly percentage: number;
  readonly selectedResults: readonly UserNode[];
  readonly unfollowLog: readonly UnfollowLogEntry[];
  readonly filter: UnfollowFilter;
  readonly previousResults: readonly UserNode[];
  readonly activeHandle?: string;
  readonly unfollowStatusText?: string;
  readonly cooldownSecondsRemaining?: number;
  readonly whitelistedResults: readonly UserNode[];
  readonly previousTab: ScanningTab;
  readonly previousScanFilter: ScanningFilter;
  readonly finished?: boolean;
}

export type State = { readonly status: 'initial' } | ScanningState | UnfollowingState;
