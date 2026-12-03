'use client';

import React from 'react';
import type { ToolState } from '../types';

interface SidebarProps {
  state: ToolState;
  onChange: (next: ToolState) => void;
}

/**
 * Sidebar with documentation and the working keyboard shortcuts.
 * Every shortcut listed here has a real keydown handler in tool-client.tsx.
 */
export const Sidebar: React.FC<SidebarProps> = ({ state, onChange }) => {
  return (
    <div
      className="flex h-full flex-col gap-6 overflow-y-auto p-4 text-sm"
      data-testid="jwt-sidebar"
    >
      <section>
        <h3 className="mb-2 font-medium text-gray-900 dark:text-gray-100">How it works</h3>
        <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-300">
          A JSON Web Token (JWT) has three base64url parts: header, payload and signature. This tool
          decodes all of them live as you type — everything happens in your browser, nothing is
          uploaded.
        </p>
      </section>

      <section>
        <h3 className="mb-2 font-medium text-gray-900 dark:text-gray-100">Security note</h3>
        <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-300">
          Decoding is not verification: the signature can only be validated by the party that issued
          the token with its key. Treat decoded contents as untrusted data.
        </p>
      </section>

      <section>
        <h3 className="mb-2 font-medium text-gray-900 dark:text-gray-100">Pretty print</h3>
        <div className="flex items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={state.pretty}
            onClick={() => onChange({ ...state, pretty: !state.pretty })}
            data-testid="pretty-toggle"
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
              state.pretty ? 'bg-cyan-600' : 'bg-gray-300 dark:bg-gray-600'
            }`}
            style={{ minHeight: 44, padding: '0 10px' }}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                state.pretty ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
          <span className="text-xs text-gray-600 dark:text-gray-300">
            Format JSON parts with 2-space indent (P)
          </span>
        </div>
      </section>

      <section>
        <h3 className="mb-2 font-medium text-gray-900 dark:text-gray-100">Keyboard shortcuts</h3>
        <ul className="space-y-2 text-xs text-gray-600 dark:text-gray-300">
          <li className="flex items-center justify-between gap-2">
            <span>Copy decoded result</span>
            <kbd className="rounded border border-gray-300 px-1.5 font-mono dark:border-gray-600">
              C
            </kbd>
          </li>
          <li className="flex items-center justify-between gap-2">
            <span>Toggle pretty print</span>
            <kbd className="rounded border border-gray-300 px-1.5 font-mono dark:border-gray-600">
              P
            </kbd>
          </li>
          <li className="flex items-center justify-between gap-2">
            <span>Reset to sample token</span>
            <kbd className="rounded border border-gray-300 px-1.5 font-mono dark:border-gray-600">
              R
            </kbd>
          </li>
          <li className="flex items-center justify-between gap-2">
            <span>Shortcuts help</span>
            <kbd className="rounded border border-gray-300 px-1.5 font-mono dark:border-gray-600">
              ?
            </kbd>
          </li>
        </ul>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
          Shortcuts are inactive while you are typing in the token field.
        </p>
      </section>

      <section>
        <h3 className="mb-2 font-medium text-gray-900 dark:text-gray-100">Share &amp; files</h3>
        <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-300">
          Use the share button in the toolbar for a URL that restores this exact token, or
          export/import the tool state as a <code>.itsjust.json</code> file.
        </p>
      </section>
    </div>
  );
};
