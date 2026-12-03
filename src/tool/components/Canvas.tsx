'use client';

import React from 'react';
import { SAMPLE_PRESETS, decodeJwt, listClaims, type JwtPart, type ToolState } from '../types';

interface CanvasProps {
  state: ToolState;
  onChange: (next: ToolState) => void;
}

const expiryStyles: Record<string, string> = {
  valid: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  expired: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  'not-yet-valid': 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  never: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  invalid: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  none: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

function CopyPartButton({ value, testid }: { value: string; testid: string }) {
  const [copied, setCopied] = React.useState(false);
  const handleCopy = React.useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable — ignore
    }
  }, [value]);
  return (
    <button
      type="button"
      onClick={handleCopy}
      data-testid={testid}
      aria-label="Copy this part"
      className="rounded-md border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
      style={{ minHeight: 32, minWidth: 32 }}
    >
      {copied ? 'Copied!' : 'Copy'}
    </button>
  );
}

function PartCard({
  title,
  part,
  testid,
  meta,
  note,
}: {
  title: string;
  part: JwtPart | null;
  testid: string;
  meta?: string | null;
  note?: string | null;
}) {
  return (
    <section
      className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
      aria-label={`${title} part`}
      data-testid={`part-${testid}`}
    >
      <header className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
          {title}
          {meta ? (
            <span className="ml-2 font-mono text-[10px] font-normal normal-case tracking-normal">
              {meta}
            </span>
          ) : null}
        </h3>
        {part ? <CopyPartButton value={part.text} testid={`copy-${testid}`} /> : null}
      </header>
      {part ? (
        <pre
          className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-gray-50 p-3 font-mono text-xs text-gray-800 dark:bg-gray-950 dark:text-gray-200"
          data-testid={`${testid}-content`}
        >
          {part.text || '(empty)'}
        </pre>
      ) : (
        <p className="text-xs text-gray-500 dark:text-gray-400">Not present in this token.</p>
      )}
      {note ? (
        <p
          className="text-xs font-medium text-amber-700 dark:text-amber-300"
          data-testid={`${testid}-note`}
        >
          {note}
        </p>
      ) : null}
    </section>
  );
}

function formatClaimValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export const Canvas: React.FC<CanvasProps> = ({ state, onChange }) => {
  const result = React.useMemo(() => decodeJwt(state.token), [state.token]);
  const claims = React.useMemo(() => listClaims(result), [result]);

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-4" data-testid="jwt-canvas">
      <section className="flex flex-col gap-2">
        <label htmlFor="jwt-input" className="text-xs font-medium text-gray-700 dark:text-gray-300">
          Token
        </label>
        <textarea
          id="jwt-input"
          value={state.token}
          onChange={(e) => onChange({ ...state, token: e.target.value })}
          spellCheck={false}
          rows={4}
          placeholder="Paste a JWT (header.payload.signature)…"
          data-testid="jwt-input"
          className="w-full resize-y rounded-md border border-gray-300 bg-white p-3 font-mono text-sm text-gray-900 focus:border-cyan-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
        />
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Sample tokens">
          <span className="text-xs text-gray-500 dark:text-gray-400">Samples:</span>
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange({ ...state, token: preset.token })}
              title={preset.description}
              data-testid={`preset-${preset.id}`}
              className="rounded-md border border-gray-300 px-3 text-xs font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
              style={{ minHeight: 36, minWidth: 36 }}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      {result.error ? (
        <div
          role="alert"
          data-testid="token-error"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div
            className="flex flex-wrap items-center gap-2"
            role="status"
            data-testid="token-status"
          >
            <span
              className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${expiryStyles[result.expiry.status]}`}
              data-testid="expiry-badge"
            >
              {result.expiry.summary}
            </span>
            {result.unsigned ? (
              <span
                className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                data-testid="unsigned-badge"
              >
                alg “none” — unsigned token
              </span>
            ) : (
              <span
                className="inline-block rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                data-testid="alg-badge"
              >
                {result.algorithm ?? 'unknown algorithm'}
              </span>
            )}
            {!result.isJwtTyp ? (
              <span
                className="inline-block rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                data-testid="typ-badge"
              >
                typ is not “JWT”
              </span>
            ) : null}
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <PartCard
              title="Header"
              part={result.header}
              testid="header"
              meta={result.header ? `${result.header.byteLength} B` : null}
              note={result.header?.error}
            />
            <PartCard
              title="Payload"
              part={result.payload}
              testid="payload"
              meta={result.payload ? `${result.payload.byteLength} B` : null}
              note={result.payload?.error}
            />
          </div>

          <PartCard
            title="Signature"
            part={result.signature}
            testid="signature"
            meta={
              result.signature
                ? result.signature.text
                  ? `${result.signature.byteLength} B`
                  : 'empty'
                : null
            }
            note="The signature cannot be verified client-side — only the issuer with its key can."
          />

          <section
            className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
            aria-label="Claims"
          >
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Payload claims ({claims.length})
            </h3>
            {claims.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400" data-testid="claims-empty">
                No claims to display.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs" data-testid="claims-table">
                  <thead>
                    <tr className="border-b border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400">
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Claim
                      </th>
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Type
                      </th>
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Value
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        As timestamp
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {claims.map((claim) => (
                      <tr
                        key={claim.key}
                        className="border-b border-gray-100 align-top dark:border-gray-800"
                      >
                        <td className="py-2 pr-3 font-mono font-medium text-gray-900 dark:text-gray-100">
                          {claim.key}
                        </td>
                        <td className="py-2 pr-3 text-gray-500 dark:text-gray-400">{claim.type}</td>
                        <td className="py-2 pr-3 font-mono break-all text-gray-800 dark:text-gray-200">
                          {formatClaimValue(claim.value)}
                        </td>
                        <td className="py-2 font-mono text-gray-500 dark:text-gray-400">
                          {claim.asTimestamp ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <p className="text-xs text-gray-500 dark:text-gray-400">
            Everything runs locally in your browser — your token is never sent to a server.
          </p>
        </>
      )}
    </div>
  );
};
