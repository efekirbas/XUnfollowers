import React, { useRef, useState } from 'react';
import { UserNode } from '../model/user';
import { exportWhitelist, importWhitelist, clearWhitelist, mergeWhitelists } from '../utils/whitelist-manager';
import { AlertIcon, CheckIcon, DownloadIcon, TrashIcon, UploadIcon } from './icons/ActionIcons';

interface WhitelistManagerProps {
  whitelistedUsers: readonly UserNode[];
  onWhitelistUpdate: (users: readonly UserNode[]) => void;
}

export const WhitelistManager = ({ whitelistedUsers, onWhitelistUpdate }: WhitelistManagerProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('merge');
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleExport = () => {
    const exported = exportWhitelist(whitelistedUsers);
    if (!exported) {
      setMessage({ type: 'error', text: 'No whitelisted users available to export' });
      return;
    }
    setMessage({ type: 'success', text: `Exported ${whitelistedUsers.length} whitelisted users` });
    setTimeout(() => setMessage(null), 3500);
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) {
      return;
    }

    importWhitelist(
      file,
      importedUsers => {
        let finalUsers: readonly UserNode[];

        if (importMode === 'merge') {
          finalUsers = mergeWhitelists(whitelistedUsers, importedUsers);
          const newUsersCount = finalUsers.length - whitelistedUsers.length;
          setMessage({
            type: 'success',
            text: `Merged ${newUsersCount} new accounts (${importedUsers.length - newUsersCount} duplicates skipped)`,
          });
        } else {
          finalUsers = importedUsers;
          setMessage({
            type: 'success',
            text: `Replaced whitelist with ${importedUsers.length} accounts`,
          });
        }

        setConfirmClear(false);
        onWhitelistUpdate(finalUsers);
        setTimeout(() => setMessage(null), 5000);
      },
      errorMessage => {
        setMessage({ type: 'error', text: errorMessage });
        setTimeout(() => setMessage(null), 5000);
      },
    );

    event.currentTarget.value = '';
  };

  const handleConfirmClear = () => {
    clearWhitelist();
    onWhitelistUpdate([]);
    setConfirmClear(false);
    setMessage({ type: 'success', text: 'Whitelist cleared from local storage' });
    setTimeout(() => setMessage(null), 3500);
  };

  return (
    <div className='whitelist-manager'>
      <div className='whitelist-header'>
        <div>
          <h4>Whitelist management</h4>
          <p className='whitelist-subtitle'>Stored locally under <span className='iu-inline-code'>xuf_whitelisted-results</span></p>
        </div>
        <span className='whitelist-count iu-tabular'>
          {whitelistedUsers.length} {whitelistedUsers.length === 1 ? 'account' : 'accounts'}
        </span>
      </div>

      {message && (
        <div className={`whitelist-message ${message.type === 'error' ? 'error' : 'success'}`} role='status'>
          <span aria-hidden='true'>{message.type === 'error' ? <AlertIcon /> : <CheckIcon />}</span>
          <span>{message.text}</span>
        </div>
      )}

      <div className='whitelist-actions'>
        <div className='whitelist-action-row'>
          <button
            type='button'
            className='iu-btn iu-btn--secondary'
            onClick={handleExport}
            disabled={whitelistedUsers.length === 0}
            title={whitelistedUsers.length === 0 ? 'No accounts to export' : 'Export whitelist to JSON file'}
          >
            <DownloadIcon />
            <span>Export JSON</span>
          </button>

          <button
            type='button'
            className='iu-btn iu-btn--secondary'
            onClick={handleImportClick}
            title='Import whitelist from JSON file'
          >
            <UploadIcon />
            <span>Import JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type='file'
            accept='.json'
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
        </div>

        <fieldset className='import-mode'>
          <legend>Import behavior</legend>
          <label className='radio-option'>
            <input
              type='radio'
              name='importMode'
              value='merge'
              checked={importMode === 'merge'}
              onChange={() => setImportMode('merge')}
            />
            <span>Merge with existing</span>
          </label>
          <label className='radio-option'>
            <input
              type='radio'
              name='importMode'
              value='replace'
              checked={importMode === 'replace'}
              onChange={() => setImportMode('replace')}
            />
            <span>Replace existing</span>
          </label>
        </fieldset>

        {!confirmClear ? (
          <button
            type='button'
            className='iu-btn iu-btn--danger-ghost'
            onClick={() => setConfirmClear(true)}
            disabled={whitelistedUsers.length === 0}
          >
            <TrashIcon />
            <span>Clear whitelist</span>
          </button>
        ) : (
          <div className='inline-confirm-box' role='alert'>
            <span>Remove all {whitelistedUsers.length} whitelisted accounts?</span>
            <div className='inline-confirm-actions'>
              <button type='button' className='iu-btn iu-btn--secondary iu-btn--sm' onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
              <button type='button' className='iu-btn iu-btn--danger iu-btn--sm' onClick={handleConfirmClear}>
                Confirm clear
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
