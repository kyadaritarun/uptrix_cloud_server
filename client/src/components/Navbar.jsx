import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Sun, Moon, ShieldCheck, LogOut, Wifi, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

export default function Navbar({ vpsStatus, metrics, theme, onToggleTheme, isSidebarOpen, onToggleSidebar, onOpen2FA, onOpenConnect, onLogout }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const profileName = sessionStorage.getItem('uptrix_user') || vpsStatus?.username || 'root';
  const initial = (profileName[0] || 'U').toUpperCase();
  const osInfo = vpsStatus?.osInfo;
  const distro = osInfo?.distro || 'Ubuntu 24.04.4 LTS';
  
  // Cleanly parse kernel version avoiding "Linux Linux" duplicate
  let kernelVer = '6.8.0';
  if (osInfo?.kernel) {
    const parts = osInfo.kernel.trim().split(/\s+/);
    if (parts[0] === 'Linux' && parts.length > 2) {
      kernelVer = parts[2].split('-')[0] || parts[2];
    } else if (parts[0] && parts[0] !== 'Linux') {
      kernelVer = parts[0].split('-')[0];
    }
  }

  const cpuCores = metrics?.cpu?.cores || osInfo?.cpuCores || 4;
  const host = vpsStatus?.host || '187.77.188.152';

  return (
    <header className="h-[68px] min-h-[68px] max-h-[68px] box-border px-4 sm:px-6 flex items-center justify-between bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800/80 sticky top-0 z-20 transition-colors duration-200">
      {/* Sidebar Toggle & System Specs on the left */}
      <div className="flex items-center gap-2.5 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          title={isSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          aria-label={isSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
          aria-expanded={isSidebarOpen}
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800 transition-colors"
        >
          {isSidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" title="Host Connected" />
          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
            {distro}
          </span>
          <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">•</span>
          <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
            Linux {kernelVer}
          </span>
          <span className="text-slate-300 dark:text-slate-700 hidden md:inline">•</span>
          <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-850 text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-800">
            {cpuCores} vCPU Cores
          </span>
        </div>
      </div>

      {/* Profile Menu Button & Dropdown on the right */}
      <div className="relative">
        <button 
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          title={`Profile: ${profileName}`}
          className={`group flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-full border transition-all duration-200 shadow-sm ${
            isMenuOpen
              ? 'bg-indigo-50/90 dark:bg-slate-850 border-indigo-300 dark:border-indigo-500/40 ring-2 ring-indigo-500/20'
              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-850 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          {/* Avatar badge */}
          <div className="relative">
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-indigo-600 via-indigo-500 to-sky-400 text-white flex items-center justify-center font-bold text-xs shadow-xs uppercase shrink-0 ring-1 ring-white/20 dark:ring-slate-700/50">
              {initial}
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
          </div>

          <span className="text-xs sm:text-[13px] font-semibold text-slate-800 dark:text-slate-200 tracking-tight">
            {profileName}
          </span>

          <ChevronDown 
            size={13} 
            className={`text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-transform duration-200 ${isMenuOpen ? 'rotate-180 text-indigo-600 dark:text-indigo-400' : ''}`} 
          />
        </button>

        {isMenuOpen && (
          <>
            {/* Backdrop to close menu on click outside */}
            <div 
              className="fixed inset-0 z-30" 
              onClick={() => setIsMenuOpen(false)} 
            />

            {/* Dropdown Menu */}
            <div className="absolute right-0 top-full mt-2 w-72 sm:w-76 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xl p-2 z-40 animate-in fade-in zoom-in-95 duration-150 flex flex-col gap-1.5">
              
              {/* Profile Header */}
              <div className="p-3 rounded-xl bg-gradient-to-br from-slate-50 to-sky-50/40 dark:from-slate-800/70 dark:to-slate-900 border border-slate-200/70 dark:border-slate-800 flex items-center gap-3">
                <div className="relative">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 text-white flex items-center justify-center font-bold text-base shadow-sm uppercase shrink-0 ring-1 ring-white/20 dark:ring-slate-700/50">
                    {initial}
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {profileName}
                    </span>
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/60">
                      Admin
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    <span className="truncate">{host}</span>
                  </div>
                </div>
              </div>

              {/* Connection Status Card */}
              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500">
                    Connection
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${
                      vpsStatus?.connected ? 'bg-emerald-500 animate-pulse' : (vpsStatus?.mode === 'demo' ? 'bg-sky-500' : 'bg-rose-500')
                    }`} />
                    <span className={`text-[10px] font-bold ${
                      vpsStatus?.connected ? 'text-emerald-600 dark:text-emerald-400' : (vpsStatus?.mode === 'demo' ? 'text-sky-600 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400')
                    }`}>
                      {vpsStatus?.mode === 'demo' ? 'DEMO' : (vpsStatus?.connected ? 'LIVE SSH' : 'OFFLINE')}
                    </span>
                  </div>
                </div>

                <div className="text-[12px] font-bold font-mono text-slate-800 dark:text-slate-200 truncate mb-0.5">
                  {vpsStatus?.host || '127.0.0.1'}
                </div>

                <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">
                  Port: {vpsStatus?.port || 22} • User: {vpsStatus?.username || 'root'}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onOpenConnect?.();
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors shadow-sm"
                >
                  <Wifi size={13} className="text-indigo-500" />
                  {vpsStatus?.mode === 'demo' ? 'Switch to Real VPS' : 'Manage Connection'}
                </button>
              </div>

              {/* Actions List */}
              <div className="flex flex-col gap-0.5">
                
                {/* Theme Switcher Row */}
                <button
                  onClick={onToggleTheme}
                  className="w-full flex items-center justify-between p-2 rounded-xl text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-all duration-150 group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/10 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                      {theme === 'dark' ? (
                        <Sun size={15} className="text-amber-500" />
                      ) : (
                        <Moon size={15} />
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                        Dark Mode
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500">
                        {theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                      </div>
                    </div>
                  </div>

                  {/* Interactive switch: ON when dark mode is active */}
                  <div 
                    className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-200 shrink-0 ${
                      theme === 'dark' ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <div 
                      className={`bg-white w-4 h-4 rounded-full shadow-sm transform transition-transform duration-200 ${
                        theme === 'dark' ? 'translate-x-4' : 'translate-x-0'
                      }`} 
                    />
                  </div>
                </button>

                {/* 2FA App Settings Row */}
                {onOpen2FA && (
                  <button
                    onClick={() => {
                      setIsMenuOpen(false);
                      onOpen2FA();
                    }}
                    className="w-full flex items-center justify-between p-2 rounded-xl text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-all duration-150 group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                        <ShieldCheck size={15} />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                          2FA App
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500">
                          Two-factor authenticator
                        </div>
                      </div>
                    </div>

                    <ChevronRight size={14} className="text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 transition-transform group-hover:translate-x-0.5" />
                  </button>
                )}

                <div className="border-t border-slate-100 dark:border-slate-800/70 my-0.5" />

                {/* Sign out */}
                {onLogout && (
                  <button
                    onClick={() => {
                      setIsMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center justify-between p-2 rounded-xl text-left hover:bg-rose-50/80 dark:hover:bg-rose-950/40 transition-all duration-150 group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                        <LogOut size={15} />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          Sign out
                        </div>
                        <div className="text-[10px] text-rose-500/70 dark:text-rose-400/60">
                          End current session
                        </div>
                      </div>
                    </div>

                    <ChevronRight size={14} className="text-rose-400 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
