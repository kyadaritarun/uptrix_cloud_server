import React from 'react';
import { 
  LayoutDashboard, 
  Rocket, 
  Terminal, 
  Cpu, 
  FolderTree, 
  FileText,
  ScrollText,
  Wifi,
  ShieldCheck,
  Lock
} from 'lucide-react';

export default function Sidebar({ currentTab, setTab, vpsStatus, onOpenConnect }) {
  const navItems = [
    { id: 'overview', label: 'Overview & Load', icon: LayoutDashboard },
    { id: 'deployments', label: 'Deployments', icon: Rocket },
    { id: 'applogs', label: 'Application Logs', icon: ScrollText },
    { id: 'terminal', label: 'Web Terminal', icon: Terminal },
    { id: 'processes', label: 'Processes & Services', icon: Cpu },
    { id: 'security', label: 'Firewall & Security', icon: ShieldCheck },
    { id: 'ssl', label: 'SSL Certificates', icon: Lock },
    { id: 'files', label: 'File Manager', icon: FolderTree },
    { id: 'notes', label: 'notes.txt', icon: FileText },
  ];

  return (
    <aside className="w-[260px] min-w-[260px] h-screen sticky top-0 flex flex-col bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800/80 select-none z-30 transition-colors duration-200">
      {/* Sidebar Header - Exactly 68px high to align horizontally with the top navbar */}
      <div className="h-[68px] min-h-[68px] max-h-[68px] box-border px-5 flex items-center border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center gap-3">
          <img 
            src="/new brand.png" 
            alt="NovaClouds Logo" 
            className="h-9 w-auto object-contain block drop-shadow-[0_2px_8px_rgba(6,182,212,0.35)]"
          />
          <div className="flex flex-col justify-center">
            <span className="text-[19px] font-black tracking-[-0.03em] leading-none text-slate-900 dark:text-white">
              Nova<span className="bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400 dark:from-sky-400 dark:via-cyan-300 dark:to-cyan-200 bg-clip-text text-transparent">Clouds</span>
            </span>
            <span className="text-[9.5px] font-bold tracking-[0.14em] text-slate-400 dark:text-slate-500 uppercase mt-1.5 leading-none">
              Control Plane
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-1">
        <div className="px-2.5 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Server Management
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-semibold transition-all duration-150 text-left ${
                isActive
                  ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-900/60 border border-transparent'
              }`}
            >
              <Icon 
                size={17} 
                className={isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400 dark:text-slate-500'} 
              />
              <span className="flex-1 truncate">{item.label}</span>
              {item.badge && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded tracking-wide border ${
                  item.badge === 'Docker'
                    ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60'
                    : (item.badge === 'UFW' || item.badge === 'HTTPS'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                        : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60')
                }`}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Footer with Connection Status */}
      <div className="p-3.5 border-t border-slate-200 dark:border-slate-800/80">
        <div className="rounded-xl p-3 bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500">
              Connection
            </span>
            <div className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${
                vpsStatus.connected ? 'bg-emerald-500 animate-pulse' : (vpsStatus.mode === 'demo' ? 'bg-sky-500' : 'bg-rose-500')
              }`} />
              <span className={`text-[10px] font-bold ${
                vpsStatus.connected ? 'text-emerald-600 dark:text-emerald-400' : (vpsStatus.mode === 'demo' ? 'text-sky-600 dark:text-sky-400' : 'text-rose-600 dark:text-rose-400')
              }`}>
                {vpsStatus.mode === 'demo' ? 'DEMO' : (vpsStatus.connected ? 'LIVE SSH' : 'OFFLINE')}
              </span>
            </div>
          </div>

          <div className="text-[12px] font-bold font-mono text-slate-800 dark:text-slate-200 truncate mb-0.5">
            {vpsStatus.host || '127.0.0.1'}
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-2.5">
            Port: {vpsStatus.port || 22} • User: {vpsStatus.username || 'root'}
          </div>

          <button
            onClick={onOpenConnect}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors shadow-sm"
          >
            <Wifi size={13} className="text-indigo-500" />
            {vpsStatus.mode === 'demo' ? 'Switch to Real VPS' : 'Manage Connection'}
          </button>
        </div>
      </div>
    </aside>
  );
}
