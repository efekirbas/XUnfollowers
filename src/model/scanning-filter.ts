export type SortMode = 'scan_order' | 'alphabetical';

export interface ScanningFilter {
  readonly showNonFollowers: boolean;
  readonly showFollowers: boolean;
  readonly showVerified: boolean;
  readonly showPrivate: boolean;
  readonly showWithOutProfilePicture: boolean;
  readonly sortMode: SortMode;
}
