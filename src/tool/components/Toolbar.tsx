'use client';

import React from 'react';
import type { ToolState } from '../types';

interface ToolbarProps {
  state: ToolState;
  onChange: (next: ToolState) => void;
  onClear: () => void;
  onCopy: () => void;
}

const btnClass =
  'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md px-3 text-sm font-medium';

export const Toolbar: React.FC<ToolbarProps> = ({ state, onChange, onClear, onCopy }) => {
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Jwt Decoder controls"
    >
      <button
        type="button"
        onClick={onClear}
        data-testid="btn-clear"
        className={`${btnClass} border border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800`}
        title="Reset to the sample token (R)"
      >
        Reset
      </button>
      <button
        type="button"
        onClick={() => onChange({ ...state, pretty: !state.pretty })}
        aria-pressed={state.pretty}
        data-testid="btn-pretty"
        className={`${btnClass} border border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800`}
        title="Toggle pretty-printed JSON (P)"
      >
        {state.pretty ? 'Pretty: on' : 'Pretty: off'}
      </button>
      <button
        type="button"
        onClick={onCopy}
        data-testid="btn-copy"
        className={`${btnClass} bg-cyan-600 text-white hover:bg-cyan-700`}
        title="Copy decoded result (C)"
      >
        Copy result
      </button>
    </div>
  );
};
