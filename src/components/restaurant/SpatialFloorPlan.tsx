import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Clock,
  Eye,
  EyeOff,
  LayoutGrid,
  Link2,
  List,
  Plus,
  Power,
  PowerOff,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { type RestaurantTableAccount, type RestaurantZone } from '../../db/db';
import { calculateInvoiceTotals, roundCurrency } from '../../services/fiscalService';

interface SpatialFloorPlanProps {
  tables: RestaurantTableAccount[];
  selectedZone: 'ALL' | RestaurantZone;
  onSelectZone: (zone: 'ALL' | RestaurantZone) => void;
  selectedTableId: string;
  nowTick: number;
  initialFloorMode?: 'NORMAL' | 'COMBINE' | 'DISABLE';
  initialCombineSelection?: string[];
  onClearInitialMode?: () => void;
  onSelectTable: (table: RestaurantTableAccount) => void;
  onCombineTables: (tableIds: string[]) => Promise<void> | void;
  onSeparateCombinedTables: (hostTableId: string) => Promise<void> | void;
  onToggleTableDisabled: (table: RestaurantTableAccount) => Promise<void> | void;
  onQuickTakeout: () => void;
  onOpenCashShift: () => void;
  onOpenNewTable: () => void;
}

const ZONE_META: Record<
  RestaurantZone,
  { bayTitle: string; shortLabel: string; code: string }
> = {
  SALON: {
    bayTitle: 'SALÓN PRINCIPAL',
    shortLabel: 'Salón',
    code: 'Z-01',
  },
  TERRAZA: {
    bayTitle: 'TERRAZA',
    shortLabel: 'Terraza',
    code: 'Z-02',
  },
  VIP: {
    bayTitle: 'VIP',
    shortLabel: 'VIP',
    code: 'Z-03',
  },
  EVENTOS: {
    bayTitle: 'BARRA & EVENTOS',
    shortLabel: 'Eventos',
    code: 'Z-04',
  },
};

const ZONE_ORDER: RestaurantZone[] = ['SALON', 'TERRAZA', 'VIP', 'EVENTOS'];

function formatMoney(value: number): string {
  return `RD$ ${value.toLocaleString('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getWaiterInitials(waiterName: string): string {
  const parts = (waiterName || 'MS').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function computeTableTotal(table: RestaurantTableAccount): number {
  if (table.status === 'LIBRE' && table.items.length === 0) return 0;
  const effItems = table.items.map((i) =>
    i.isCourtesy ? { ...i, unitPrice: 0, discount: 0, extras: [] } : i
  );
  const rawGross = effItems.reduce((acc, item) => {
    const extrasSum = (item.extras || []).reduce((s, e) => s + e.price, 0);
    return acc + roundCurrency(item.quantity * (item.unitPrice + extrasSum));
  }, 0);
  const discVal = table.discountValue ?? 0;
  const globalDiscount =
    discVal <= 0
      ? 0
      : (table.discountType ?? 'PERCENT') === 'PERCENT'
        ? roundCurrency(rawGross * (Math.min(100, discVal) / 100))
        : Math.min(rawGross, roundCurrency(discVal));

  return calculateInvoiceTotals(effItems, {
    isFiscal: !table.exemptItbis,
    includeLegalTip: table.includeLegalTip,
    depositPercentage: 100,
    globalDiscount,
  }).totalAmount;
}

function getSeatStateClass(
  seatIndex: number,
  table: RestaurantTableAccount
): string {
  if (table.status === 'INACTIVA') {
    return 'bg-slate-900 border border-slate-800';
  }
  if (table.combinedWithTableId) {
    return 'bg-teal-500/45 border border-teal-300/45';
  }
  if (table.status === 'LIBRE') {
    return 'bg-[#1D273B] border border-white/10';
  }
  const activeSeats = Math.max(1, table.guests || 0);
  if (seatIndex < activeSeats) {
    return table.status === 'PRE_CUENTA'
      ? 'bg-sky-400 border border-sky-200/70 shadow-[0_0_8px_rgba(56,189,248,0.55)]'
      : 'bg-amber-400 border border-amber-200/70 shadow-[0_0_8px_rgba(251,191,36,0.55)]';
  }
  return table.status === 'PRE_CUENTA'
    ? 'bg-sky-950/70 border border-sky-400/25'
    : 'bg-amber-950/70 border border-amber-500/25';
}

export const SpatialFloorPlan: React.FC<SpatialFloorPlanProps> = ({
  tables,
  selectedZone,
  onSelectZone,
  selectedTableId,
  nowTick,
  initialFloorMode = 'NORMAL',
  initialCombineSelection = [],
  onClearInitialMode,
  onSelectTable,
  onCombineTables,
  onSeparateCombinedTables,
  onToggleTableDisabled,
  onQuickTakeout,
  onOpenCashShift,
  onOpenNewTable,
}) => {
  const [floorView, setFloorView] = useState<'PLANO' | 'LISTA'>('PLANO');
  const [floorMode, setFloorMode] = useState<'NORMAL' | 'COMBINE' | 'DISABLE'>(
    initialFloorMode
  );
  const [combineSelectedIds, setCombineSelectedIds] = useState<string[]>(
    initialCombineSelection
  );
  const [showInactive, setShowInactive] = useState<boolean>(true);

  useEffect(() => {
    setFloorMode(initialFloorMode);
    setCombineSelectedIds(initialCombineSelection);
  }, [initialFloorMode, initialCombineSelection]);

  const exitFloorMode = () => {
    setFloorMode('NORMAL');
    setCombineSelectedIds([]);
    onClearInitialMode?.();
  };

  const zoneCounts = useMemo(() => {
    return {
      ALL: tables.length,
      SALON: tables.filter((t) => t.zone === 'SALON').length,
      TERRAZA: tables.filter((t) => t.zone === 'TERRAZA').length,
      VIP: tables.filter((t) => t.zone === 'VIP').length,
      EVENTOS: tables.filter((t) => t.zone === 'EVENTOS').length,
    };
  }, [tables]);

  const filteredTables = useMemo(() => {
    return tables.filter((t) => {
      if (selectedZone !== 'ALL' && t.zone !== selectedZone) return false;
      if (t.status === 'INACTIVA' && !showInactive && floorMode !== 'DISABLE') {
        return false;
      }
      return true;
    });
  }, [tables, selectedZone, showInactive, floorMode]);

  const floorMetrics = useMemo(() => {
    let free = 0;
    let occupied = 0;
    let preCheck = 0;
    let inactive = 0;
    let activeTotal = 0;

    for (const t of tables) {
      if (t.status === 'INACTIVA') {
        inactive += 1;
        continue;
      }
      if (t.combinedWithTableId) {
        continue;
      }
      if (t.status === 'LIBRE') {
        free += 1;
      } else {
        if (t.status === 'PRE_CUENTA') preCheck += 1;
        else occupied += 1;
        activeTotal = roundCurrency(activeTotal + computeTableTotal(t));
      }
    }
    return { free, occupied, preCheck, inactive, activeTotal };
  }, [tables]);

  const combineSelectedTables = useMemo(() => {
    return combineSelectedIds
      .map((id) => tables.find((t) => t.id === id))
      .filter((t): t is RestaurantTableAccount => Boolean(t));
  }, [combineSelectedIds, tables]);

  const combineTotalCapacity = useMemo(() => {
    return combineSelectedTables.reduce((sum, t) => sum + t.capacity, 0);
  }, [combineSelectedTables]);

  const isTableEligibleForCombine = (table: RestaurantTableAccount): boolean => {
    if (table.status === 'INACTIVA') return false;
    if (table.combinedWithTableId) return false;
    if (combineSelectedIds.includes(table.id)) return true;
    if (combineSelectedIds.length > 0 && (table.paidShares ?? 0) > 0) {
      return false;
    }
    return true;
  };

  const handleTableClick = (table: RestaurantTableAccount) => {
    if (floorMode === 'COMBINE') {
      if (!isTableEligibleForCombine(table)) return;
      setCombineSelectedIds((prev) =>
        prev.includes(table.id)
          ? prev.filter((id) => id !== table.id)
          : [...prev, table.id]
      );
      return;
    }
    if (floorMode === 'DISABLE') {
      void onToggleTableDisabled(table);
      return;
    }
    onSelectTable(table);
  };

  const handleConfirmCombine = async () => {
    if (combineSelectedIds.length < 2) return;
    await onCombineTables(combineSelectedIds);
    exitFloorMode();
  };

  const visibleZoneBays = useMemo(() => {
    return ZONE_ORDER.filter((zone) => {
      if (selectedZone !== 'ALL' && selectedZone !== zone) return false;
      return filteredTables.some((t) => t.zone === zone);
    });
  }, [filteredTables, selectedZone]);

  const renderSpatialTable = (table: RestaurantTableAccount) => {
    const isSelected = table.id === selectedTableId;
    const isInactive = table.status === 'INACTIVA';
    const hostTable = table.combinedWithTableId
      ? tables.find((t) => t.id === table.combinedWithTableId)
      : undefined;
    const combinedNames = (table.combinedTableIds ?? [])
      .map((id) => tables.find((t) => t.id === id)?.name)
      .filter((n): n is string => Boolean(n));

    const combineIndex = combineSelectedIds.indexOf(table.id);
    const isCombinePicked = floorMode === 'COMBINE' && combineIndex >= 0;
    const isCombineIneligible =
      floorMode === 'COMBINE' && !isTableEligibleForCombine(table);
    const isDisableIneligible =
      floorMode === 'DISABLE' &&
      !isInactive &&
      (table.status !== 'LIBRE' ||
        table.items.length > 0 ||
        Boolean(table.combinedWithTableId) ||
        combinedNames.length > 0);

    const total = computeTableTotal(table);
    const unsentCount = table.items.reduce(
      (acc, i) => acc + Math.max(0, i.quantity - (i.sentQuantity || 0)),
      0
    );
    const elapsedMinutes =
      table.status !== 'LIBRE' && !isInactive && table.openedAt
        ? Math.max(
            1,
            Math.floor((nowTick - new Date(table.openedAt).getTime()) / 60000)
          )
        : 0;

    const isBar =
      table.zone === 'EVENTOS' || table.name.toLowerCase().includes('barra');
    const isVipBanquet = !isBar && (table.baseCapacity ?? table.capacity) >= 8;
    const isSixTop =
      !isBar && !isVipBanquet && (table.baseCapacity ?? table.capacity) === 6;

    const surfaceStyle = isInactive
      ? 'bg-[#0F141E]/80 border border-dashed border-slate-700 text-slate-400 opacity-75 hover:opacity-100 hover:border-teal-400/50'
      : hostTable
        ? 'bg-teal-950/25 border border-dashed border-teal-400/55 text-teal-50 hover:bg-teal-950/40'
        : table.status === 'LIBRE'
          ? 'free bg-[#161E2E] border border-white/[0.09] hover:border-emerald-400/50 hover:ring-2 hover:ring-emerald-400/75 text-slate-100'
          : table.status === 'OCUPADA'
            ? 'occupied bg-[#261C11] ring-2 ring-amber-500/80 border border-amber-400/25 hover:bg-[#2E2215] text-amber-50 shadow-[0_8px_24px_-6px_rgba(245,158,11,0.18)]'
            : 'billing bg-[#0E2231] ring-2 ring-sky-400/80 border border-sky-400/25 hover:bg-[#122B3E] text-sky-50 shadow-[0_8px_24px_-6px_rgba(56,189,248,0.18)]';

    const modeRing = isCombinePicked
      ? 'ring-2 ring-teal-400 ring-offset-2 ring-offset-[#0D121B]'
      : isCombineIneligible || isDisableIneligible
        ? 'opacity-40 cursor-not-allowed'
        : isSelected && floorMode === 'NORMAL'
          ? 'ring-offset-2 ring-offset-[#0D121B]'
          : '';

    // Shape wrapper + seat geometry
    const renderTabletopBody = () => (
      <div className="w-full h-full flex flex-col justify-between gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3
                className={`text-sm sm:text-[15px] font-extrabold tracking-tight leading-tight ${
                  isInactive ? 'text-slate-400 line-through decoration-slate-600' : 'text-white'
                }`}
              >
                {table.name}
              </h3>
              {(table.zone === 'VIP' ||
                (table.baseCapacity ?? table.capacity) >= 8) && (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-400/40">
                  VIP
                </span>
              )}
              {combinedNames.length > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-500/20 text-teal-200 border border-teal-400/40">
                  <Link2 className="w-2.5 h-2.5" />+ {combinedNames.join(', ')}
                </span>
              )}
            </div>
          </div>

          {isCombinePicked ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-teal-400 text-slate-950 shrink-0 tabular-nums">
              {combineIndex === 0 ? '1 · Principal' : `${combineIndex + 1}`}
            </span>
          ) : isInactive ? (
            <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider bg-slate-800 text-slate-300 border border-slate-700 shrink-0">
              INACTIVA
            </span>
          ) : hostTable ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-teal-500/20 text-teal-200 border border-teal-400/40 shrink-0">
              <Link2 className="w-2.5 h-2.5" />
              Unida a {hostTable.name}
            </span>
          ) : table.status === 'PRE_CUENTA' ? (
            <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider bg-sky-400/20 text-sky-300 border border-sky-400/40 shrink-0">
              PRE-CUENTA
            </span>
          ) : table.status === 'OCUPADA' ? (
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums shrink-0 ${
                elapsedMinutes >= 45
                  ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                  : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
              }`}
            >
              <Clock className="w-2.5 h-2.5" />
              {elapsedMinutes}m
            </span>
          ) : null}
        </div>

        {isInactive ? (
          <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-[11px] text-slate-500">
            <span className="truncate">
              {table.disabledReason || 'Fuera de servicio'}
            </span>
            <span className="text-[10px] font-bold text-teal-400 shrink-0">
              {floorMode === 'DISABLE' ? 'Tocar para reactivar' : 'Offline'}
            </span>
          </div>
        ) : hostTable ? (
          <div className="flex items-center justify-between pt-2 border-t border-teal-400/20 text-[11px] text-teal-200/80">
            <span className="font-medium">Cuenta combinada activa</span>
            <span className="text-[10px] font-bold text-teal-300 shrink-0">
              Abre {hostTable.name}
            </span>
          </div>
        ) : table.status === 'LIBRE' ? (
          <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
              <Users className="w-3.5 h-3.5 text-slate-500" />
              {table.capacity} sillas
            </span>
            <span
              className={`w-2 h-2 rounded-full ${
                floorMode === 'DISABLE' ? 'bg-amber-400' : 'bg-emerald-400/80'
              }`}
            />
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1.5 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-6 h-6 rounded-full bg-white/[0.1] border border-white/15 flex items-center justify-center font-mono text-[10px] font-extrabold text-white shrink-0">
                  {getWaiterInitials(table.waiterName)}
                </span>
                <span className="font-mono font-bold text-slate-300 tabular-nums">
                  {table.guests}/{table.capacity}
                </span>
                {table.orderType && table.orderType !== 'SALON' && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-extrabold text-[9px] uppercase">
                    {table.orderType === 'PARA_LLEVAR' ? 'LLEVAR' : 'DELIV'}
                  </span>
                )}
              </div>

              {unsentCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-extrabold tabular-nums shrink-0">
                  {unsentCount} sin enviar
                </span>
              )}
            </div>

            <div className="pt-1.5 border-t border-white/[0.08] flex items-baseline justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                {(table.paidShares ?? 0) > 0
                  ? `Split ${table.paidShares}/${table.totalShares || table.splitWays}`
                  : table.status === 'PRE_CUENTA'
                    ? 'Por cobrar'
                    : 'Cuenta'}
              </span>
              <span className="text-base font-mono font-extrabold text-white tabular-nums">
                {formatMoney(total)}
              </span>
            </div>
          </div>
        )}
      </div>
    );

    // 1. BARRA / EVENTOS: Counter bar con taburetes en el borde frontal
    if (isBar) {
      const stoolCount = Math.max(4, Math.min(8, table.capacity));
      return (
        <div
          key={table.id}
          className="col-span-1 sm:col-span-2 flex flex-col items-stretch pt-1 pb-3"
        >
          <button
            type="button"
            onClick={() => handleTableClick(table)}
            disabled={isCombineIneligible}
            className={`relative w-full min-h-[122px] p-4 rounded-xl text-left transition-all active:scale-[0.98] cursor-pointer ${surfaceStyle} ${modeRing}`}
          >
            {renderTabletopBody()}
          </button>
          <div className="flex items-center justify-around px-6 -mt-1.5 pointer-events-none">
            {Array.from({ length: stoolCount }).map((_, idx) => (
              <span
                key={idx}
                className={`w-5 h-3 rounded-b-full transition-colors ${getSeatStateClass(
                  idx,
                  table
                )}`}
              />
            ))}
          </div>
        </div>
      );
    }

    // 2. VIP / BANQUETE (capacity >= 8): Mesa ovalada ejecutiva con 8–10 sillas
    if (isVipBanquet) {
      const sideSeats = (table.baseCapacity ?? table.capacity) >= 10 ? 4 : 3;
      const totalPerimeterSeats = sideSeats * 2 + 2;
      return (
        <div
          key={table.id}
          className="col-span-1 sm:col-span-2 relative px-4 py-3.5"
        >
          {/* Sillas superiores */}
          <div className="flex items-center justify-around px-10 mb-1 pointer-events-none">
            {Array.from({ length: sideSeats }).map((_, idx) => (
              <span
                key={`t-${idx}`}
                className={`w-7 h-2.5 rounded-t-full transition-colors ${getSeatStateClass(
                  idx,
                  table
                )}`}
              />
            ))}
          </div>

          <div className="relative flex items-center">
            {/* Silla cabecera izquierda */}
            <span
              className={`w-2.5 h-8 rounded-l-full mr-1 shrink-0 transition-colors pointer-events-none ${getSeatStateClass(
                totalPerimeterSeats - 2,
                table
              )}`}
            />
            <button
              type="button"
              onClick={() => handleTableClick(table)}
              disabled={isCombineIneligible}
              className={`flex-1 min-h-[126px] px-5 py-4 rounded-[36px] text-left transition-all active:scale-[0.98] cursor-pointer ${surfaceStyle} ${modeRing}`}
            >
              {renderTabletopBody()}
            </button>
            {/* Silla cabecera derecha */}
            <span
              className={`w-2.5 h-8 rounded-r-full ml-1 shrink-0 transition-colors pointer-events-none ${getSeatStateClass(
                totalPerimeterSeats - 1,
                table
              )}`}
            />
          </div>

          {/* Sillas inferiores */}
          <div className="flex items-center justify-around px-10 mt-1 pointer-events-none">
            {Array.from({ length: sideSeats }).map((_, idx) => (
              <span
                key={`b-${idx}`}
                className={`w-7 h-2.5 rounded-b-full transition-colors ${getSeatStateClass(
                  sideSeats + idx,
                  table
                )}`}
              />
            ))}
          </div>
        </div>
      );
    }

    // 3. MESA DE 6 (capacity === 6): Rectangular ancha con 3 sillas arriba y 3 abajo
    if (isSixTop) {
      return (
        <div key={table.id} className="col-span-1 sm:col-span-2 relative py-3.5 px-1">
          <div className="flex items-center justify-around px-8 mb-1 pointer-events-none">
            {[0, 1, 2].map((idx) => (
              <span
                key={`t-${idx}`}
                className={`w-7 h-2.5 rounded-t-full transition-colors ${getSeatStateClass(
                  idx,
                  table
                )}`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleTableClick(table)}
            disabled={isCombineIneligible}
            className={`w-full min-h-[124px] p-4 rounded-2xl text-left transition-all active:scale-[0.98] cursor-pointer ${surfaceStyle} ${modeRing}`}
          >
            {renderTabletopBody()}
          </button>

          <div className="flex items-center justify-around px-8 mt-1 pointer-events-none">
            {[3, 4, 5].map((idx) => (
              <span
                key={`b-${idx}`}
                className={`w-7 h-2.5 rounded-b-full transition-colors ${getSeatStateClass(
                  idx,
                  table
                )}`}
              />
            ))}
          </div>
        </div>
      );
    }

    // 4. MESA ESTÁNDAR (capacity <= 4): Cuadrada redondeada con 4 arcos perimetrales
    return (
      <div key={table.id} className="relative p-3.5">
        {/* Arco superior */}
        <span
          className={`absolute top-1 left-1/2 -translate-x-1/2 w-8 h-2.5 rounded-t-full pointer-events-none transition-colors ${getSeatStateClass(
            0,
            table
          )}`}
        />
        {/* Arco derecho */}
        <span
          className={`absolute right-1 top-1/2 -translate-y-1/2 w-2.5 h-8 rounded-r-full pointer-events-none transition-colors ${getSeatStateClass(
            1,
            table
          )}`}
        />
        {/* Arco inferior */}
        <span
          className={`absolute bottom-1 left-1/2 -translate-x-1/2 w-8 h-2.5 rounded-b-full pointer-events-none transition-colors ${getSeatStateClass(
            2,
            table
          )}`}
        />
        {/* Arco izquierdo */}
        <span
          className={`absolute left-1 top-1/2 -translate-y-1/2 w-2.5 h-8 rounded-l-full pointer-events-none transition-colors ${getSeatStateClass(
            3,
            table
          )}`}
        />

        <button
          type="button"
          onClick={() => handleTableClick(table)}
          disabled={isCombineIneligible}
          className={`w-full min-h-[132px] p-3.5 rounded-2xl text-left transition-all active:scale-[0.98] cursor-pointer ${surfaceStyle} ${modeRing}`}
        >
          {renderTabletopBody()}
        </button>
      </div>
    );
  };

  return (
    <div className="floor lg:flex-1 lg:min-h-0 flex flex-col bg-[#0D121B] text-slate-100 lg:overflow-hidden">
      {/* 56px TOP COMMAND BAR */}
      <div className="shrink-0 min-h-[56px] bg-[#111827]/90 backdrop-blur-md border-b border-white/[0.08] px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Zone Filter Pills con conteo en vivo */}
          <div className="flex items-center gap-1 overflow-x-auto bg-[#0B0F17] p-1 rounded-xl border border-white/[0.08]">
            {(['ALL', 'SALON', 'TERRAZA', 'VIP', 'EVENTOS'] as const).map(
              (zone) => {
                const active = selectedZone === zone;
                const label =
                  zone === 'ALL' ? 'Todas' : ZONE_META[zone].shortLabel;
                return (
                  <button
                    key={zone}
                    type="button"
                    onClick={() => onSelectZone(zone)}
                    className={`min-h-[44px] px-3 rounded-lg text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] tabular-nums ${
                        active
                          ? 'bg-slate-900/10 text-slate-900'
                          : 'bg-white/[0.06] text-slate-400'
                      }`}
                    >
                      {zoneCounts[zone]}
                    </span>
                  </button>
                );
              }
            )}
          </div>

          {/* Toggle Plano Espacial vs Lista Operativa */}
          <div className="flex items-center gap-1 bg-[#0B0F17] p-1 rounded-xl border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setFloorView('PLANO')}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                floorView === 'PLANO'
                  ? 'bg-teal-500 text-slate-950 shadow-xs'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Plano</span>
            </button>
            <button
              type="button"
              onClick={() => setFloorView('LISTA')}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                floorView === 'LISTA'
                  ? 'bg-teal-500 text-slate-950 shadow-xs'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Lista</span>
            </button>
          </div>
        </div>

        {/* Resumen en vivo del Salón + Acciones Táctiles */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden md:flex items-center gap-2.5 px-3 min-h-[44px] rounded-xl bg-[#0B0F17] border border-white/[0.08] text-xs font-semibold tabular-nums">
            <span className="flex items-center gap-1.5 text-emerald-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span className="hidden xl:inline">Libres:</span> {floorMetrics.free}
            </span>
            <span className="flex items-center gap-1.5 text-amber-300">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span className="hidden xl:inline">Ocupadas:</span> {floorMetrics.occupied}
            </span>
            <span className="flex items-center gap-1.5 text-sky-300">
              <span className="w-2 h-2 rounded-full bg-sky-400" />
              <span className="hidden xl:inline">Pre-Cuenta:</span> {floorMetrics.preCheck}
            </span>
            {floorMetrics.inactive > 0 && (
              <button
                type="button"
                onClick={() => setShowInactive((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 text-[11px] font-bold transition-colors cursor-pointer"
                title={showInactive ? 'Ocultar mesas inactivas' : 'Mostrar mesas inactivas'}
              >
                {showInactive ? (
                  <Eye className="w-3 h-3 text-slate-400" />
                ) : (
                  <EyeOff className="w-3 h-3 text-amber-400" />
                )}
                <span>Inactivas: {floorMetrics.inactive}</span>
              </button>
            )}
            <span className="text-slate-600">|</span>
            <span className="font-mono font-extrabold text-white">
              {formatMoney(floorMetrics.activeTotal)}
            </span>
          </div>

          <button
            type="button"
            onClick={onQuickTakeout}
            className="min-h-[48px] px-4 rounded-xl text-xs font-extrabold bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 shadow-sm transition-all inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>+ Para Llevar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (floorMode === 'COMBINE') {
                exitFloorMode();
              } else {
                setFloorMode('COMBINE');
                setCombineSelectedIds([]);
              }
            }}
            className={`min-h-[48px] px-3.5 rounded-xl text-xs font-bold border transition-all inline-flex items-center gap-1.5 cursor-pointer ${
              floorMode === 'COMBINE'
                ? 'bg-teal-500 text-slate-950 border-teal-400 shadow-sm'
                : 'bg-white/[0.07] hover:bg-white/[0.12] border-white/12 text-slate-100'
            }`}
          >
            <Link2 className="w-4 h-4" />
            <span>Combinar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (floorMode === 'DISABLE') {
                exitFloorMode();
              } else {
                setCombineSelectedIds([]);
                setFloorMode('DISABLE');
              }
            }}
            className={`min-h-[48px] px-3.5 rounded-xl text-xs font-bold border transition-all inline-flex items-center gap-1.5 cursor-pointer ${
              floorMode === 'DISABLE'
                ? 'bg-slate-200 text-slate-950 border-white shadow-sm'
                : 'bg-white/[0.07] hover:bg-white/[0.12] border-white/12 text-slate-100'
            }`}
          >
            <PowerOff className="w-4 h-4" />
            <span>Desactivar</span>
          </button>

          <button
            type="button"
            onClick={onOpenCashShift}
            className="min-h-[48px] px-3.5 rounded-xl text-xs font-bold bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-slate-100 transition-all inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Calculator className="w-4 h-4 text-teal-400" />
            <span>Corte X/Z</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewTable}
            className="min-h-[48px] px-3.5 rounded-xl text-xs font-bold border border-white/20 hover:border-white/40 hover:bg-white/[0.05] text-slate-200 transition-all inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-amber-400" />
            <span>+ Mesa</span>
          </button>
        </div>
      </div>

      {/* BANNER CONTEXTUAL DE MODO COMBINAR O DESACTIVAR */}
      {floorMode === 'COMBINE' && (
        <div className="shrink-0 bg-teal-950/90 border-b border-teal-400/30 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-teal-200">
              <Link2 className="w-4 h-4 text-teal-400" />
              Toca 2 o más mesas para combinarlas (1.ª = mesa principal):
            </span>
            {combineSelectedTables.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {combineSelectedTables.map((t, idx) => (
                  <span
                    key={t.id}
                    className="px-2 py-0.5 rounded-lg bg-teal-500/20 border border-teal-400/40 text-teal-100 font-bold text-[11px]"
                  >
                    {idx === 0 ? `${t.name} (Principal)` : t.name}
                  </span>
                ))}
                <span className="font-mono text-[11px] font-bold text-teal-300 tabular-nums ml-1">
                  Capacidad total: {combineTotalCapacity} sillas
                </span>
              </div>
            ) : (
              <span className="text-teal-300/70">Ninguna seleccionada</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={exitFloorMode}
              className="min-h-[44px] px-3.5 rounded-xl border border-white/20 text-xs font-bold text-slate-200 hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancelar</span>
            </button>
            <button
              type="button"
              disabled={combineSelectedIds.length < 2}
              onClick={() => void handleConfirmCombine()}
              className="min-h-[48px] px-4 rounded-xl bg-teal-400 hover:bg-teal-300 text-slate-950 text-xs font-extrabold disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Link2 className="w-4 h-4" />
              <span>
                Confirmar Combinación ({combineSelectedIds.length})
              </span>
            </button>
          </div>
        </div>
      )}

      {floorMode === 'DISABLE' && (
        <div className="shrink-0 bg-slate-900 border-b border-amber-400/30 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-200">
            <Power className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Toca una mesa <strong>LIBRE</strong> para desactivarla sin
              borrarla, o toca una <strong>INACTIVA</strong> para reactivarla.
            </span>
          </div>
          <button
            type="button"
            onClick={exitFloorMode}
            className="min-h-[44px] px-4 rounded-xl bg-white text-slate-950 text-xs font-extrabold hover:bg-slate-200 cursor-pointer"
          >
            Finalizar
          </button>
        </div>
      )}

      {/* LIENZO ARQUITECTÓNICO DEL SALÓN (CON RETÍCULA DE 24px) */}
      <div
        className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5"
        style={{
          backgroundImage:
            'radial-gradient(rgba(148,163,184,0.12) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        {floorView === 'PLANO' ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 pb-6">
            {visibleZoneBays.map((zone) => {
              const bayTables = filteredTables.filter((t) => t.zone === zone);
              const meta = ZONE_META[zone];
              const bayOccupied = bayTables.filter(
                (t) =>
                  t.status !== 'LIBRE' &&
                  t.status !== 'INACTIVA' &&
                  !t.combinedWithTableId
              ).length;

              return (
                <section
                  key={zone}
                  className="zone rounded-2xl border border-white/[0.08] bg-[#111827]/55 backdrop-blur-xs p-3.5 sm:p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] font-bold text-slate-400">
                        {meta.code}
                      </span>
                      <h2 className="text-xs font-extrabold tracking-[0.14em] text-slate-200">
                        {meta.bayTitle}
                      </h2>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {bayOccupied}/{bayTables.length} activas
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3 gap-2.5 items-start">
                    {bayTables.map((t) => renderSpatialTable(t))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          /* VISTA OPERATIVA DE LISTA */
          <div className="max-w-6xl mx-auto rounded-2xl border border-white/[0.09] bg-[#111827]/90 overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200">
                Vista Operativa de Mesas ({filteredTables.length})
              </span>
              <span className="font-mono text-emerald-300 font-bold tabular-nums">
                Activo: {formatMoney(floorMetrics.activeTotal)}
              </span>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {filteredTables.map((table) => {
                const isInactive = table.status === 'INACTIVA';
                const hostTable = table.combinedWithTableId
                  ? tables.find((t) => t.id === table.combinedWithTableId)
                  : undefined;
                const combinedNames = (table.combinedTableIds ?? [])
                  .map((id) => tables.find((t) => t.id === id)?.name)
                  .filter((n): n is string => Boolean(n));
                const total = computeTableTotal(table);
                const unsent = table.items.reduce(
                  (acc, i) =>
                    acc + Math.max(0, i.quantity - (i.sentQuantity || 0)),
                  0
                );
                const elapsed =
                  table.status !== 'LIBRE' && !isInactive && table.openedAt
                    ? Math.max(
                        1,
                        Math.floor(
                          (nowTick - new Date(table.openedAt).getTime()) / 60000
                        )
                      )
                    : 0;
                const combineIdx = combineSelectedIds.indexOf(table.id);
                const combineIneligible =
                  floorMode === 'COMBINE' && !isTableEligibleForCombine(table);

                return (
                  <div
                    key={table.id}
                    className={`flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-white/[0.04] transition-colors ${
                      combineIdx >= 0 ? 'bg-teal-950/35' : ''
                    } ${combineIneligible ? 'opacity-45' : ''}`}
                  >
                    <button
                      type="button"
                      disabled={combineIneligible}
                      onClick={() => handleTableClick(table)}
                      className="flex-1 min-h-[52px] flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer disabled:cursor-not-allowed"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            isInactive
                              ? 'bg-slate-600'
                              : hostTable
                                ? 'bg-teal-400'
                                : table.status === 'LIBRE'
                                  ? 'bg-emerald-400'
                                  : table.status === 'PRE_CUENTA'
                                    ? 'bg-sky-400'
                                    : 'bg-amber-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm font-bold ${
                                isInactive
                                  ? 'text-slate-400 line-through'
                                  : 'text-white'
                              }`}
                            >
                              {table.name}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono text-slate-300">
                              {ZONE_META[table.zone].shortLabel}
                            </span>
                            {isInactive ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-800 text-slate-300 border border-slate-700">
                                INACTIVA
                              </span>
                            ) : hostTable ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/20 text-teal-200 border border-teal-400/40">
                                <Link2 className="w-3 h-3" />
                                Unida a {hostTable.name}
                              </span>
                            ) : (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  table.status === 'LIBRE'
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                                    : table.status === 'PRE_CUENTA'
                                      ? 'bg-sky-500/15 text-sky-300 border border-sky-400/30'
                                      : 'bg-amber-500/15 text-amber-300 border border-amber-400/30'
                                }`}
                              >
                                {table.status === 'PRE_CUENTA'
                                  ? 'PRE-CUENTA'
                                  : table.status}
                              </span>
                            )}
                            {combinedNames.length > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/20 text-teal-200 border border-teal-400/40">
                                <Link2 className="w-3 h-3" />+{' '}
                                {combinedNames.join(', ')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-2.5 mt-0.5 tabular-nums">
                            <span>
                              {isInactive
                                ? table.disabledReason || 'Fuera de servicio'
                                : hostTable
                                  ? `Cuenta administrada desde ${hostTable.name}`
                                  : table.status === 'LIBRE'
                                    ? `${table.capacity} sillas`
                                    : `${table.guests}/${table.capacity} pax • ${table.waiterName}`}
                            </span>
                            {table.status !== 'LIBRE' &&
                              !isInactive &&
                              !hostTable && <span>• {elapsed}m</span>}
                            {unsent > 0 && (
                              <span className="text-rose-300 font-bold">
                                • {unsent} sin enviar
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {table.status !== 'LIBRE' &&
                          !isInactive &&
                          !hostTable && (
                            <span className="font-mono font-extrabold text-sm text-white tabular-nums">
                              {formatMoney(total)}
                            </span>
                          )}
                        <span className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.08] border border-white/10 text-xs font-bold text-white inline-flex items-center">
                          {combineIdx >= 0
                            ? combineIdx === 0
                              ? '1 · Principal'
                              : `#${combineIdx + 1}`
                            : isInactive
                              ? 'Reactivar'
                              : hostTable
                                ? `Ir a ${hostTable.name}`
                                : table.status === 'LIBRE'
                                  ? 'Abrir'
                                  : 'Comandar'}
                        </span>
                      </div>
                    </button>

                    {combinedNames.length > 0 && floorMode === 'NORMAL' && (
                      <button
                        type="button"
                        onClick={() => void onSeparateCombinedTables(table.id)}
                        className="min-h-[44px] px-3 rounded-xl border border-teal-400/40 bg-teal-500/15 hover:bg-teal-500/25 text-teal-200 text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Separar
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
