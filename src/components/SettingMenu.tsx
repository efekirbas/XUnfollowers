import React, { useEffect, useRef, useState } from 'react';
import { Timings } from '../model/timings';
import { UserNode } from '../model/user';
import { WhitelistManager } from './WhitelistManager';
import { AlertIcon, CloseIcon } from './icons/ActionIcons';

interface SettingMenuProps {
  readonly setSettingState: (state: boolean) => void;
  readonly currentTimings: Timings;
  readonly setTimings: (timings: Timings) => void;
  readonly whitelistedUsers: readonly UserNode[];
  readonly onWhitelistUpdate: (users: readonly UserNode[]) => void;
}

export const SettingMenu = ({
  setSettingState,
  currentTimings,
  setTimings,
  whitelistedUsers,
  onWhitelistUpdate,
}: SettingMenuProps) => {
  const [timeBetweenSearchCycles, setTimeBetweenSearchCycles] = useState(
    currentTimings.timeBetweenSearchCycles,
  );
  const [timeToWaitAfterFiveSearchCycles, setTimeToWaitAfterFiveSearchCycles] = useState(
    currentTimings.timeToWaitAfterFiveSearchCycles,
  );
  const [timeBetweenUnfollows, setTimeBetweenUnfollows] = useState(currentTimings.timeBetweenUnfollows);
  const [timeToWaitAfterBatch, setTimeToWaitAfterBatch] = useState(currentTimings.timeToWaitAfterBatch);
  const [rateLimitCooldown, setRateLimitCooldown] = useState(currentTimings.rateLimitCooldown);
  const [dryRun, setDryRun] = useState(currentTimings.dryRun);
  const [enableProfileFallback, setEnableProfileFallback] = useState(
    currentTimings.enableProfileFallback,
  );

  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  const handleSave = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTimings({
      timeBetweenSearchCycles: Math.max(150, timeBetweenSearchCycles),
      timeToWaitAfterFiveSearchCycles: Math.max(0, timeToWaitAfterFiveSearchCycles),
      timeBetweenUnfollows: Math.max(600, timeBetweenUnfollows),
      timeToWaitAfterBatch: Math.max(0, timeToWaitAfterBatch),
      rateLimitCooldown: Math.max(10000, rateLimitCooldown),
      dryRun,
      enableProfileFallback,
    });
    setSettingState(false);
  };

  const handleInputChange = (
    event: React.ChangeEvent<HTMLInputElement>,
    setter: (value: number) => void,
  ) => {
    const value = Number(event.currentTarget.value);
    if (!Number.isNaN(value)) {
      setter(value);
    }
  };

  return (
    <div
      className='backdrop'
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setSettingState(false);
        }
      }}
      onClick={e => {
        if (e.target === e.currentTarget) {
          setSettingState(false);
        }
      }}
    >
      <form
        className='setting-menu'
        role='dialog'
        aria-modal='true'
        aria-labelledby='settings-modal-title'
        onSubmit={handleSave}
      >
        <div className='setting-modal-header'>
          <div>
            <h2 id='settings-modal-title'>Settings &amp; whitelist</h2>
            <p className='setting-modal-subtitle'>
              Configure X pacing thresholds, execution mode, and locally saved accounts
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type='button'
            className='iu-icon-btn'
            onClick={() => setSettingState(false)}
            aria-label='Close settings'
          >
            <CloseIcon />
          </button>
        </div>

        <div className='setting-modal-body'>
          <section className='settings-module'>
            <div className='module-header'>
              <h3>Scroll &amp; unfollow pacing</h3>
            </div>

            <div className='settings-content'>
              <div className='row'>
                <label className='row-label' htmlFor='searchCycles'>
                  Delay between scroll steps
                </label>
                <div className='input-unit-wrap'>
                  <input
                    type='number'
                    id='searchCycles'
                    name='searchCycles'
                    min={150}
                    max={999999}
                    value={timeBetweenSearchCycles}
                    onChange={e => handleInputChange(e, setTimeBetweenSearchCycles)}
                  />
                  <span className='unit-tag'>ms</span>
                </div>
              </div>

              <div className='row'>
                <label className='row-label' htmlFor='tenSearchCycles'>
                  Pause every 10 scroll steps
                </label>
                <div className='input-unit-wrap'>
                  <input
                    type='number'
                    id='tenSearchCycles'
                    name='tenSearchCycles'
                    min={0}
                    max={999999}
                    value={timeToWaitAfterFiveSearchCycles}
                    onChange={e => handleInputChange(e, setTimeToWaitAfterFiveSearchCycles)}
                  />
                  <span className='unit-tag'>ms</span>
                </div>
              </div>

              <div className='row'>
                <label className='row-label' htmlFor='timeBetweenUnfollow'>
                  Delay between unfollows
                </label>
                <div className='input-unit-wrap'>
                  <input
                    type='number'
                    id='timeBetweenUnfollow'
                    name='timeBetweenUnfollow'
                    min={600}
                    max={999999}
                    value={timeBetweenUnfollows}
                    onChange={e => handleInputChange(e, setTimeBetweenUnfollows)}
                  />
                  <span className='unit-tag'>ms</span>
                </div>
              </div>

              <div className='row'>
                <label className='row-label' htmlFor='timeAfterBatch'>
                  Cooldown after every 10 unfollows
                </label>
                <div className='input-unit-wrap'>
                  <input
                    type='number'
                    id='timeAfterBatch'
                    name='timeAfterBatch'
                    min={0}
                    max={999999}
                    value={timeToWaitAfterBatch}
                    onChange={e => handleInputChange(e, setTimeToWaitAfterBatch)}
                  />
                  <span className='unit-tag'>ms</span>
                </div>
              </div>

              <div className='row'>
                <label className='row-label' htmlFor='rateLimitCooldown'>
                  Rate-limit cooldown
                </label>
                <div className='input-unit-wrap'>
                  <input
                    type='number'
                    id='rateLimitCooldown'
                    name='rateLimitCooldown'
                    min={10000}
                    max={999999}
                    value={rateLimitCooldown}
                    onChange={e => handleInputChange(e, setRateLimitCooldown)}
                  />
                  <span className='unit-tag'>ms</span>
                </div>
              </div>

              <label className='row row--checkbox'>
                <span className='row-label'>Dry run (simulate, no unfollows)</span>
                <input
                  type='checkbox'
                  checked={dryRun}
                  onChange={e => setDryRun(e.currentTarget.checked)}
                />
              </label>

              <label className='row row--checkbox'>
                <span className='row-label'>Profile-page fallback for stubborn accounts</span>
                <input
                  type='checkbox'
                  checked={enableProfileFallback}
                  onChange={e => setEnableProfileFallback(e.currentTarget.checked)}
                />
              </label>

              <div className='warning-container'>
                <span className='warning-icon' aria-hidden='true'>
                  <AlertIcon />
                </span>
                <p className='warning-text'>
                  Lowering intervals too aggressively can trigger X rate limits, toast errors, or temporary account restrictions.
                </p>
              </div>
            </div>
          </section>

          <hr className='module-divider' />

          <section className='whitelist-module'>
            <WhitelistManager
              whitelistedUsers={whitelistedUsers}
              onWhitelistUpdate={onWhitelistUpdate}
            />
          </section>
        </div>

        <div className='btn-container'>
          <button
            className='iu-btn iu-btn--secondary'
            type='button'
            onClick={() => setSettingState(false)}
          >
            Cancel
          </button>
          <button className='iu-btn iu-btn--primary' type='submit'>
            Save settings
          </button>
        </div>
      </form>
    </div>
  );
};
