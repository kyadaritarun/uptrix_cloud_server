import React, { useState, useEffect, useRef } from 'react';
import { FileText, Save, Copy, Check, Trash2, RotateCw } from 'lucide-react';

export default function NotesView() {
  const [content, setContent] = useState('');
  const [saveStatus, setSaveStatus] = useState('All changes saved');
  const [copied, setCopied] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const textareaRef = useRef(null);
  const autoSaveTimerRef = useRef(null);

  // Fetch initial notes.txt content
  const loadNotes = async () => {
    try {
      const res = await fetch('/api/notes-txt');
      if (res.ok) {
        const data = await res.json();
        if (data.text !== undefined) {
          setContent(data.text);
          localStorage.setItem('uptrix_notes_txt', data.text);
          return;
        }
      }
    } catch (e) {
      console.warn('Backend load failed, using local storage fallback:', e);
    }

    // LocalStorage fallback
    const saved = localStorage.getItem('uptrix_notes_txt');
    if (saved !== null) {
      setContent(saved);
    } else {
      const initial = `# ==========================================
# NOVACLOUDS SERVER NOTES & COMMENTS (notes.txt)
# ==========================================
# Write anything here: comments, commands, to-do items.
# Do NOT store passwords or tokens here - this file is saved as plain text.
# Auto-saves automatically, just like notes.txt in VSCode!

Apps Directory: /opt/uptrix-apps

# Useful commands:
pm2 list
pm2 restart all
pm2 logs
nginx -t && systemctl reload nginx
`;
      setContent(initial);
      localStorage.setItem('uptrix_notes_txt', initial);
    }
  };

  useEffect(() => {
    loadNotes();
  }, []);

  // Save to backend and localStorage
  const saveContent = async (textToSave) => {
    const text = textToSave !== undefined ? textToSave : content;
    setSaveStatus('Saving...');
    localStorage.setItem('uptrix_notes_txt', text);

    try {
      const res = await fetch('/api/notes-txt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });
      if (res.ok) {
        setSaveStatus('All changes saved');
      } else {
        setSaveStatus('Saved locally');
      }
    } catch (err) {
      setSaveStatus('Saved locally');
    }
  };

  // Handle typing with debounced auto-save
  const handleChange = (e) => {
    const newText = e.target.value;
    setContent(newText);
    setSaveStatus('Unsaved changes...');

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
    // Auto-save 1.2s after user stops typing
    autoSaveTimerRef.current = setTimeout(() => {
      saveContent(newText);
    }, 1200);

    updateCursorPosition(e.target);
  };

  const updateCursorPosition = (textarea) => {
    const textLines = textarea.value.substr(0, textarea.selectionStart).split('\n');
    setCursorPos({
      line: textLines.length,
      col: textLines[textLines.length - 1].length + 1
    });
  };

  // Keyboard shortcut Ctrl+S / Cmd+S and Tab support
  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      saveContent(content);
      return;
    }

    // Insert 2 spaces on Tab instead of changing focus
    if (e.key === 'Tab') {
      e.preventDefault();
      const textarea = textareaRef.current;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;

      const updated = content.substring(0, start) + '  ' + content.substring(end);
      setContent(updated);

      setTimeout(() => {
        textarea.selectionStart = textarea.selectionEnd = start + 2;
        updateCursorPosition(textarea);
      }, 0);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleClear = () => {
    if (confirm('Are you sure you want to clear notes.txt?')) {
      setContent('');
      saveContent('');
    }
  };

  const linesCount = content.split('\n').length;

  return (
    <div className="flex flex-col h-[calc(100vh-120px)] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-sm overflow-hidden">
      {/* VSCode-style Window Header */}
      <div className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5 flex justify-between items-center flex-wrap gap-3">
        {/* VSCode File Tab */}
        <div className="flex items-center gap-3">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 border-b-2 border-b-indigo-500 rounded-t-lg px-3 py-1.5 flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white shadow-xs">
            <FileText size={15} className="text-sky-500" />
            <span>notes.txt</span>
            {saveStatus.includes('Unsaved') && (
              <span className="w-2 h-2 rounded-full bg-amber-400" title="Unsaved changes" />
            )}
          </div>

          <span className={`text-xs flex items-center gap-1.5 font-medium ${
            saveStatus.includes('Unsaved') ? 'text-amber-500' : 'text-emerald-600 dark:text-emerald-400'
          }`}>
            {saveStatus === 'All changes saved' && <Check size={13} />}
            {saveStatus}
          </span>
        </div>

        {/* Toolbar Buttons */}
        <div className="flex items-center gap-2">
          <button 
            onClick={() => saveContent(content)}
            title="Save changes (Ctrl+S)"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-500/20 transition-colors"
          >
            <Save size={13} />
            <span>Save (Ctrl+S)</span>
          </button>

          <button 
            onClick={handleCopy}
            title="Copy entire file to clipboard"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors shadow-xs"
          >
            {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
            <span>{copied ? 'Copied!' : 'Copy All'}</span>
          </button>

          <button 
            onClick={handleClear}
            title="Clear notes.txt"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
          >
            <Trash2 size={13} />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Editor Area with Line Numbers Gutter */}
      <div className="flex-1 flex overflow-hidden bg-white dark:bg-slate-950 relative">
        {/* Line Numbers Gutter */}
        <div className="w-12 bg-slate-50/80 dark:bg-slate-900/60 border-r border-slate-200 dark:border-slate-800/80 py-4 px-2 text-right font-mono text-xs leading-[1.6] text-slate-400 dark:text-slate-600 select-none overflow-y-hidden">
          {Array.from({ length: Math.max(linesCount, 30) }).map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>

        {/* Textarea */}
        <textarea
          ref={textareaRef}
          value={content}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onClick={(e) => updateCursorPosition(e.target)}
          onKeyUp={(e) => updateCursorPosition(e.target)}
          placeholder="// Type your server notes, comments, commands, or credentials here..."
          autoFocus
          spellCheck={false}
          className="flex-1 w-full h-full bg-transparent border-0 outline-none p-4 font-mono text-[13.5px] leading-[1.6] text-slate-800 dark:text-slate-200 resize-none whitespace-pre overflow-x-auto tab-4 focus:ring-0"
        />
      </div>

      {/* Bottom Status Bar */}
      <div className="bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 py-2 flex justify-between items-center text-xs text-slate-500 dark:text-slate-400 font-mono">
        <div className="flex items-center gap-4">
          <span>File: <strong className="text-slate-700 dark:text-slate-300">notes.txt</strong></span>
          <span>Ln {cursorPos.line}, Col {cursorPos.col}</span>
          <span>{linesCount} lines</span>
          <span>{content.length} characters</span>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-emerald-600 dark:text-emerald-400 font-medium">Auto-Save: ON</span>
          <span>UTF-8</span>
          <span>Plain Text</span>
        </div>
      </div>
    </div>
  );
}
