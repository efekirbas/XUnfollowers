import React from 'react';
import { AlertIcon, CheckIcon, CloseIcon } from './icons/ActionIcons';

interface ToastProps {
  show?: boolean;
  style?: 'success' | 'error' | 'warning' | 'info';
  message: string;
  onClose?: () => void;
}

export const Toast = ({ show = false, style = 'info', message, onClose }: ToastProps) => (
  <div className={`toast ${show ? 'show' : ''} ${style}`} role={style === 'error' ? 'alert' : 'status'} aria-live='polite'>
    <span className='toast__icon' aria-hidden='true'>
      {style === 'success' ? <CheckIcon /> : <AlertIcon />}
    </span>
    <p className='toast__message'>{message}</p>
    {onClose && (
      <button
        type='button'
        className='toast__close-button'
        onClick={onClose}
        aria-label='Dismiss notification'
        title='Dismiss'
      >
        <CloseIcon />
      </button>
    )}
  </div>
);
