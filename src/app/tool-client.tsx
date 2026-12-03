'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ToolShell, useTool, ImportExport } from '@itsjust/core';
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import {
  toolConfig,
  templateBaseVersion,
  Canvas,
  Toolbar,
  Sidebar,
  summaryText,
  resultText,
  DEFAULT_STATE,
} from '@/tool';
import { jwtDecoderTool } from '@/tool/tool-definition';
import type { ToolState } from '@/tool/types';

/** True when the event target is a text input/textarea/select or contenteditable. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('input, textarea, select')) || target.isContentEditable;
}

export default function ToolClient() {
  const canvasRef = useRef<HTMLDivElement>(null);
  const tool = useTool<ToolState>(jwtDecoderTool, canvasRef);
  const setToolData = tool.state.setData;
  const showToast = tool.toast;
  const [isSharing, setIsSharing] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth > 768 && toolConfig.features.sidebar
  );

  const title = toolConfig.name;
  const state = tool.state.data;

  // ── Shared-URL state: restore once on mount ───────────────────────────────
  const hasLoadedSharedState = useRef(false);
  useEffect(() => {
    if (hasLoadedSharedState.current) return;
    hasLoadedSharedState.current = true;
    const params = new URLSearchParams(window.location.search);
    const encodedState = params.get('state');
    if (!encodedState) return;
    try {
      const serialized = decompressFromEncodedURIComponent(encodedState);
      if (!serialized) throw new Error('Invalid shared URL');
      const parsed: unknown = JSON.parse(serialized);
      const deserialized = jwtDecoderTool.deserialize(parsed);
      if (!deserialized.success) throw new Error(deserialized.error);
      setToolData(deserialized.data);
      showToast('Loaded state from shared URL', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load shared URL';
      showToast(message, 'error');
    }
  }, [setToolData, showToast]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const handleCopyResult = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(resultText(state));
      showToast('Decoded result copied to clipboard', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to copy result';
      showToast(message, 'error');
    }
  }, [showToast, state]);

  const handleTogglePretty = useCallback(() => {
    setToolData((prev) => ({ ...prev, pretty: !prev.pretty }));
  }, [setToolData]);

  const handleReset = useCallback(() => {
    setToolData({ ...DEFAULT_STATE });
  }, [setToolData]);

  const handleShare = useCallback(async () => {
    setIsSharing(true);
    try {
      const serialized = jwtDecoderTool.serialize(state);
      const encodedState = compressToEncodedURIComponent(serialized);
      if (!encodedState) throw new Error('Failed to encode state for URL');
      const url = new URL(window.location.href);
      url.searchParams.set('state', encodedState);
      url.searchParams.set('tool', toolConfig.id);
      window.history.replaceState(null, '', url.toString());

      const shareUrl = url.toString();
      if (navigator.share) {
        try {
          await navigator.share({ title, url: shareUrl });
          showToast('Shared URL ready', 'success');
          return;
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') return;
        }
      }
      await navigator.clipboard.writeText(shareUrl);
      showToast('Share URL copied to clipboard', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to create share URL';
      showToast(message, 'error');
    } finally {
      setIsSharing(false);
    }
  }, [showToast, state, title]);

  // ── Keyboard shortcuts (real handlers; documented in the sidebar) ──────────
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      // Let the shell own modifier combos (Ctrl/Cmd+Z, Ctrl+B, Ctrl+?, …)
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Never steal keys while the user is typing
      if (isTypingTarget(e.target)) return;
      switch (e.key.toLowerCase()) {
        case 'c':
          e.preventDefault();
          void handleCopyResult();
          break;
        case 'p':
          e.preventDefault();
          handleTogglePretty();
          break;
        case 'r':
          e.preventDefault();
          handleReset();
          break;
        case '?':
          // Ask the shell to open the shortcuts overlay (it listens on window)
          e.preventDefault();
          window.dispatchEvent(
            new KeyboardEvent('keydown', { key: '?', metaKey: true, bubbles: true })
          );
          break;
        default:
          break;
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleCopyResult, handleTogglePretty, handleReset]);

  // ── Layout ─────────────────────────────────────────────────────────────────
  const toolbarContent = (
    <>
      <Toolbar
        state={state}
        onChange={(next) => setToolData(() => next)}
        onClear={handleReset}
        onCopy={() => void handleCopyResult()}
      />
      <ImportExport
        formats={tool.supportedFormats}
        onExport={tool.handleExport}
        onImport={tool.importFromFile}
        isImporting={tool.isImporting}
        isExporting={tool.isExporting}
        onShare={handleShare}
        isSharing={isSharing}
      />
    </>
  );

  const sidebarContent = <Sidebar state={state} onChange={(next) => setToolData(() => next)} />;

  const canvasContent = (
    <div ref={canvasRef}>
      <Canvas state={state} onChange={(next) => setToolData(() => next)} />
    </div>
  );

  const statusBarContent = (
    <>
      <span
        className={`status-slot status-slot-state ${tool.state.isDirty ? 'status-unsaved' : 'status-saved'}`}
      >
        {tool.state.isDirty ? (
          <>
            <span className="status-saving-dot" />
            Unsaved
          </>
        ) : tool.state.lastSaved ? (
          <>Saved {tool.state.lastSaved}</>
        ) : (
          'Ready'
        )}
      </span>
      <span className="status-slot status-slot-summary">{summaryText(state)}</span>
      <span className="status-slot status-slot-pretty">pretty: {state.pretty ? 'on' : 'off'}</span>
      <span className="status-slot status-slot-length">{state.token.trim().length} chars</span>
      <span className="status-slot status-slot-tool-version">Tool v{toolConfig.version}</span>
      <span className="status-slot status-slot-template-version">
        Template v{templateBaseVersion}
      </span>
    </>
  );

  return (
    <ToolShell
      config={toolConfig}
      actions={tool.toolbarActions}
      sidebarOpen={sidebarOpen}
      onSidebarChange={setSidebarOpen}
      toolbar={toolbarContent}
      sidebar={sidebarContent}
      canvas={canvasContent}
      statusBar={statusBarContent}
    />
  );
}
