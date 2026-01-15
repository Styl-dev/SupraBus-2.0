import { useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Bus,
  Users,
  FileText,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronDown,
  MapPin,
  Calendar,
  Receipt,
  Building2,
  TrendingUp,
  Wrench,
  Fuel,
  Award,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/button';

interface NavItem {
  label: string;
  icon: React.ReactNode;
  href?: string;
  children?: { label: string; href: string; icon: React.ReactNode }[];
}

export function MainLayout() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const logout = useAuthStore((state) => state.logout);
  const user = useAuthStore((state) => state.user);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<string[]>(['fleet', 'finance']);

  const navItems: NavItem[] = [
    {
      label: t('nav.dashboard'),
      icon: <LayoutDashboard size={20} />,
      href: '/dashboard',
    },
    {
      label: t('nav.fleet'),
      icon: <Bus size={20} />,
      children: [
        { label: t('nav.buses'), href: '/fleet/buses', icon: <Bus size={18} /> },
        { label: t('nav.maintenance'), href: '/fleet/maintenance', icon: <Wrench size={18} /> },
        { label: t('nav.fuel'), href: '/fleet/fuel', icon: <Fuel size={18} /> },
      ],
    },
    {
      label: t('nav.people'),
      icon: <Users size={20} />,
      children: [
        { label: t('nav.employees'), href: '/people/employees', icon: <Users size={18} /> },
        { label: t('nav.certifications'), href: '/people/certifications', icon: <Award size={18} /> },
      ],
    },
    {
      label: t('nav.operations'),
      icon: <MapPin size={20} />,
      children: [
        { label: t('nav.routes'), href: '/operations/routes', icon: <MapPin size={18} /> },
        { label: t('nav.trips'), href: '/operations/trips', icon: <Calendar size={18} /> },
        { label: t('nav.contracts'), href: '/operations/contracts', icon: <FileText size={18} /> },
      ],
    },
    {
      label: t('nav.finance'),
      icon: <Receipt size={20} />,
      children: [
        { label: t('nav.clients'), href: '/finance/clients', icon: <Building2 size={18} /> },
        { label: t('nav.invoices'), href: '/finance/invoices', icon: <Receipt size={18} /> },
        { label: t('nav.vendors'), href: '/finance/vendors', icon: <Building2 size={18} /> },
        { label: t('nav.reports'), href: '/finance/reports', icon: <TrendingUp size={18} /> },
      ],
    },
    {
      label: t('nav.settings'),
      icon: <Settings size={20} />,
      href: '/settings',
    },
  ];

  const toggleGroup = (label: string) => {
    setExpandedGroups((prev) =>
      prev.includes(label) ? prev.filter((g) => g !== label) : [...prev, label]
    );
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const toggleLanguage = () => {
    i18n.changeLanguage(i18n.language === 'en' ? 'el' : 'en');
  };

  return (
    <div className="flex h-screen bg-gray-100">
      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex flex-col bg-white shadow-lg transition-all duration-300 lg:relative',
          sidebarOpen ? 'w-64' : 'w-0 lg:w-16'
        )}
      >
        {/* Logo */}
        <div className="flex h-16 items-center justify-between border-b px-4">
          {sidebarOpen && (
            <span className="text-lg font-bold text-primary">
              {t('common.appName').split(' ')[0]}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="hidden lg:flex"
          >
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-4">
          <ul className="space-y-1">
            {navItems.map((item) => (
              <li key={item.label}>
                {item.href ? (
                  <NavLink
                    to={item.href}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2 text-gray-700 transition-colors hover:bg-gray-100',
                        isActive && 'bg-primary/10 text-primary font-medium'
                      )
                    }
                  >
                    {item.icon}
                    {sidebarOpen && <span>{item.label}</span>}
                  </NavLink>
                ) : (
                  <>
                    <button
                      onClick={() => toggleGroup(item.label)}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-gray-700 transition-colors hover:bg-gray-100"
                    >
                      <div className="flex items-center gap-3">
                        {item.icon}
                        {sidebarOpen && <span>{item.label}</span>}
                      </div>
                      {sidebarOpen && (
                        <ChevronDown
                          size={16}
                          className={cn(
                            'transition-transform',
                            expandedGroups.includes(item.label) && 'rotate-180'
                          )}
                        />
                      )}
                    </button>
                    {sidebarOpen && expandedGroups.includes(item.label) && item.children && (
                      <ul className="ml-4 mt-1 space-y-1">
                        {item.children.map((child) => (
                          <li key={child.href}>
                            <NavLink
                              to={child.href}
                              className={({ isActive }) =>
                                cn(
                                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-100',
                                  isActive && 'bg-primary/10 text-primary font-medium'
                                )
                              }
                            >
                              {child.icon}
                              <span>{child.label}</span>
                            </NavLink>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </nav>

        {/* User section */}
        <div className="border-t p-4">
          {sidebarOpen && (
            <div className="mb-2 text-sm text-gray-600">
              {user?.name}
            </div>
          )}
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={toggleLanguage}
              className="flex-1"
            >
              {i18n.language === 'en' ? '🇬🇷 EL' : '🇬🇧 EN'}
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleLogout}
            >
              <LogOut size={18} />
            </Button>
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main content */}
      <main className="flex-1 overflow-y-auto">
        {/* Top bar for mobile */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b bg-white px-4 lg:hidden">
          <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(true)}>
            <Menu size={20} />
          </Button>
          <span className="font-bold text-primary">{t('common.appName')}</span>
        </header>

        {/* Page content */}
        <div className="p-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
