import React from 'react';
import { getCurrentXHandle, isOnFollowingPath, loadPreviousFailedUsernames } from '../utils/x-dom';
import { XBrandIcon } from './icons/ActionIcons';
import { Logo } from './icons/Logo';

interface NotSearchingProps {
  readonly onScan?: () => void;
  readonly whitelistedCount?: number;
}

export const NotSearching = ({ onScan, whitelistedCount = 0 }: NotSearchingProps) => {
  const activeHandle = getCurrentXHandle();
  const onFollowing = activeHandle ? isOnFollowingPath(activeHandle) : false;
  const previousFailedCount = loadPreviousFailedUsernames().length;

  return (
    <section className='iu-launch'>
      <div className='iu-launch-card'>
        <div className='iu-launch-head'>
          <Logo size={42} />
          <div className='iu-launch-meta'>
            <span className={`iu-mono-pill ${activeHandle ? '' : 'iu-mono-pill--warn'}`}>
              <span
                className={`iu-status-dot ${activeHandle ? '' : 'iu-status-dot--warn'}`}
                aria-hidden='true'
              />
              <XBrandIcon size={12} />
              <span>
                {activeHandle ? `session · @${activeHandle}` : 'handle not detected — sign in on x.com'}
              </span>
            </span>
          </div>
        </div>

        <h1 className='iu-launch-title'>Find who doesn&apos;t follow you back on X</h1>
        <p className='iu-launch-desc'>
          Scans your Following list directly inside this tab, reads the &ldquo;Follows you&rdquo; badge on each account, keeps your whitelist local, and unfollows selected handles with multi-stage retries.
        </p>

        {activeHandle && !onFollowing && (
          <p className='iu-launch-note'>
            You are not currently on <span className='iu-inline-code'>/{activeHandle}/following</span> — starting the scan will navigate there automatically.
          </p>
        )}

        {previousFailedCount > 0 && (
          <p className='iu-launch-note iu-launch-note--warn'>
            {previousFailedCount}{' '}
            {previousFailedCount === 1 ? 'account' : 'accounts'} from last run still pending (auto-selected after scan).
          </p>
        )}

        <div className='iu-launch-actions'>
          <button type='button' className='iu-btn iu-btn--primary iu-btn--lg' onClick={onScan}>
            Start scan
          </button>
        </div>

        <div className='iu-launch-footer'>
          <span className='iu-tabular'>
            {whitelistedCount} {whitelistedCount === 1 ? 'account' : 'accounts'} whitelisted locally
          </span>
          <span>No API · no password · no servers</span>
        </div>
      </div>
    </section>
  );
};
