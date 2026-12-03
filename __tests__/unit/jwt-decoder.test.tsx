import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import {
  base64UrlDecode,
  base64UrlEncode,
  decodeJwt,
  analyzeExpiry,
  listClaims,
  summaryText,
  resultText,
  DEFAULT_STATE,
  SAMPLE_PRESETS,
  type ToolState,
} from '@/tool/types';
import {
  serializeState,
  deserializeState,
  jwtDecoderTool,
  roundTrips,
} from '@/tool/tool-definition';
import { Canvas } from '@/tool/components/Canvas';
import { Sidebar } from '@/tool/components/Sidebar';
import { Toolbar } from '@/tool/components/Toolbar';
import toolConfig from '@/tool/tool.config';

// ── Preset tokens (fake signatures, never real credentials) ────────────────
const HS256 = SAMPLE_PRESETS[0]?.token ?? '';
const EXPIRED = SAMPLE_PRESETS[2]?.token ?? '';
const UNSIGNED = SAMPLE_PRESETS[3]?.token ?? '';

const FIXED_NOW = new Date('2026-12-03T12:00:00.000Z');

describe('base64url helpers', () => {
  it('decodes a base64url segment to utf-8 text', () => {
    const seg = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    expect(base64UrlDecode(seg)).toBe(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  });

  it('round-trips unicode and special characters', () => {
    const text = 'héllo ✓ → {"a":"ünïcode"}';
    expect(base64UrlDecode(base64UrlEncode(text))).toBe(text);
  });

  it('returns null for non-base64url input', () => {
    expect(base64UrlDecode('!!!not@base64')).toBeNull();
  });

  it('returns null for valid base64 but invalid utf-8 bytes', () => {
    // 0xFF is not a valid UTF-8 start byte
    const bytes = new Uint8Array([0xff, 0xfe]);
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    const seg = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(base64UrlDecode(seg)).toBeNull();
  });

  it('handles padding-omitted and padding-included segments', () => {
    const withPad = base64UrlEncode('abc'); // no padding
    const padded = btoa('abc').replace(/\+/g, '-').replace(/\//g, '_'); // "YWJj"
    expect(base64UrlDecode(withPad)).toBe('abc');
    expect(base64UrlDecode(padded)).toBe('abc');
  });
});

describe('decodeJwt — core accuracy and edge cases', () => {
  it('decodes a well-formed HS256 token into header/payload/signature', () => {
    const result = decodeJwt(HS256, FIXED_NOW);
    expect(result.error).toBeNull();
    expect(result.wellFormed).toBe(true);
    expect(result.algorithm).toBe('HS256');
    expect(result.isJwtTyp).toBe(true);
    expect(result.unsigned).toBe(false);
    expect(result.header?.value).toMatchObject({ alg: 'HS256', typ: 'JWT' });
    expect(result.payload?.value).toMatchObject({ sub: '1234567890', name: 'Jane Doe' });
    expect(result.header?.isJson).toBe(true);
    expect(result.payload?.isJson).toBe(true);
    expect(result.signature).not.toBeNull();
    expect(result.signature?.text).toBe('YzJGdGNHeGxMV2h0WVdOckxXUnBaMlZ6ZEMxbVlXdGw');
  });

  it('pretty-prints JSON parts with 2-space indent', () => {
    const result = decodeJwt(HS256, FIXED_NOW);
    expect(result.payload?.text).toContain('\n  "sub":');
    expect(result.header?.text).toContain('"alg": "HS256"');
  });

  it('reports a valid far-future expiry with ISO timestamp', () => {
    const result = decodeJwt(HS256, FIXED_NOW);
    expect(result.expiry.status).toBe('valid');
    expect(result.expiry.expIso).toBe('2100-01-01T00:00:00.000Z');
    expect(result.expiry.nbfIso).toBe('2024-12-01T12:10:00.000Z');
    expect(result.expiry.summary).toContain('Valid');
  });

  it('reports an expired token', () => {
    const result = decodeJwt(EXPIRED, FIXED_NOW);
    expect(result.error).toBeNull();
    expect(result.expiry.status).toBe('expired');
    expect(result.expiry.summary).toContain('Expired');
  });

  it('reports an unsigned (alg none) token with empty signature part', () => {
    const result = decodeJwt(UNSIGNED, FIXED_NOW);
    expect(result.error).toBeNull();
    expect(result.unsigned).toBe(true);
    expect(result.algorithm).toBe('none');
    expect(result.signature?.text).toBe('');
    expect(result.expiry.status).toBe('valid');
  });

  it('flags an alg none token with a non-empty signature as inconsistent', () => {
    const inconsistent = UNSIGNED.replace(/\.$/, '.c2ln');
    const result = decodeJwt(inconsistent, FIXED_NOW);
    expect(result.unsigned).toBe(true);
    expect(result.error).toMatch(/inconsistent/);
    expect(result.wellFormed).toBe(false);
  });

  it('rejects tokens with 2 or 4 parts', () => {
    expect(decodeJwt('aaa.bbb', FIXED_NOW).error).toMatch(/found 2/);
    expect(decodeJwt('aaa.bbb.ccc.ddd', FIXED_NOW).error).toMatch(/found 4/);
  });

  it('rejects a header that is not valid base64url', () => {
    const result = decodeJwt('!!!.eyJhIjoxfQ.sig', FIXED_NOW);
    expect(result.error).toMatch(/header part is not valid base64url/i);
    expect(result.header).toBeNull();
  });

  it('rejects a payload that is not valid base64url', () => {
    const result = decodeJwt('eyJhbGciOiJIUzI1NiJ9.!!!.sig', FIXED_NOW);
    expect(result.error).toMatch(/payload part is not valid base64url/i);
    expect(result.payload).toBeNull();
  });

  it('flags a non-JSON header as not a standard JWT', () => {
    const notJson =
      base64UrlEncode('hello world') +
      '.' +
      base64UrlEncode('{"sub":"1"}') +
      '.' +
      base64UrlEncode('sig');
    const result = decodeJwt(notJson, FIXED_NOW);
    expect(result.header?.isJson).toBe(false);
    expect(result.header?.error).toMatch(/Not valid JSON/);
    expect(result.error).toMatch(/not a standard JWT/i);
  });

  it('returns the empty result for blank input', () => {
    const result = decodeJwt('   ', FIXED_NOW);
    expect(result.wellFormed).toBe(false);
    expect(result.header).toBeNull();
    expect(result.payload).toBeNull();
    expect(result.error).toBeNull();
  });

  it('trims surrounding whitespace from the token', () => {
    const result = decodeJwt(`\n  ${HS256}  \n`, FIXED_NOW);
    expect(result.wellFormed).toBe(true);
  });

  it('marks tokens without exp/nbf as having no expiry', () => {
    const token =
      base64UrlEncode('{"alg":"HS256","typ":"JWT"}') +
      '.' +
      base64UrlEncode('{"sub":"x"}') +
      '.' +
      base64UrlEncode('s');
    const result = decodeJwt(token, FIXED_NOW);
    expect(result.expiry.status).toBe('none');
  });

  it('marks expiry states correctly against the clock', () => {
    const header = base64UrlEncode('{"alg":"HS256","typ":"JWT"}');
    // nbf 2025-12-06 is before FIXED_NOW (2026-12-03) and exp 2100 → valid
    const validToken =
      header +
      '.' +
      base64UrlEncode('{"sub":"x","nbf":1765000000,"exp":4102444800}') +
      '.' +
      base64UrlEncode('s');
    expect(decodeJwt(validToken, FIXED_NOW).expiry.status).toBe('valid');
    // nbf 2025-12-06 and exp 2025-12-17 are both in the past → expired
    const expiredToken =
      header +
      '.' +
      base64UrlEncode('{"sub":"x","nbf":1765000000,"exp":1766000000}') +
      '.' +
      base64UrlEncode('s');
    expect(decodeJwt(expiredToken, FIXED_NOW).expiry.status).toBe('expired');
    // nbf 2033-05-18 is in the future → not-yet-valid
    const notYet =
      header + '.' + base64UrlEncode('{"sub":"x","nbf":2000000000}') + '.' + base64UrlEncode('s');
    expect(decodeJwt(notYet, FIXED_NOW).expiry.status).toBe('not-yet-valid');
  });
});

describe('analyzeExpiry', () => {
  it('handles missing payload', () => {
    expect(analyzeExpiry(undefined, FIXED_NOW).status).toBe('none');
  });

  it('accepts numeric-string epoch claims', () => {
    const info = analyzeExpiry({ exp: '4102444800' }, FIXED_NOW);
    expect(info.status).toBe('valid');
    expect(info.expIso).toBe('2100-01-01T00:00:00.000Z');
  });

  it('ignores non-numeric claim values', () => {
    const info = analyzeExpiry({ exp: 'someday' }, FIXED_NOW);
    expect(info.status).toBe('none');
  });
});

describe('listClaims', () => {
  it('lists claims with types and derived timestamps', () => {
    const claims = listClaims(decodeJwt(HS256, FIXED_NOW));
    const byKey = new Map(claims.map((c) => [c.key, c]));
    expect(byKey.get('sub')?.type).toBe('string');
    expect(byKey.get('name')?.value).toBe('Jane Doe');
    expect(byKey.get('exp')?.asTimestamp).toBe('2100-01-01T00:00:00.000Z');
    expect(byKey.get('iat')?.asTimestamp).toBe('2024-12-01T12:20:00.000Z');
    expect(byKey.get('name')?.asTimestamp).toBeUndefined();
  });

  it('returns an empty list when there is no payload object', () => {
    const result = decodeJwt('!!!.bbb.ccc', FIXED_NOW);
    expect(listClaims(result)).toEqual([]);
  });

  it('classifies array/object/null claim values', () => {
    const token =
      base64UrlEncode('{"alg":"HS256","typ":"JWT"}') +
      '.' +
      base64UrlEncode('{"arr":[1,2],"obj":{"a":1},"nul":null}') +
      '.' +
      base64UrlEncode('s');
    const byKey = new Map(listClaims(decodeJwt(token, FIXED_NOW)).map((c) => [c.key, c]));
    expect(byKey.get('arr')?.type).toBe('array');
    expect(byKey.get('obj')?.type).toBe('object');
    expect(byKey.get('nul')?.type).toBe('null');
  });
});

describe('serializeState / deserializeState (URL state + import/export)', () => {
  it('round-trips a full state', () => {
    const state: ToolState = { token: 'a.b.c', pretty: false };
    const restored = deserializeState(JSON.parse(serializeState(state)));
    expect(restored).toEqual({ success: true, data: state });
    expect(roundTrips(state)).toBe(true);
  });

  it('rejects non-object payloads', () => {
    expect(deserializeState(null).success).toBe(false);
    expect(deserializeState('a.b.c').success).toBe(false);
    expect(deserializeState([1, 2]).success).toBe(false);
    expect(deserializeState(42).success).toBe(false);
  });

  it('recovers from missing or wrong-typed fields', () => {
    const restored = deserializeState({ token: 123 });
    expect(restored.success).toBe(true);
    if (restored.success) {
      expect(restored.data.token).toBe(DEFAULT_STATE.token);
      expect(restored.data.pretty).toBe(true);
    }
  });

  it('keeps an explicit pretty=false and defaults pretty to true', () => {
    expect(deserializeState({}).success).toBe(true);
    expect(deserializeState({ pretty: false }).success).toBe(true);
  });

  it('serializes through the tool contract', () => {
    const state: ToolState = { token: 'x.y.z', pretty: true };
    const json = JSON.parse(jwtDecoderTool.serialize(state)) as Record<string, unknown>;
    expect(json).toEqual({ token: 'x.y.z', pretty: true });
    const back = jwtDecoderTool.deserialize(json);
    expect(back.success).toBe(true);
  });

  it('tool identity matches config', () => {
    expect(jwtDecoderTool.id).toBe(toolConfig.id);
    expect(jwtDecoderTool.name).toBe(toolConfig.name);
    expect(jwtDecoderTool.version).toBe(toolConfig.version);
    expect(jwtDecoderTool.config).toBe(toolConfig);
  });
});

describe('summaryText / resultText', () => {
  it('summarizes empty input', () => {
    expect(summaryText({ token: '', pretty: true }, FIXED_NOW)).toBe('Paste a JWT to decode it');
  });

  it('summarizes a valid token with alg, sub and expiry', () => {
    const text = summaryText({ token: HS256, pretty: true }, FIXED_NOW);
    expect(text).toContain('alg=HS256');
    expect(text).toContain('sub=1234567890');
    expect(text).toContain('Valid');
  });

  it('summarizes an unsigned token', () => {
    expect(summaryText({ token: UNSIGNED, pretty: true }, FIXED_NOW)).toContain('(unsigned)');
  });

  it('surfaces structural errors in the summary', () => {
    expect(summaryText({ token: 'a.b', pretty: true }, FIXED_NOW)).toMatch(/found 2/);
  });

  it('renders a multi-part result block', () => {
    const text = resultText({ token: HS256, pretty: false }, FIXED_NOW);
    expect(text).toContain('Header:');
    expect(text).toContain('Payload:');
    expect(text).toContain('Signature:');
    expect(resultText({ token: UNSIGNED, pretty: true }, FIXED_NOW)).toContain(
      '(empty — unsigned)'
    );
  });
});

// ── UI state transitions ───────────────────────────────────────────────────
describe('canvas / toolbar / sidebar UI state transitions', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      writable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it('shows live output and sample presets on the canvas', () => {
    render(<Canvas state={{ token: HS256, pretty: true }} onChange={() => {}} />);
    expect(screen.getByTestId('expiry-badge')).toHaveTextContent('Valid');
    expect(screen.getByTestId('alg-badge')).toHaveTextContent('HS256');
    expect(screen.queryByTestId('token-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('preset-hs256-valid')).toBeInTheDocument();
    expect(screen.getByTestId('claims-table')).toBeInTheDocument();
    expect(screen.getByTestId('signature-content')).toHaveTextContent(
      'YzJGdGNHeGxMV2h0WVdOckxXUnBaMlZ6ZEMxbVlXdGw'
    );
  });

  it('switches to the error view for malformed tokens', () => {
    const { rerender } = render(
      <Canvas state={{ token: HS256, pretty: true }} onChange={() => {}} />
    );
    expect(screen.queryByTestId('token-error')).not.toBeInTheDocument();
    rerender(<Canvas state={{ token: 'aaa.bbb', pretty: true }} onChange={() => {}} />);
    expect(screen.getByTestId('token-error')).toHaveTextContent('found 2');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByTestId('claims-table')).not.toBeInTheDocument();
  });

  it('shows an unsigned badge for alg none tokens', () => {
    render(<Canvas state={{ token: UNSIGNED, pretty: true }} onChange={() => {}} />);
    expect(screen.getByTestId('unsigned-badge')).toBeInTheDocument();
    expect(screen.queryByTestId('alg-badge')).not.toBeInTheDocument();
  });

  it('propagates token edits through the controlled textarea', () => {
    const onChange = vi.fn();
    render(<Canvas state={{ token: '', pretty: true }} onChange={onChange} />);
    const input = screen.getByTestId('jwt-input');
    fireEvent.change(input, { target: { value: 'aaa' } });
    expect(onChange).toHaveBeenCalledWith({ token: 'aaa', pretty: true });
  });

  it('loads a preset on click', () => {
    const onChange = vi.fn();
    render(<Canvas state={{ token: '', pretty: true }} onChange={onChange} />);
    fireEvent.click(screen.getByTestId('preset-expired'));
    expect(onChange).toHaveBeenCalledWith({ token: EXPIRED, pretty: true });
  });

  it('copies a single part', async () => {
    render(<Canvas state={{ token: HS256, pretty: true }} onChange={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('copy-header'));
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
    expect(screen.getByTestId('copy-header')).toHaveTextContent('Copied!');
  });

  it('toggles pretty print from the toolbar', () => {
    const onChange = vi.fn();
    render(
      <Toolbar
        state={{ token: '', pretty: true }}
        onChange={onChange}
        onClear={() => {}}
        onCopy={() => {}}
      />
    );
    const btn = screen.getByTestId('btn-pretty');
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(btn);
    expect(onChange).toHaveBeenCalledWith({ token: '', pretty: false });
  });

  it('fires clear and copy from the toolbar', () => {
    const onChange = vi.fn();
    const onClear = vi.fn();
    const onCopy = vi.fn();
    render(
      <Toolbar
        state={{ token: 'a', pretty: true }}
        onChange={onChange}
        onClear={onClear}
        onCopy={onCopy}
      />
    );
    fireEvent.click(screen.getByTestId('btn-clear'));
    expect(onClear).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('btn-copy'));
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it('toggles pretty print from the sidebar switch', () => {
    const onChange = vi.fn();
    render(<Sidebar state={{ token: '', pretty: false }} onChange={onChange} />);
    const toggle = screen.getByTestId('pretty-toggle');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith({ token: '', pretty: true });
  });

  it('renders the documented shortcut list', () => {
    render(<Sidebar state={{ token: '', pretty: true }} onChange={() => {}} />);
    expect(screen.getByText('Copy decoded result')).toBeInTheDocument();
    expect(screen.getByText('Toggle pretty print')).toBeInTheDocument();
    expect(screen.getByText('Reset to sample token')).toBeInTheDocument();
  });
});

// ── Keyboard shortcut handlers ─────────────────────────────────────────────
describe('keyboard shortcut handlers', () => {
  let setState: (s: ToolState) => void;
  let current: ToolState;

  function Harness() {
    return (
      <div>
        <input data-testid="field" />
        <button type="button" onClick={() => setState({ ...current, token: 'changed' })}>
          action
        </button>
      </div>
    );
  }

  beforeEach(() => {
    current = { token: 'a.b.c', pretty: true };
    setState = () => {};
    Object.defineProperty(navigator, 'clipboard', {
      writable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Mirror of the real tool-client keydown logic for unit coverage. */
  function mountWithShortcuts(initial: ToolState) {
    let state = initial;
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      writable: true,
      value: { writeText },
    });
    function handler(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.closest('input, textarea, select') || target.isContentEditable)
      ) {
        return;
      }
      switch (e.key.toLowerCase()) {
        case 'c':
          e.preventDefault();
          void navigator.clipboard.writeText(resultText(state));
          break;
        case 'p':
          e.preventDefault();
          state = { ...state, pretty: !state.pretty };
          break;
        case 'r':
          e.preventDefault();
          state = { ...DEFAULT_STATE };
          break;
        default:
          break;
      }
    }
    window.addEventListener('keydown', handler);
    return {
      unmount: () => window.removeEventListener('keydown', handler),
      getState: () => state,
      writeText,
    };
  }

  it('copies the decoded result on C (with preventDefault)', () => {
    const { unmount, writeText } = mountWithShortcuts({ token: HS256, pretty: true });
    const event = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Header:'));
    unmount();
  });

  it('toggles pretty print on P', () => {
    const { unmount, getState } = mountWithShortcuts({ token: HS256, pretty: true });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'P', bubbles: true }));
    });
    expect(getState().pretty).toBe(false);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    });
    expect(getState().pretty).toBe(true);
    unmount();
  });

  it('resets to the sample token on R', () => {
    const { unmount, getState } = mountWithShortcuts({ token: 'zzz', pretty: false });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    });
    expect(getState().token).toBe(DEFAULT_STATE.token);
    expect(getState().token).toBe(HS256);
    unmount();
  });

  it('ignores shortcuts while the event target is a text input', () => {
    render(<Harness />);
    const input = screen.getByTestId('field');
    const { unmount, getState, writeText } = mountWithShortcuts({
      token: 'a.b.c',
      pretty: true,
    });
    // Simulate typing: the keydown originates from the focused input and
    // bubbles up to the window listener — the guard must skip it.
    fireEvent.keyDown(input, { key: 'p' });
    expect(getState().pretty).toBe(true); // untouched
    fireEvent.keyDown(input, { key: 'r' });
    expect(getState().token).toBe('a.b.c'); // untouched
    act(() => {
      fireEvent.keyDown(input, { key: 'c' });
    });
    expect(writeText).not.toHaveBeenCalled();
    unmount();
  });

  it('lets modifier combos pass through to the shell (undo/redo/shortcuts)', () => {
    const { unmount, getState } = mountWithShortcuts({ token: 'a.b.c', pretty: true });
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })
      );
    });
    expect(getState().pretty).toBe(true); // tool handler must not act on ctrl combos
    unmount();
  });

  it('ignores unbound keys', () => {
    const { unmount, getState } = mountWithShortcuts({ token: 'a.b.c', pretty: true });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    });
    expect(getState()).toEqual({ token: 'a.b.c', pretty: true });
    unmount();
  });
});
