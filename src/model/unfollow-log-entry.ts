import { UserNode } from './user';

export type UnfollowStage = 'list' | 'retry' | 'profile' | 'dry_run';

export interface UnfollowLogEntry {
  readonly user: UserNode;
  readonly unfollowedSuccessfully: boolean;
  readonly stage?: UnfollowStage;
  readonly note?: string;
}
