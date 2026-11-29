import React from 'react';
import { 
  LayoutDashboard, 
  Rocket, 
  Terminal, 
  Cpu, 
  FolderTree, 
  FileText,
  ScrollText,
  ShieldCheck,
  Lock,
  X
} from 'lucide-react';

export default function Sidebar({ currentTab, setTab, isOpen = true, onClose }) {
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

  const handleNavClick = (id) => {
    setTab(id);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      onClose?.();
    }
  };

  return (
    <>
      {/* Mobile backdrop when drawer is open */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px] z-30 md:hidden"
          onClick={onClose}
        />
      )}

      <aside
        aria-hidden={!isOpen}
        className={`h-screen flex flex-col bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800/80 select-none z-40 md:z-30 transition-all duration-200 ease-in-out fixed md:sticky top-0 left-0 overflow-hidden ${
          isOpen
            ? 'w-[260px] min-w-[260px] translate-x-0 border-r opacity-100'
            : 'w-[260px] md:w-0 min-w-0 -translate-x-full md:translate-x-0 border-r-0 opacity-0 md:opacity-100 pointer-events-none'
        }`}
      >
        <div className="w-[260px] min-w-[260px] h-full flex flex-col">
          {/* Sidebar Header - Exactly 68px high to align horizontally with the top navbar */}
          <div className="h-[68px] min-h-[68px] max-h-[68px] box-border px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80">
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

            <button
              type="button"
              onClick={onClose}
              title="Close sidebar"
              aria-label="Close sidebar"
              className="md:hidden w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X size={16} />
            </button>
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
                  onClick={() => handleNavClick(item.id)}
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
        </div>
      </aside>
    </>
  );
}
