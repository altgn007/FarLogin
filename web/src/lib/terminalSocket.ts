/**
 * Client side of the browser ↔ server terminal protocol (docs/protocol.md):
 * binary frames carry terminal bytes, text frames carry JSON control messages.
 */

export type TerminalStatus =
  | { kind: 'connecting' }
  | { kind: 'connected'; sessionId: string }
  | { kind: 'exited'; code: number }
  | { kind: 'error'; message: string };

type ServerMessage =
  | { type: 'opened'; sessionId: string }
  | { type: 'exit'; code: number }
  | { type: 'error'; message: string };

export interface TerminalConnection {
  sendInput(data: string): void;
  resize(cols: number, rows: number): void;
  close(): void;
}

interface Options {
  deviceId: string;
  token: string;
  cols: number;
  rows: number;
  onOutput(data: Uint8Array): void;
  onStatus(status: TerminalStatus): void;
}

export function openTerminal(options: Options): TerminalConnection {
  const { deviceId, token, cols, rows, onOutput, onStatus } = options;
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${scheme}//${location.host}/ws/terminal`);
  ws.binaryType = 'arraybuffer';

  const encoder = new TextEncoder();
  let opened = false; // the server ignores input until the session is open
  let finished = false; // an exit or error was already reported

  onStatus({ kind: 'connecting' });

  ws.onopen = () => {
    // Browsers can't send an Authorization header on a WebSocket: the token goes in the first message.
    ws.send(JSON.stringify({ type: 'open', token, deviceId, cols, rows }));
  };

  ws.onmessage = (event: MessageEvent<ArrayBuffer | string>) => {
    if (event.data instanceof ArrayBuffer) {
      onOutput(new Uint8Array(event.data));
      return;
    }
    const message = JSON.parse(event.data) as ServerMessage;
    switch (message.type) {
      case 'opened':
        opened = true;
        onStatus({ kind: 'connected', sessionId: message.sessionId });
        break;
      case 'exit':
        finished = true;
        onStatus({ kind: 'exited', code: message.code });
        break;
      case 'error':
        finished = true;
        onStatus({ kind: 'error', message: message.message });
        break;
    }
  };

  ws.onclose = (event) => {
    if (!finished) {
      finished = true;
      onStatus({ kind: 'error', message: event.reason || 'Connection lost' });
    }
  };

  const ready = () => opened && ws.readyState === WebSocket.OPEN;

  return {
    sendInput(data) {
      if (ready()) ws.send(encoder.encode(data));
    },
    resize(newCols, newRows) {
      if (ready()) ws.send(JSON.stringify({ type: 'resize', cols: newCols, rows: newRows }));
    },
    close() {
      finished = true;
      ws.close();
    },
  };
}
