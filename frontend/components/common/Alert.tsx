import React from 'react';

interface AlertProps {
  type?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  message: string;
  onClose?: () => void;
}

export function Alert({ type = 'info', title, message, onClose }: AlertProps) {
  let bg = 'bg-blue-50 border-blue-200 text-blue-900';
  if (type === 'success') bg = 'bg-emerald-50 border-emerald-200 text-emerald-900';
  if (type === 'warning') bg = 'bg-amber-50 border-amber-200 text-amber-900';
  if (type === 'error') bg = 'bg-rose-50 border-rose-200 text-rose-900';

  return (
    <div className={`p-4 rounded-lg border flex items-start justify-between shadow-xs mb-4 ${bg}`} role="alert">
      <div>
        {title && <h4 className="font-semibold text-sm">{title}</h4>}
        <p className="text-sm">{message}</p>
      </div>
      {onClose && (
        <button
          onClick={onClose}
          className="ml-4 text-gray-500 hover:text-gray-700 font-bold text-lg leading-none cursor-pointer"
          aria-label="Close alert"
        >
          &times;
        </button>
      )}
    </div>
  );
}
