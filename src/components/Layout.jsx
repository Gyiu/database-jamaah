import { useState } from 'react';
import {
  LayoutDashboard,
  Database,
  Users,
  MapPin,
  Building2,
  Layers,
  UserCheck,
  Award,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import BackupAllTools from './BackupAllTools';

const MASTER_ITEMS = [
  { id: 'master-jamaah', label: 'Master Jamaah', icon: UserCheck },
  { id: 'master-kelompok', label: 'Master Kelompok', icon: Layers },
  { id: 'master-desa', label: 'Master Desa', icon: Building2 },
  { id: 'master-daerah', label: 'Master Daerah', icon: MapPin },
  { id: 'master-dapuan', label: 'Master Dapuan', icon: Award },
];

export default function Layout({ activePage, onNavigate, user, onLogout, children }) {
  const [masterOpen, setMasterOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pageTitles = {
    dashboard: 'Dashboard',
    'master-jamaah': 'Master Jamaah',
    'master-kelompok': 'Master Kelompok',
    'master-desa': 'Master Desa',
    'master-daerah': 'Master Daerah',
    'master-dapuan': 'Master Dapuan',
    users: 'Manajemen Users',
  };

  const handleSelect = (id) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white font-bold shadow-sm">
            DB
          </div>
          <div>
            <div className="text-sm font-semibold leading-tight text-white">Bangsal Timur</div>
            <div className="text-[11px] text-slate-400">Sistem Database</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
            activePage === 'dashboard'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          <span>Dashboard</span>
        </button>

        <div className="pt-1">
          <button
            type="button"
            onClick={() => setMasterOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3">
              <Database className="h-4 w-4 shrink-0" />
              <span>Master</span>
            </span>
            {masterOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {masterOpen && (
            <div className="mt-1 space-y-1 pl-4 border-l border-slate-800 ml-5">
              {MASTER_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white font-medium'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => handleSelect('users')}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
            activePage === 'users'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Users className="h-4 w-4 shrink-0" />
          <span>Users</span>
        </button>
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-white">{user?.username}</div>
            <div className="text-xs text-emerald-400 uppercase tracking-wide">{user?.role}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Keluar"
            className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{SidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 shrink-0">{SidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg font-semibold text-slate-900">
              {pageTitles[activePage] || 'Database Bangsal Timur'}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <BackupAllTools />
            <div className="hidden sm:flex items-center gap-2 border-l border-slate-200 pl-3 text-xs text-slate-500">
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
              <span>Login sebagai</span>
              <span className="font-semibold text-slate-700">{user?.username}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
