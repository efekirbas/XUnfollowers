export interface Timings {
  readonly timeBetweenSearchCycles: number;
  readonly timeToWaitAfterFiveSearchCycles: number;
  readonly timeBetweenUnfollows: number;
  readonly timeToWaitAfterBatch: number;
  readonly rateLimitCooldown: number;
  readonly dryRun: boolean;
  readonly enableProfileFallback: boolean;
}
