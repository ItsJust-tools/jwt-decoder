import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import ToolClient from '@/app/tool-client';
import ToolClientWrapper from '@/app/tool-client-wrapper';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('next/dynamic', () => ({
  default: () => () => <div data-testid="dynamic-tool-client">dynamic-tool-client</div>,
}));

const mockSetData = vi.fn();
const mockToast = vi.fn();
const mockHandleExport = vi.fn();
const mockImport = vi.fn();
const mockToolbarActions = { canUndo: false, canRedo: false, onUndo: vi.fn(), onRedo: vi.fn() };

const mockState = { token: 'a.b.c', pretty: true };

vi.mock('@itsjust/core', () => ({
  ToolShell: ({ toolbar, sidebar, canvas, statusBar }: Record<string, unknown>) => (
    <div data-testid="shell">
      <div data-testid="shell-toolbar">{toolbar as ReactNode}</div>
      <div data-testid="shell-sidebar">{sidebar as ReactNode}</div>
      <div data-testid="shell-canvas">{canvas as ReactNode}</div>
      <div data-testid="shell-statusbar">{statusBar as ReactNode}</div>
    </div>
  ),
  ImportExport: ({ onShare }: { onShare?: () => void }) => (
    <button type="button" onClick={onShare}>
      trigger-share
    </button>
  ),
  useTool: () => ({
    state: {
      data: { ...mockState },
      setData: mockSetData,
      isDirty: false,
      lastSaved: 'just now',
    },
    toast: mockToast,
    supportedFormats: ['json', 'png'],
    handleExport: mockHandleExport,
    importFromFile: mockImport,
    isImporting: false,
    isExporting: false,
    toolbarActions: mockToolbarActions,
  }),
}));

vi.mock('@/tool', () => ({
  toolConfig: {
    id: 'jwt-decoder',
    name: 'Jwt Decoder',
    version: '1.0.0',
    features: { sidebar: true },
    theme: { brand: 'Jwt Decoder' },
  },
  templateBaseVersion: '1.4.0',
  Canvas: ({ state }: { state: { token: string } }) => <div>canvas:{state.token}</div>,
  Toolbar: () => <div>toolbar</div>,
  Sidebar: () => <div>sidebar</div>,
  summaryText: () => 'summary',
  resultText: () => 'Header:\nfake',
  DEFAULT_STATE: { token: 'sample.token.here', pretty: true },
}));

vi.mock('@/tool/tool-definition', () => ({
  jwtDecoderTool: {
    serialize: (state: unknown) => JSON.stringify(state),
    deserialize: () => ({ success: true, data: { ...mockState } }),
  },
}));

describe('app client', () => {
  beforeEach(() => {
    mockSetData.mockReset();
    mockToast.mockReset();
    Object.defineProperty(navigator, 'clipboard', {
      writable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    Object.defineProperty(navigator, 'share', {
      writable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });
    window.history.replaceState(null, '', 'http://localhost:3000/');
  });

  it('renders dynamic tool client wrapper', () => {
    render(<ToolClientWrapper />);
    expect(screen.getByTestId('dynamic-tool-client')).toBeInTheDocument();
  });

  it('renders the shell with toolbar, sidebar, canvas and status bar', () => {
    render(<ToolClient />);
    expect(screen.getByTestId('shell-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('shell-sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('shell-canvas')).toBeInTheDocument();
    expect(screen.getByTestId('shell-statusbar')).toBeInTheDocument();
    expect(screen.getByText('canvas:a.b.c')).toBeInTheDocument();
  });

  it('handles share flow in tool client', async () => {
    render(<ToolClient />);
    mockToast.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByText('trigger-share'));
    });
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Share'), 'success');
    const url = window.location.href;
    expect(url).toContain('state=');
    expect(url).toContain('tool=jwt-decoder');
  });

  it('wires the real P shortcut to the pretty-print state update', async () => {
    render(<ToolClient />);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true })
      );
    });
    expect(mockSetData).toHaveBeenCalled();
    const updater = mockSetData.mock.calls[0]?.[0];
    expect(typeof updater).toBe('function');
    expect(updater(mockState)).toEqual({ token: 'a.b.c', pretty: false });
  });

  it('wires the real R shortcut to a reset state', async () => {
    render(<ToolClient />);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true })
      );
    });
    expect(mockSetData).toHaveBeenCalledWith(
      expect.objectContaining({ token: 'sample.token.here' })
    );
  });

  it('wires the real C shortcut to clipboard + toast', async () => {
    render(<ToolClient />);
    mockToast.mockClear();
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true })
      );
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Header:\nfake');
    expect(mockToast).toHaveBeenCalledWith('Decoded result copied to clipboard', 'success');
  });

  it('does not trigger shortcuts for modifier combos (owned by the shell)', async () => {
    render(<ToolClient />);
    mockSetData.mockClear();
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true })
      );
    });
    expect(mockSetData).not.toHaveBeenCalled();
  });

  it('shows an error toast for an invalid shared URL', async () => {
    window.history.replaceState(null, '', 'http://localhost:3000/?state=%21%21not-valid');
    mockToast.mockClear();
    render(<ToolClient />);
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Invalid shared URL'), 'error');
  });
});
