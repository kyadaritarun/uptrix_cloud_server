import React, { useEffect, useRef, useState } from 'react';
import { wsUrl } from '../auth';
import { Terminal as TerminalIcon, Trash, Zap } from 'lucide-react';
import { Terminal } from 'xterm';
import { FitAddon } from '@xterm/addon-fit';

export default function TerminalView({ vpsStatus, initialCommand, onConsumeInitialCommand }) {
  const terminalRef = useRef(null);
  const termInstanceRef = useRef(null);
  const wsRef = useRef(null);
  const fitAddonRef = useRef(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!terminalRef.current) return;

    // Initialize xterm.js instance
    const term = new Terminal({
      theme: {
        background: '#070a12',
        foreground: '#e2e8f0',
        cursor: '#6366f1',
        cursorAccent: '#ffffff',
        selectionBackground: 'rgba(99, 102, 241, 0.4)',
        black: '#0f172a',
        red: '#f87171',
        green: '#4ade80',
        yellow: '#fbbf24',
        blue: '#60a5fa',
        magenta: '#c084fc',
        cyan: '#38bdf8',
        white: '#f8fafc'
      },
      fontFamily: 'JetBrains Mono, Consolas, Monaco, monospace',
      fontSize: 13,
      lineHeight: 1.25,
      cursorBlink: true,
      scrollback: 1000
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(terminalRef.current);
    
    // Fit after layout render
    setTimeout(() => {
      try {
        fitAddon.fit();
      } catch (e) {
        // ignore fit on hidden elements
      }
    }, 100);

    termInstanceRef.current = term;
    fitAddonRef.current = fitAddon;

    // Connect WebSocket to backend terminal endpoint
    const ws = new WebSocket(wsUrl('terminal'));
    wsRef.current = ws;

    ws.onopen = () => {
      setIsConnected(true);
      if (initialCommand) {
        const cmdToRun = initialCommand;
        if (onConsumeInitialCommand) onConsumeInitialCommand();
        setTimeout(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'input', data: `${cmdToRun}\n` }));
          }
        }, 500);
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'output') {
          term.write(msg.data);
        }
      } catch (err) {
        term.write(event.data);
      }
    };

    ws.onclose = () => {
      setIsConnected(false);
      term.write('\r\n\x1b[31m[WebSocket Connection Closed]\x1b[0m\r\n');
    };

    ws.onerror = () => {
      setIsConnected(false);
      term.write('\r\n\x1b[31m[Terminal Connection Error]\x1b[0m\r\n');
    };

    // Forward keystrokes to remote terminal
    term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    });

    const handleResize = () => {
      try {
        if (terminalRef.current && terminalRef.current.clientWidth > 0 && fitAddon && term && term.element) {
          fitAddon.fit();
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: 'resize',
              cols: term.cols,
              rows: term.rows
            }));
          }
        }
      } catch (e) {
        // ignore
      }
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch (e) {}
      try {
        fitAddon.dispose();
      } catch (e) {}
      try {
        term.dispose();
      } catch (e) {}
    };
  }, []);

  const sendQuickCommand = (cmd) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'input', data: `${cmd}\r` }));
    }
  };

  const handleClear = () => {
    if (termInstanceRef.current) {
      termInstanceRef.current.clear();
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="-mt-3 sm:-mt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <TerminalIcon size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            In-Browser Web Terminal (Live Shell)
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Direct interactive PTY shell into your VPS host with full ANSI colors, tab completion, and script execution.
          </p>
        </div>

        {/* Quick Command Chips */}
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { label: 'docker ps', cmd: 'docker ps' },
            { label: 'free -m', cmd: 'free -m' },
            { label: 'df -h /', cmd: 'df -h /' },
            { label: 'uptime', cmd: 'uptime' },
            { label: 'systemctl status nginx', cmd: 'systemctl status nginx' }
          ].map((item) => (
            <button
              key={item.label}
              onClick={() => sendQuickCommand(item.cmd)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs"
            >
              <Zap size={11} className="text-amber-500" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Terminal Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#070a12] shadow-sm overflow-hidden flex flex-col">
        {/* Terminal Header */}
        <div className="bg-slate-900/90 border-b border-slate-800 px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-rose-500/80 inline-block" />
              <span className="w-3 h-3 rounded-full bg-amber-400/80 inline-block" />
              <span className="w-3 h-3 rounded-full bg-emerald-500/80 inline-block" />
            </div>
            <span className="text-xs font-mono text-slate-400">
              bash — {vpsStatus.username || 'root'}@{vpsStatus.host || 'uptrix-vps'} (pty)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              isConnected 
                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60' 
                : 'bg-rose-950/60 text-rose-300 border-rose-800/60'
            }`}>
              {isConnected ? 'Terminal Ready' : 'Connecting...'}
            </span>
            <button 
              onClick={handleClear} 
              title="Clear Terminal"
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <Trash size={13} />
            </button>
          </div>
        </div>

        {/* xterm canvas container */}
        <div 
          ref={terminalRef} 
          className="h-[500px] w-full p-3.5 overflow-hidden"
        />
      </div>
    </div>
  );
}
