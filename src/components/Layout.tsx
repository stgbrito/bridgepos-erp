import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  KeyRound,
  Phone,
  Settings,
  Shield,
  ShoppingBag,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  db,
  INITIAL_STAFF_USERS,
  logAuditAction,
  type BrandId,
  type BrandProfile,
  type StaffUser,
  type UserRole,
} from '../db/db';
import { BrandLogo } from './BrandLogo';

export type NavSection =
  | 'SERVICES'
  | 'POS'
  | 'RESTAURANT'
  | 'CATALOG'
  | 'REPORTS'
  | 'SETTINGS';

interface LayoutProps {
  brands: BrandProfile[];
  activeBrand: BrandProfile;
  onSelectBrand: (brandId: BrandId) => void;
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  children: React.ReactNode;
}

const VIEW_TITLES: Record<NavSection, string> = {
  SERVICES: 'Órdenes y Servicios',
  POS: 'Punto de Venta',
  RESTAURANT: 'Mesas / Eventos',
  CATALOG: 'Clientes y Catálogo',
  REPORTS: 'Reportes DGII (606 / 607)',
  SETTINGS: 'Panel Admin & Configuración NCF',
};

const RAIL_LABELS: Record<NavSection, string> = {
  SERVICES: 'Órdenes',
  POS: 'POS',
  RESTAURANT: 'Mesas',
  CATALOG: 'Catálogo',
  REPORTS: 'DGII',
  SETTINGS: 'Admin',
};

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  ADMIN: 'bg-slate-900 text-white border-slate-900',
  CAJERO: 'bg-teal-50 text-teal-800 border-teal-200',
  CAMARERO: 'bg-amber-50 text-amber-800 border-amber-200',
  TECNICO: 'bg-sky-50 text-sky-800 border-sky-200',
};

const DARK_ROLE_BADGE_STYLES: Record<UserRole, string> = {
  ADMIN: 'bg-teal-500/20 text-teal-300 border-teal-400/30',
  CAJERO: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
  CAMARERO: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
  TECNICO: 'bg-sky-500/20 text-sky-300 border-sky-400/30',
};

const BRAND_MONOGRAMS: Record<
  BrandId,
  { code: string; ringClass: string; badgeBg: string; dotClass: string }
> = {
  'bridge-tech': {
    code: 'BT',
    ringClass: 'ring-teal-400/50 border-teal-400/40',
    badgeBg: 'bg-teal-500/15 text-teal-300',
    dotClass: 'bg-teal-400',
  },
  atelier: {
    code: 'JJ',
    ringClass: 'ring-amber-400/50 border-amber-400/40',
    badgeBg: 'bg-amber-500/15 text-amber-300',
    dotClass: 'bg-amber-400',
  },
  'sb-mantenimiento': {
    code: 'SB',
    ringClass: 'ring-sky-400/50 border-sky-400/40',
    badgeBg: 'bg-sky-500/15 text-sky-300',
    dotClass: 'bg-sky-400',
  },
  'metro-food': {
    code: 'MF',
    ringClass: 'ring-orange-400/50 border-orange-400/40',
    badgeBg: 'bg-orange-500/15 text-orange-300',
    dotClass: 'bg-orange-400',
  },
};

const ACTIVE_USER_STORAGE_KEY = 'bridgepos_active_user_id';

export const Layout: React.FC<LayoutProps> = ({
  brands,
  activeBrand,
  onSelectBrand,
  activeNav,
  onSelectNav,
  children,
}) => {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [brandDropdownOpen, setBrandDropdownOpen] = useState<boolean>(false);
  const [mobileBrandDropdownOpen, setMobileBrandDropdownOpen] =
    useState<boolean>(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState<boolean>(false);

  // Reloj digital en vivo (1s) para la barra de telemetría POS
  const [clockNow, setClockNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setClockNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Modal de Validación de PIN al Cambiar de Operador
  const [pendingUserForPin, setPendingUserForPin] = useState<StaffUser | null>(
    null
  );
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);

  const staffUsers =
    useLiveQuery(() => db.staffUsers.toArray(), []) ?? INITIAL_STAFF_USERS;

  const brandShifts =
    useLiveQuery(
      () => db.cashShifts.where('brandId').equals(activeBrand.id).toArray(),
      [activeBrand.id]
    ) ?? [];

  const brandTodayDocsCount =
    useLiveQuery(async () => {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const docs = await db.documents
        .where('brandId')
        .equals(activeBrand.id)
        .toArray();
      return docs.filter(
        (d) => new Date(d.createdAt).getTime() >= startOfDay.getTime()
      ).length;
    }, [activeBrand.id]) ?? 0;

  const shiftTelemetry = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const todayShifts = brandShifts
      .filter((s) => {
        const refTime = s.closedAt || s.openedAt;
        return new Date(refTime).getTime() >= startOfDay.getTime();
      })
      .sort((a, b) => (b.id || 0) - (a.id || 0));

    const latestShift = todayShifts[0];
    if (latestShift?.status === 'CLOSED') {
      return {
        label: 'Corte Z Cerrado',
        isOpen: false,
      };
    }
    return {
      label:
        brandTodayDocsCount > 0
          ? `Turno Activo · ${brandTodayDocsCount}`
          : 'Turno Abierto',
      isOpen: true,
    };
  }, [brandShifts, brandTodayDocsCount]);

  const [activeUserId, setActiveUserId] = useState<string>(() => {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(ACTIVE_USER_STORAGE_KEY) || 'user-admin';
    }
    return 'user-admin';
  });

  const activeUser: StaffUser =
    staffUsers.find((u) => u.id === activeUserId && u.active) ||
    staffUsers.find((u) => u.active) ||
    INITIAL_STAFF_USERS[0];

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isAdmin = activeUser.role === 'ADMIN';
  const isCamarero = activeUser.role === 'CAMARERO';

  // Redirigir automáticamente si un operador sin permiso está en pestaña exclusiva Admin
  useEffect(() => {
    if (!isAdmin && (activeNav === 'REPORTS' || activeNav === 'SETTINGS')) {
      if (activeBrand.activeModules.includes('RESTAURANT_MODULE')) {
        onSelectNav('RESTAURANT');
      } else if (activeBrand.activeModules.includes('SERVICE_MODULE')) {
        onSelectNav('SERVICES');
      } else {
        onSelectNav('POS');
      }
    }
  }, [isAdmin, activeNav, activeBrand, onSelectNav]);

  const activateUserSession = async (user: StaffUser) => {
    setActiveUserId(user.id);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, user.id);
      window.dispatchEvent(new Event('bridgepos-user-changed'));
    }
    setUserDropdownOpen(false);
    setPendingUserForPin(null);
    setPinInput('');
    setPinError(null);
    await logAuditAction({
      user,
      brandId: activeBrand.id,
      action: 'CAMBIO_USUARIO',
      details: `Sesión activa cambiada a ${user.name} (${user.role})`,
    });
  };

  const handleRequestSelectUser = (user: StaffUser) => {
    setUserDropdownOpen(false);
    if (user.id === activeUser.id) return;

    if (user.pin && user.pin.trim() !== '') {
      setPendingUserForPin(user);
      setPinInput('');
      setPinError(null);
    } else {
      void activateUserSession(user);
    }
  };

  const handlePinDigit = (digit: string) => {
    if (!pendingUserForPin) return;
    setPinError(null);
    const nextPin = (pinInput + digit).slice(0, 6);
    setPinInput(nextPin);

    if (nextPin === pendingUserForPin.pin) {
      void activateUserSession(pendingUserForPin);
    } else if (nextPin.length >= pendingUserForPin.pin.length) {
      setPinError('PIN incorrecto. Intenta nuevamente.');
      setTimeout(() => setPinInput(''), 350);
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUserForPin) return;
    if (pinInput.trim() === pendingUserForPin.pin.trim()) {
      void activateUserSession(pendingUserForPin);
    } else {
      setPinError('PIN incorrecto. Intenta nuevamente.');
      setPinInput('');
    }
  };

  const hasServices = activeBrand.activeModules.includes('SERVICE_MODULE');
  const hasRetail = activeBrand.activeModules.includes('RETAIL_MODULE');
  const hasRestaurant = activeBrand.activeModules.includes('RESTAURANT_MODULE');

  const navItems: {
    id: NavSection;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }[] = [
    {
      id: 'SERVICES',
      label: 'Órdenes y Servicios',
      shortLabel: RAIL_LABELS.SERVICES,
      icon: ClipboardList,
      visible: hasServices && !isCamarero,
    },
    {
      id: 'POS',
      label: 'Punto de Venta',
      shortLabel: RAIL_LABELS.POS,
      icon: ShoppingBag,
      visible: hasRetail && !isCamarero,
    },
    {
      id: 'RESTAURANT',
      label: 'Mesas / Eventos',
      shortLabel: RAIL_LABELS.RESTAURANT,
      icon: UtensilsCrossed,
      visible: hasRestaurant,
    },
    {
      id: 'CATALOG',
      label: 'Clientes y Catálogo',
      shortLabel: RAIL_LABELS.CATALOG,
      icon: Users,
      visible: !isCamarero,
    },
    {
      id: 'REPORTS',
      label: 'Reportes 606 / 607',
      shortLabel: RAIL_LABELS.REPORTS,
      icon: FileSpreadsheet,
      visible: isAdmin,
    },
    {
      id: 'SETTINGS',
      label: 'Panel Admin & NCF',
      shortLabel: RAIL_LABELS.SETTINGS,
      icon: Settings,
      visible: isAdmin,
    },
  ];

  const visibleNavItems = navItems.filter((item) => item.visible);
  const isPosTerminal = activeNav === 'POS' || activeNav === 'RESTAURANT';
  const activeMono = BRAND_MONOGRAMS[activeBrand.id];
  const formattedClock = clockNow.toLocaleTimeString('es-DO', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return (
    <div
      data-section={activeNav}
      className={`workspace flex ${
        isPosTerminal
          ? 'terminal bg-[#0B0F17] text-slate-100 min-h-screen lg:h-screen lg:overflow-hidden'
          : 'office bg-[#F8FAFC] text-slate-900 min-h-screen'
      }`}
    >
      {/* Navegación de escritorio */}
      <aside className="side-panel no-print hidden lg:flex w-[68px] bg-[#0B0F17] border-r border-white/[0.08] flex-col justify-between shrink-0 select-none z-30">
        <div className="p-2 space-y-3 flex flex-col items-center">
          {/* COMPACT BRAND MONOGRAM SWITCHER */}
          <div className="relative w-full flex justify-center">
            <button
              type="button"
              onClick={() => setBrandDropdownOpen((prev) => !prev)}
              title={`Marca activa: ${activeBrand.name} (Clic para cambiar)`}
              className={`brand-picker w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl border ${activeMono.ringClass} ${activeMono.badgeBg} hover:bg-white/[0.12] transition-all flex flex-col items-center justify-center relative shadow-sm cursor-pointer`}
            >
              <span className="brand-symbol flex flex-col items-center">
                <span className="font-mono text-sm font-extrabold tracking-tight leading-none">
                  {activeMono.code}
                </span>
                <span className="text-[8px] font-bold uppercase tracking-wider text-white/60 mt-0.5 leading-none">
                  BtS
                </span>
              </span>
              <span className="brand-name">{activeBrand.name}</span>
              <ChevronDown className="brand-caret w-4 h-4 shrink-0" aria-hidden="true" />
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0B0F17] ${activeMono.dotClass}`}
              />
            </button>

            {/* DARK-GLASS BRAND SELECTOR POPOVER */}
            {brandDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setBrandDropdownOpen(false)}
                />
                <div className="business-menu absolute left-[64px] top-0 w-72 bg-[#111827]/95 backdrop-blur-xl rounded-2xl border border-white/15 shadow-2xl z-50 p-2 space-y-1 text-white">
                  <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-white/[0.08] mb-1">
                    Unidad de Negocio Activa
                  </div>
                  {brands.map((b) => {
                    const selected = b.id === activeBrand.id;
                    const mono = BRAND_MONOGRAMS[b.id];
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          onSelectBrand(b.id);
                          setBrandDropdownOpen(false);
                        }}
                        className={`w-full min-h-[48px] flex items-center gap-2.5 p-2 rounded-xl text-left transition-all ${
                          selected
                            ? 'bg-white/[0.12] border border-teal-400/40 text-white'
                            : 'hover:bg-white/[0.06] border border-transparent text-slate-300'
                        }`}
                      >
                        <div className="w-12 h-9 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                          <BrandLogo
                            brandId={b.id}
                            size="sm"
                            className="w-full h-full"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${mono.dotClass}`}
                            />
                            <p className="text-xs font-bold text-white truncate">
                              {b.name}
                            </p>
                          </div>
                          <p className="text-[10px] text-slate-400 truncate mt-0.5">
                            {b.subtitle}
                          </p>
                        </div>
                        {selected && (
                          <Check className="w-4 h-4 text-teal-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="w-8 h-px bg-white/[0.08]" />

          {/* Módulos disponibles */}
          <nav className="w-full space-y-1.5">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectNav(item.id)}
                  className={`relative w-full min-h-[52px] py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    active
                      ? 'bg-white/[0.09] text-white'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-teal-400 shadow-[0_0_12px_rgba(45,212,191,0.9)]" />
                  )}
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 ${
                      active ? 'text-teal-400' : 'text-slate-400'
                    }`}
                  />
                  <span
                    className={`text-[10px] font-semibold leading-none tracking-tight ${
                      active ? 'text-white' : 'text-slate-400'
                    }`}
                  >
                    <span className="nav-short">{item.shortLabel}</span>
                    <span className="nav-long">{item.label}</span>
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* TELEMETRÍA BASE DEL RAIL */}
        <div className="p-2.5 border-t border-white/[0.08] flex flex-col items-center gap-1.5">
          <div
            className="flex items-center justify-center"
            title={isOnline ? 'En línea' : 'Modo local sin conexión'}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isOnline
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
                  : 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]'
              }`}
            />
          </div>
          <span className="app-name">BridgePOS</span>
          <span className="text-[10px] font-mono text-slate-500">v2.5</span>
        </div>
      </aside>

      {/* CONTENIDO PRINCIPAL */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* TELEMETRY HEADER: 44px DARK EN POS/RESTAURANTE • CLEAN LIGHT EN BACK-OFFICE */}
        <header
          className={`app-header no-print flex items-center justify-between gap-2 shrink-0 ${
            isPosTerminal
              ? 'h-11 bg-[#0F141F] border-b border-white/[0.08] text-slate-100 pl-2 sm:pl-4 pr-0'
              : 'h-16 bg-white border-b border-slate-200/80 text-slate-900 px-3 sm:px-6 lg:px-8'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Selector compacto de marca en móvil (< 1024px) */}
            <div className="relative lg:hidden">
              <button
                type="button"
                onClick={() => setMobileBrandDropdownOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl text-xs font-bold transition-colors ${
                  isPosTerminal
                    ? 'bg-white/[0.07] hover:bg-white/[0.12] text-white border border-white/10'
                    : 'bg-slate-900 text-white shadow-xs'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${activeMono.dotClass}`}
                />
                <span className="truncate max-w-[110px] sm:max-w-[170px]">
                  {activeBrand.name}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              </button>

              {mobileBrandDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setMobileBrandDropdownOpen(false)}
                  />
                  <div
                    className={`absolute left-0 mt-2 w-64 rounded-2xl shadow-2xl z-50 p-1.5 space-y-1 border ${
                      isPosTerminal
                        ? 'bg-[#111827]/95 backdrop-blur-xl border-white/15 text-white'
                        : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  >
                    <div
                      className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                        isPosTerminal ? 'text-slate-400' : 'text-slate-400'
                      }`}
                    >
                      Unidad de Negocio
                    </div>
                    {brands.map((b) => {
                      const selected = b.id === activeBrand.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            onSelectBrand(b.id);
                            setMobileBrandDropdownOpen(false);
                          }}
                          className={`w-full min-h-[44px] flex items-center justify-between p-2.5 rounded-xl text-left text-xs font-semibold ${
                            selected
                              ? isPosTerminal
                                ? 'bg-white/[0.14] text-white border border-teal-400/40'
                                : 'bg-slate-900 text-white'
                              : isPosTerminal
                                ? 'hover:bg-white/[0.07] text-slate-200'
                                : 'hover:bg-slate-100 text-slate-800'
                          }`}
                        >
                          <div>
                            <div className="font-bold">{b.name}</div>
                            <div
                              className={`text-[10px] ${
                                selected
                                  ? 'text-slate-300'
                                  : isPosTerminal
                                    ? 'text-slate-400'
                                    : 'text-slate-400'
                              }`}
                            >
                              {b.subtitle}
                            </div>
                          </div>
                          {selected && (
                            <Check className="w-4 h-4 text-teal-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {isPosTerminal ? (
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`hidden lg:inline-block w-2 h-2 rounded-full shrink-0 ${activeMono.dotClass}`}
                />
                <span className="hidden lg:inline text-xs font-bold text-white truncate">
                  {activeBrand.name}
                </span>
                <span className="hidden lg:inline text-slate-600">/</span>
                <h1 className="text-xs sm:text-sm font-bold text-slate-200 tracking-[-0.02em] truncate">
                  {VIEW_TITLES[activeNav]}
                </h1>
              </div>
            ) : (
              <>
                <h1 className="text-sm sm:text-base font-bold text-slate-900 tracking-[-0.02em] truncate">
                  {VIEW_TITLES[activeNav]}
                </h1>
                <span className="hidden lg:inline text-slate-300">•</span>
                <span className="hidden lg:inline text-xs font-medium text-slate-500">
                  {activeBrand.name}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0 h-full">
            {isPosTerminal && (
              <>
                {/* Indicador de Estado de Turno */}
                <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-[11px] font-semibold">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      shiftTelemetry.isOpen
                        ? 'bg-emerald-400 animate-pulse'
                        : 'bg-amber-400'
                    }`}
                  />
                  <span
                    className={
                      shiftTelemetry.isOpen
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }
                  >
                    {shiftTelemetry.label}
                  </span>
                </div>

                {/* Reloj Digital en Vivo + Red */}
                <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#0B0F17] border border-white/[0.08] text-xs font-mono text-slate-200 tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span>{formattedClock}</span>
                  <span className="text-slate-600">|</span>
                  {isOnline ? (
                    <Wifi
                      className="w-3.5 h-3.5 text-emerald-400"
                      aria-label="En línea"
                    />
                  ) : (
                    <WifiOff
                      className="w-3.5 h-3.5 text-amber-400"
                      aria-label="Modo local"
                    />
                  )}
                </div>
              </>
            )}

            {/* SELECTOR DE OPERADOR / ROL ACTIVO (PIN) */}
            <div className="relative h-full flex items-center">
              <button
                type="button"
                onClick={() => setUserDropdownOpen((prev) => !prev)}
                className={
                  isPosTerminal
                    ? 'inline-flex items-center gap-2 min-h-[44px] h-full px-3 sm:px-4 border-l border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-xs transition-colors cursor-pointer'
                    : 'inline-flex items-center gap-1.5 sm:gap-2 min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 text-xs transition-all cursor-pointer'
                }
              >
                <UserCheck
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isPosTerminal ? 'text-teal-400' : 'text-slate-700'
                  }`}
                />
                <span
                  className={`font-semibold truncate max-w-[90px] sm:max-w-none ${
                    isPosTerminal ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {activeUser.name}
                </span>
                <span
                  className={`px-1.5 sm:px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                    isPosTerminal
                      ? DARK_ROLE_BADGE_STYLES[activeUser.role]
                      : ROLE_BADGE_STYLES[activeUser.role]
                  }`}
                >
                  {activeUser.role}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {userDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setUserDropdownOpen(false)}
                  />
                  <div
                    className={`absolute right-2 top-full mt-1.5 w-64 rounded-2xl shadow-2xl z-50 p-1.5 space-y-1 border ${
                      isPosTerminal
                        ? 'bg-[#111827]/95 backdrop-blur-xl border-white/15 text-white'
                        : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  >
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                      <span>Cambiar Operador (PIN)</span>
                      <Shield className="w-3 h-3" />
                    </div>
                    {staffUsers
                      .filter((u) => u.active)
                      .map((u) => {
                        const isSelected = u.id === activeUser.id;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => handleRequestSelectUser(u)}
                            className={`w-full min-h-[44px] flex items-center justify-between p-2 rounded-xl text-left text-xs transition-all ${
                              isSelected
                                ? isPosTerminal
                                  ? 'bg-white/[0.14] border border-teal-400/40 text-white'
                                  : 'bg-slate-900 text-white'
                                : isPosTerminal
                                  ? 'hover:bg-white/[0.07] text-slate-200 border border-transparent'
                                  : 'hover:bg-slate-100 text-slate-800 border border-transparent'
                            }`}
                          >
                            <div>
                              <div className="font-semibold flex items-center gap-1.5">
                                <span>{u.name}</span>
                                {u.pin && (
                                  <KeyRound className="w-3 h-3 opacity-60" />
                                )}
                              </div>
                              <div
                                className={`text-[10px] ${
                                  isSelected
                                    ? 'text-slate-300'
                                    : 'text-slate-400'
                                }`}
                              >
                                Rol: {u.role}
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                isSelected
                                  ? 'bg-white/15 text-white border-white/20'
                                  : isPosTerminal
                                    ? DARK_ROLE_BADGE_STYLES[u.role]
                                    : ROLE_BADGE_STYLES[u.role]
                              }`}
                            >
                              {u.role}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </>
              )}
            </div>

            {!isPosTerminal && (
              <div className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs font-medium text-slate-700">
                <Phone className="w-3.5 h-3.5 text-teal-600" />
                <span className="font-mono">{activeBrand.phone}</span>
              </div>
            )}
          </div>
        </header>

        {/* WORKSPACE PRINCIPAL */}
        <main
          className={`flex-1 w-full ${
            isPosTerminal
              ? 'flex flex-col min-h-0 lg:overflow-hidden pb-16 lg:pb-0'
              : activeNav === 'SERVICES'
                ? 'mx-auto max-w-[1600px] px-3 sm:px-5 lg:px-6 py-4 sm:py-5 pb-24 lg:pb-8'
                : 'mx-auto max-w-7xl p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8'
          }`}
        >
          {children}
        </main>
      </div>

      {/* BOTTOM HARDWARE DOCK EN MÓVIL (< 1024px) */}
      <nav className="no-print fixed bottom-0 inset-x-0 z-40 bg-[#0B0F17] border-t border-white/[0.08] flex items-center justify-around py-1.5 px-1.5 shadow-2xl lg:hidden">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectNav(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 rounded-xl text-[10px] font-bold transition-all min-w-[58px] min-h-[46px] ${
                active
                  ? 'bg-white/[0.1] text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {active && (
                <span className="absolute top-0 inset-x-3 h-[2px] rounded-b-full bg-teal-400" />
              )}
              <Icon
                className={`w-4 h-4 ${
                  active ? 'text-teal-400' : 'text-slate-400'
                }`}
              />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* MODAL NUMÉRICO RÁPIDO DE VALIDACIÓN DE PIN DE OPERADOR */}
      {pendingUserForPin && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xs w-full overflow-hidden text-slate-900">
            <div className="p-4 bg-[#0F141F] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-teal-400" />
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider">
                    Validar PIN de Acceso
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    {pendingUserForPin.name} ({pendingUserForPin.role})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingUserForPin(null);
                  setPinInput('');
                  setPinError(null);
                }}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePinSubmit} className="p-5 space-y-4">
              <div>
                <input
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => {
                    setPinError(null);
                    const val = e.target.value.replace(/\D/g, '');
                    setPinInput(val);
                    if (val === pendingUserForPin.pin) {
                      void activateUserSession(pendingUserForPin);
                    }
                  }}
                  placeholder="••••"
                  className="w-full text-center text-2xl tracking-[0.5em] font-mono font-bold py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:border-slate-900"
                />
                {pinError && (
                  <p className="text-[11px] text-rose-600 font-semibold text-center mt-1.5">
                    {pinError}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => handlePinDigit(digit)}
                    className="min-h-[48px] py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 active:bg-slate-900 active:text-white font-mono text-base font-bold text-slate-900 transition-colors border border-slate-200 border-b-2"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPinInput('');
                    setPinError(null);
                  }}
                  className="min-h-[48px] py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold border border-rose-200 border-b-2 transition-colors"
                >
                  Borrar
                </button>
                <button
                  type="button"
                  onClick={() => handlePinDigit('0')}
                  className="min-h-[48px] py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 active:bg-slate-900 active:text-white font-mono text-base font-bold text-slate-900 transition-colors border border-slate-200 border-b-2"
                >
                  0
                </button>
                <button
                  type="submit"
                  className="min-h-[48px] py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition-colors"
                >
                  Entrar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
