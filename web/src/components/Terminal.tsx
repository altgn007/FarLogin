import { useEffect, useRef } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal as XTerm } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { openTerminal, type TerminalStatus } from '../lib/terminalSocket';

interface Props {
  deviceId: string;
  token: string;
  onStatus(status: TerminalStatus): void;
}

const THEME = {
  background: '#0c0c0f',
  foreground: '#e4e4e7',
  cursor: '#34d399',
  cursorAccent: '#0c0c0f',
  selectionBackground: '#34d39940',
};

/**
 * An xterm.js terminal wired to a device session. Mounting it opens a session;
 * unmounting closes it. Remount (change `key`) to reconnect.
 */
export function Terminal({ deviceId, token, onStatus }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Keep the latest callback without reconnecting when the parent re-renders.
  const onStatusRef = useRef(onStatus);
  useEffect(() => {
    onStatusRef.current = onStatus;
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new XTerm({
      cursorBlink: true,
      fontFamily: getComputedStyle(container).fontFamily,
      fontSize: 14,
      lineHeight: 1.2,
      theme: THEME,
      scrollback: 5000,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.open(container);
    fit.fit();
    term.focus();

    const connection = openTerminal({
      deviceId,
      token,
      cols: term.cols,
      rows: term.rows,
      onOutput: (data) => term.write(data),
      onStatus: (status) => {
        if (status.kind === 'connected') {
          // The size may have changed while we were connecting.
          connection.resize(term.cols, term.rows);
        } else if (status.kind === 'exited') {
          term.write(`\r\n\x1b[2m[session ended · exit code ${status.code}]\x1b[0m\r\n`);
        } else if (status.kind === 'error') {
          term.write(`\r\n\x1b[31m[${status.message}]\x1b[0m\r\n`);
        }
        onStatusRef.current(status);
      },
    });

    const input = term.onData((data) => connection.sendInput(data));
    const resize = term.onResize(({ cols, rows }) => connection.resize(cols, rows));
    // Refit when the container changes size (window resize, layout changes).
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(container);

    return () => {
      observer.disconnect();
      input.dispose();
      resize.dispose();
      connection.close();
      term.dispose();
    };
  }, [deviceId, token]);

  return <div ref={containerRef} className="h-full w-full font-mono" />;
}
