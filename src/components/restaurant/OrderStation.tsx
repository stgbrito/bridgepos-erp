import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  Calculator,
  CheckCircle2,
  CheckSquare,
  ChefHat,
  Clock,
  Link2,
  MoreVertical,
  Percent,
  Plus,
  PowerOff,
  Printer,
  RotateCcw,
  Search,
  ShoppingBag,
  Split,
  Square,
  Tag,
  Trash2,
  Truck,
  Unlink,
  UserCheck,
  Users,
  Utensils,
  Wine,
  X,
} from 'lucide-react';
import {
  type CatalogItem,
  type InvoiceItem,
  type RestaurantOrderType,
  type RestaurantTableAccount,
  type TableSubAccount,
} from '../../db/db';
import {
  calculateInvoiceTotals,
  type FiscalCalculationResult,
  roundCurrency,
} from '../../services/fiscalService';
import { ItemModifierModal } from './ItemModifierModal';
import {
  ProductOptionsModal,
  type ProductOptionConfirmPayload,
} from '../ProductOptionsModal';
import {
  getSubAccountColor,
  type SubAccountSplitSummary,
} from './splitMath';
import { SubTableSplitWorkspace } from './SubTableSplitWorkspace';

interface OrderStationProps {
  activeTable: RestaurantTableAccount | undefined;
  combinedTableNames: string[];
  tablesCount: number;
  isAdmin: boolean;
  menuCategories: string[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  menuSearch: string;
  onChangeMenuSearch: (q: string) => void;
  filteredMenuItems: CatalogItem[];
  mobileSectionTab: 'MENU' | 'BILL';
  onChangeMobileSectionTab: (tab: 'MENU' | 'BILL') => void;
  onBackToFloor: () => void;
  onOpenCashShift: () => void;
  onAddDishToTable: (
    dish: CatalogItem,
    config?: ProductOptionConfirmPayload
  ) => void;
  onOpenTable: (table: RestaurantTableAccount) => void;
  onUpdateTableMeta: (patch: Partial<RestaurantTableAccount>) => void;
  onChangeOrderType: (type: RestaurantOrderType) => void;
  onOpenMoveMerge: () => void;
  onStartCombineFromTable: () => void;
  onSeparateCombinedTables: () => void;
  onToggleDisableTable: () => void;
  onOpenConfirmClear: () => void;
  onOpenConfirmDelete: () => void;
  onUpdateDishQty: (itemId: string, delta: number) => void;
  onUpdateDishField: (itemId: string, patch: Partial<InvoiceItem>) => void;
  onAddExtraToDish: (itemId: string, name: string, price: number) => void;
  onRemoveExtraFromDish: (itemId: string, extraId: string) => void;
  onRemoveDish: (itemId: string) => void;
  // Sub-Mesas Interactivas (Drag & Drop + Toggles)
  subAccounts: TableSubAccount[];
  subAccountSummary: SubAccountSplitSummary;
  onInitOrSyncSubAccounts: (targetCount?: number) => void;
  onAddSubAccount: () => void;
  onRenameSubAccount: (subId: string, name: string) => void;
  onRemoveSubAccount: (subId: string) => void;
  onMergeSubAccountsIntoGroup: (subIds: string[], groupName?: string) => void;
  onUngroupSubAccount: (groupId: string) => void;
  onToggleItemSubAccount: (itemId: string, subId: string) => void;
  onAssignItemToSubAccount: (
    itemId: string,
    subId: string,
    mode: 'MOVE' | 'SHARE'
  ) => void;
  onAssignItemToAllOpenSubAccounts: (itemId: string) => void;
  onSplitLineUnits: (itemId: string) => void;
  onPreCuentaSubAccount: (subId: string) => void;
  onCheckoutSubAccount: (subId: string) => void;
  // Utility strip: Split, Discount, Tax/Tip
  splitMode: 'FULL' | 'PARTS' | 'ITEMS';
  onChangeSplitMode: (mode: 'FULL' | 'PARTS' | 'ITEMS') => void;
  splitCount: number;
  onChangeSplitCount: (n: number) => void;
  splitWays: number;
  paidShares: number;
  hasPartialShares: boolean;
  partSharePreviewAmount: number;
  selectedSplitItemIds: string[];
  onToggleSplitItem: (itemId: string) => void;
  splitSelectedItems: InvoiceItem[];
  promoCodeInput: string;
  onChangePromoCodeInput: (val: string) => void;
  onApplyPromoCode: () => void;
  appliedPromoCode: string;
  globalDiscountType: 'PERCENT' | 'FIXED';
  globalDiscountVal: number;
  exemptItbisOnTable: boolean;
  onToggleZeroTaxesQuick: () => void;
  tableTotals: FiscalCalculationResult;
  pendingUnsentCount: number;
  onSendKitchenCommand: (station: 'ALL' | 'COCINA' | 'BAR') => void;
  onPreCuenta: () => void;
  onOpenCheckout: (mode: 'FULL' | 'PART_SHARE' | 'SELECTED_ITEMS') => void;
}

type UtilityPanel = 'SPLIT' | 'DISCOUNT' | 'TAX' | null;

function formatMoney(value: number): string {
  return `RD$ ${value.toLocaleString('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getCategoryAccent(category: string): {
  barClass: string;
  dotClass: string;
  activeBorder: string;
} {
  const cat = category.toLowerCase();
  if (category === 'ALL') {
    return {
      barClass: 'bg-slate-200',
      dotClass: 'bg-slate-200',
      activeBorder: 'border-white/70 bg-white/[0.12] text-white',
    };
  }
  if (cat.includes('entrada') || cat.includes('side')) {
    return {
      barClass: 'bg-[#06B6D4]',
      dotClass: 'bg-cyan-400',
      activeBorder: 'border-cyan-400 bg-cyan-500/15 text-white',
    };
  }
  if (cat.includes('sándwich') || cat.includes('sandwich') || cat.includes('burger')) {
    return {
      barClass: 'bg-[#FB7185]',
      dotClass: 'bg-rose-400',
      activeBorder: 'border-rose-400 bg-rose-500/15 text-white',
    };
  }
  if (cat.includes('fuerte')) {
    return {
      barClass: 'bg-[#F43F5E]',
      dotClass: 'bg-rose-500',
      activeBorder: 'border-rose-500 bg-rose-500/15 text-white',
    };
  }
  if (cat.includes('parrilla')) {
    return {
      barClass: 'bg-[#F97316]',
      dotClass: 'bg-orange-500',
      activeBorder: 'border-orange-500 bg-orange-500/15 text-white',
    };
  }
  if (cat.includes('bebida') || cat.includes('bar')) {
    return {
      barClass: 'bg-[#0EA5E9]',
      dotClass: 'bg-sky-500',
      activeBorder: 'border-sky-500 bg-sky-500/15 text-white',
    };
  }
  if (cat.includes('postre')) {
    return {
      barClass: 'bg-[#EAB308]',
      dotClass: 'bg-yellow-500',
      activeBorder: 'border-yellow-500 bg-yellow-500/15 text-white',
    };
  }
  if (cat.includes('evento') || cat.includes('catering')) {
    return {
      barClass: 'bg-[#10B981]',
      dotClass: 'bg-emerald-500',
      activeBorder: 'border-emerald-500 bg-emerald-500/15 text-white',
    };
  }
  return {
    barClass: 'bg-teal-500',
    dotClass: 'bg-teal-400',
    activeBorder: 'border-teal-400 bg-teal-500/15 text-white',
  };
}

function inferDishStation(dish: CatalogItem): 'COCINA' | 'BAR' {
  if (dish.station) return dish.station;
  const cat = dish.category.toLowerCase();
  if (cat.includes('bebida') || cat.includes('bar') || cat.includes('trago')) {
    return 'BAR';
  }
  return 'COCINA';
}

export const OrderStation: React.FC<OrderStationProps> = ({
  activeTable,
  combinedTableNames,
  tablesCount,
  isAdmin,
  menuCategories,
  selectedCategory,
  onSelectCategory,
  menuSearch,
  onChangeMenuSearch,
  filteredMenuItems,
  mobileSectionTab,
  onChangeMobileSectionTab,
  onBackToFloor,
  onOpenCashShift,
  onAddDishToTable,
  onOpenTable,
  onUpdateTableMeta,
  onChangeOrderType,
  onOpenMoveMerge,
  onStartCombineFromTable,
  onSeparateCombinedTables,
  onToggleDisableTable,
  onOpenConfirmClear,
  onOpenConfirmDelete,
  onUpdateDishQty,
  onUpdateDishField,
  onAddExtraToDish,
  onRemoveExtraFromDish,
  onRemoveDish,
  subAccounts,
  subAccountSummary,
  onInitOrSyncSubAccounts,
  onAddSubAccount,
  onRenameSubAccount,
  onRemoveSubAccount,
  onMergeSubAccountsIntoGroup,
  onUngroupSubAccount,
  onToggleItemSubAccount,
  onAssignItemToSubAccount,
  onAssignItemToAllOpenSubAccounts,
  onSplitLineUnits,
  onPreCuentaSubAccount,
  onCheckoutSubAccount,
  splitMode,
  onChangeSplitMode,
  splitCount,
  onChangeSplitCount,
  splitWays,
  paidShares,
  hasPartialShares,
  partSharePreviewAmount,
  selectedSplitItemIds,
  onToggleSplitItem,
  splitSelectedItems,
  promoCodeInput,
  onChangePromoCodeInput,
  onApplyPromoCode,
  appliedPromoCode,
  globalDiscountType,
  globalDiscountVal,
  exemptItbisOnTable,
  onToggleZeroTaxesQuick,
  tableTotals,
  pendingUnsentCount,
  onSendKitchenCommand,
  onPreCuenta,
  onOpenCheckout,
}) => {
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [configuringDish, setConfiguringDish] = useState<CatalogItem | null>(
    null
  );
  const [stationMode, setStationMode] = useState<'MENU' | 'SPLIT_WORKBENCH'>(
    'MENU'
  );
  const [activeUtilityPanel, setActiveUtilityPanel] =
    useState<UtilityPanel>(null);
  const [overflowOpen, setOverflowOpen] = useState(false);

  // Cantidad en orden por código de producto para mostrar badge circular en los tiles
  const inOrderCounts = useMemo(() => {
    const map = new Map<string, number>();
    if (!activeTable) return map;
    for (const item of activeTable.items) {
      if (!item.code) continue;
      map.set(item.code, (map.get(item.code) || 0) + item.quantity);
    }
    return map;
  }, [activeTable]);

  const editingItem = useMemo(() => {
    if (!activeTable || !editingItemId) return null;
    return activeTable.items.find((i) => i.id === editingItemId) || null;
  }, [activeTable, editingItemId]);

  const splitBadgeText = useMemo(() => {
    if (hasPartialShares) return `${paidShares}/${splitWays}`;
    if (splitMode === 'PARTS') return `1/${splitWays}`;
    if (splitMode === 'ITEMS') return 'Por Plato';
    return null;
  }, [hasPartialShares, paidShares, splitWays, splitMode]);

  const discountBadgeText = useMemo(() => {
    if (appliedPromoCode) return appliedPromoCode;
    if (tableTotals.discountTotal > 0) {
      return globalDiscountType === 'PERCENT'
        ? `-${globalDiscountVal}%`
        : `-RD$${Math.round(tableTotals.discountTotal)}`;
    }
    return null;
  }, [
    appliedPromoCode,
    tableTotals.discountTotal,
    globalDiscountType,
    globalDiscountVal,
  ]);

  const taxBadgeText = useMemo(() => {
    if (exemptItbisOnTable) return 'Exento';
    if (activeTable && !activeTable.includeLegalTip) return 'Sin Prop.';
    return '18%+10%';
  }, [exemptItbisOnTable, activeTable]);

  const selectedItemsTotal = useMemo(() => {
    if (!activeTable || splitSelectedItems.length === 0) return 0;
    return calculateInvoiceTotals(splitSelectedItems, {
      isFiscal: !exemptItbisOnTable,
      includeLegalTip: activeTable.includeLegalTip,
    }).totalAmount;
  }, [activeTable, splitSelectedItems, exemptItbisOnTable]);

  const totalItemUnits = activeTable
    ? activeTable.items.reduce((a, b) => a + b.quantity, 0)
    : 0;

  return (
    <div className="lg:flex-1 lg:min-h-0 flex flex-col lg:overflow-hidden">
      {/* BARRA MÓVIL (< 1024px) */}
      <div className="lg:hidden shrink-0 flex items-center gap-2 p-2 bg-[#0F141F] border-b border-white/[0.08]">
        <button
          type="button"
          onClick={onBackToFloor}
          className="min-h-[44px] px-3 rounded-xl bg-white/[0.08] border border-white/10 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Salón</span>
        </button>
        <div className="flex-1 grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0B0F17] border border-white/[0.08]">
          <button
            type="button"
            onClick={() => {
              setStationMode('MENU');
              onChangeMobileSectionTab('MENU');
            }}
            className={`min-h-[44px] px-2 rounded-lg text-xs font-bold transition-all ${
              stationMode === 'MENU' && mobileSectionTab === 'MENU'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Menú
          </button>
          <button
            type="button"
            onClick={() => {
              setStationMode('MENU');
              onChangeMobileSectionTab('BILL');
            }}
            className={`min-h-[44px] px-2 rounded-lg text-xs font-bold transition-all tabular-nums ${
              stationMode === 'MENU' && mobileSectionTab === 'BILL'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Cuenta ({totalItemUnits})
          </button>
          <button
            type="button"
            onClick={() => setStationMode('SPLIT_WORKBENCH')}
            className={`min-h-[44px] px-2 rounded-lg text-xs font-bold transition-all tabular-nums ${
              stationMode === 'SPLIT_WORKBENCH'
                ? 'bg-teal-400 text-slate-950 shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Sub-Mesas
          </button>
        </div>
      </div>

      {stationMode === 'SPLIT_WORKBENCH' ? (
        <div className="flex-1 min-h-0 flex flex-col lg:overflow-hidden">
          {/* Header Workbench Sub-Mesas (Desktop) */}
          <div className="hidden lg:flex shrink-0 min-h-[56px] px-4 py-2 bg-[#111827] border-b border-white/[0.08] items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onBackToFloor}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-teal-400" />
                <span>Salón</span>
              </button>

              {activeTable && (
                <div className="flex items-center gap-2 px-3 min-h-[44px] rounded-xl bg-[#182235] border border-white/10 text-xs font-bold">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span className="text-white">{activeTable.name}</span>
                  <span className="text-[10px] font-mono uppercase text-slate-400">
                    {activeTable.guests} pax
                  </span>
                </div>
              )}

              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0B0F17] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setStationMode('MENU')}
                  className="min-h-[40px] px-3.5 rounded-lg text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
                >
                  Menú &amp; Comanda
                </button>
                <button
                  type="button"
                  onClick={() => setStationMode('SPLIT_WORKBENCH')}
                  className="min-h-[40px] px-3.5 rounded-lg text-xs font-extrabold bg-teal-400 text-slate-950 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Split className="w-3.5 h-3.5" />
                  <span>Sub-Mesas / Dividir</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenCashShift}
              className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5 text-teal-400" />
              <span>Corte X/Z</span>
            </button>
          </div>

          <SubTableSplitWorkspace
            tableName={activeTable?.name || 'Mesa'}
            guests={activeTable?.guests || 2}
            items={activeTable?.items || []}
            subAccounts={subAccounts}
            summary={subAccountSummary}
            alreadyPaidAmount={activeTable?.paidAmount ?? 0}
            onInitOrSyncSubAccounts={onInitOrSyncSubAccounts}
            onAddSubAccount={onAddSubAccount}
            onRenameSubAccount={onRenameSubAccount}
            onRemoveSubAccount={onRemoveSubAccount}
            onMergeSubAccountsIntoGroup={onMergeSubAccountsIntoGroup}
            onUngroupSubAccount={onUngroupSubAccount}
            onToggleItemSubAccount={onToggleItemSubAccount}
            onAssignItemToSubAccount={onAssignItemToSubAccount}
            onAssignItemToAllOpen={onAssignItemToAllOpenSubAccounts}
            onSplitLineUnits={onSplitLineUnits}
            onPreCuentaSubAccount={onPreCuentaSubAccount}
            onCheckoutSubAccount={onCheckoutSubAccount}
          />
        </div>
      ) : (
      /* SPLIT VIEWPORT BLOQUEADO 2 COLUMNAS */
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_420px] xl:grid-cols-[1fr_450px] lg:overflow-hidden">
        {/* ==========================================
            PANE IZQUIERDO: TERMINAL OSCURA DE MENÚ (#0E1420)
            ========================================== */}
        <div
          className={`bg-[#0E1420] text-slate-100 flex-col h-full min-h-0 overflow-hidden ${
            mobileSectionTab === 'BILL' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Slim 56px Top Bar */}
          <div className="shrink-0 min-h-[56px] px-3 sm:px-4 py-2 bg-[#111827]/90 border-b border-white/[0.08] flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBackToFloor}
              className="hidden lg:inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/12 text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-teal-400" />
              <span>Salón</span>
            </button>

            {activeTable && (
              <div className="flex items-center gap-2 px-3 min-h-[44px] rounded-xl bg-[#182235] border border-white/10 text-xs font-bold shrink-0">
                <span
                  className={`w-2 h-2 rounded-full ${
                    activeTable.status === 'LIBRE'
                      ? 'bg-emerald-400'
                      : activeTable.status === 'PRE_CUENTA'
                        ? 'bg-sky-400'
                        : 'bg-amber-400'
                  }`}
                />
                <span className="text-white">{activeTable.name}</span>
                <span className="text-[10px] font-mono uppercase text-slate-400">
                  {activeTable.zone}
                </span>
              </div>
            )}

            {/* Toggle Menú & Comanda vs Sub-Mesas / Dividir */}
            <div className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-[#0B0F17] border border-white/[0.08] shrink-0">
              <button
                type="button"
                onClick={() => setStationMode('MENU')}
                className="min-h-[38px] px-3 rounded-lg text-xs font-extrabold bg-white text-slate-950 cursor-pointer"
              >
                Menú &amp; Comanda
              </button>
              <button
                type="button"
                onClick={() => setStationMode('SPLIT_WORKBENCH')}
                className="min-h-[38px] px-3 rounded-lg text-xs font-bold text-teal-300 hover:bg-teal-500/15 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Split className="w-3.5 h-3.5" />
                <span>Sub-Mesas</span>
                {subAccounts.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-teal-500/25 text-teal-200 font-mono text-[10px] font-extrabold tabular-nums">
                    {subAccounts.length}
                  </span>
                )}
              </button>
            </div>

            <div className="relative flex-1 min-w-[150px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => onChangeMenuSearch(e.target.value)}
                placeholder="Buscar plato, código o bebida..."
                className="w-full min-h-[44px] pl-9 pr-8 py-2 rounded-xl bg-[#0B0F17] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-400"
              />
              {menuSearch && (
                <button
                  type="button"
                  onClick={() => onChangeMenuSearch('')}
                  className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                  title="Limpiar búsqueda"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenCashShift}
              className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
              title="Corte de Caja (X/Z)"
            >
              <Calculator className="w-3.5 h-3.5 text-teal-400" />
              <span>Corte X/Z</span>
            </button>
          </div>

          {/* Color-Coded Category Rail (min-h-[48px]) */}
          <div className="shrink-0 px-3 sm:px-4 py-2 bg-[#0B0F17]/70 border-b border-white/[0.07] flex items-center gap-2 overflow-x-auto">
            {menuCategories.map((cat) => {
              const accent = getCategoryAccent(cat);
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelectCategory(cat)}
                  className={`min-h-[48px] px-4 py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-all shrink-0 flex items-center gap-2 cursor-pointer ${
                    isActive
                      ? `${accent.activeBorder} shadow-sm`
                      : 'border-white/[0.08] bg-[#161E2E] text-slate-300 hover:text-white hover:bg-[#1D283D]'
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${accent.dotClass}`}
                  />
                  <span>{cat === 'ALL' ? 'Todos' : cat}</span>
                </button>
              );
            })}
          </div>

          {/* Tactile Dish Tile Grid */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 content-start pb-20 lg:pb-4">
              {filteredMenuItems.map((dish) => {
                const st = inferDishStation(dish);
                const accent = getCategoryAccent(dish.category);
                const qtyInOrder = inOrderCounts.get(dish.code) || 0;

                const hasOptions = Boolean(
                  dish.optionGroups && dish.optionGroups.length > 0
                );

                return (
                  <button
                    key={dish.id || dish.code}
                    type="button"
                    disabled={!activeTable}
                    onClick={() => {
                      if (hasOptions) {
                        setConfiguringDish(dish);
                      } else {
                        onAddDishToTable(dish);
                      }
                    }}
                    className="relative min-h-[124px] p-3.5 pt-4 rounded-2xl bg-[#182235] hover:bg-[#1F2C43] border border-white/[0.08] hover:border-white/25 active:scale-[0.97] text-left transition-all flex flex-col justify-between gap-2.5 overflow-hidden disabled:opacity-40 cursor-pointer shadow-sm"
                  >
                    {/* 4px Barra de color de categoría arriba */}
                    <span
                      className={`absolute top-0 inset-x-0 h-1 ${accent.barClass}`}
                    />

                    {/* Badge circular en orden top-right */}
                    {qtyInOrder > 0 && (
                      <span className="absolute top-2.5 right-2.5 min-w-[24px] h-6 px-1.5 rounded-full bg-amber-400 text-slate-950 font-mono text-xs font-extrabold flex items-center justify-center shadow-sm tabular-nums">
                        {qtyInOrder}
                      </span>
                    )}

                    <div className="space-y-1.5 pr-7">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        {dish.category}
                      </span>
                      <h4 className="text-[13px] font-bold text-white leading-snug">
                        {dish.name}
                      </h4>
                    </div>

                    <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2 w-full">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-300">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              st === 'BAR' ? 'bg-sky-400' : 'bg-amber-400'
                            }`}
                          />
                          {st === 'BAR' ? 'Bar' : 'Cocina'}
                        </span>
                        {hasOptions && (
                          <span className="bg-teal-500/15 text-teal-300 border border-teal-400/30 text-[9px] font-bold px-1.5 py-0.5 rounded">
                            Opciones
                          </span>
                        )}
                      </div>

                      <span className="text-sm font-mono font-extrabold text-white tabular-nums">
                        RD$ {dish.price.toLocaleString('es-DO')}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ==========================================
            PANE DERECHO: CUENTA DE PAPEL BLANCO (PAPER-WHITE CHECK RAIL)
            ========================================== */}
        <div
          className={`bg-white text-slate-900 flex-col h-full min-h-0 border-l border-slate-200 relative overflow-hidden ${
            mobileSectionTab === 'BILL' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!activeTable ? (
            <div className="p-12 text-center my-auto space-y-3">
              <Utensils className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">
                Ninguna mesa seleccionada
              </p>
              <button
                type="button"
                onClick={onBackToFloor}
                className="min-h-[48px] px-5 rounded-xl bg-slate-900 text-white text-xs font-bold"
              >
                Volver al Salón
              </button>
            </div>
          ) : (
            <>
              {/* 1. COMPACT CHECK HEADER */}
              <div className="shrink-0 px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/75 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-base font-extrabold tracking-tight text-slate-900 truncate">
                      {activeTable.name}
                    </h2>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-200/80 text-slate-700 shrink-0">
                      {activeTable.zone}
                    </span>
                    {activeTable.openedAt && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                        <Clock className="w-3 h-3 text-amber-600" />
                        {new Date(activeTable.openedAt).toLocaleTimeString(
                          'es-DO',
                          { hour: '2-digit', minute: '2-digit' }
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 relative shrink-0">
                    {activeTable.status === 'LIBRE' && (
                      <button
                        type="button"
                        onClick={() => onOpenTable(activeTable)}
                        className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        Abrir Mesa
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setOverflowOpen((prev) => !prev)}
                      className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 transition-colors cursor-pointer"
                      title="Opciones de mesa (Combinar, Desactivar, Cambiar, Liberar)"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {overflowOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-30"
                          onClick={() => setOverflowOpen(false)}
                        />
                        <div className="absolute right-0 top-full mt-1.5 w-56 bg-white rounded-2xl border border-slate-200 shadow-xl z-40 p-1.5 space-y-1">
                          {!hasPartialShares && (
                            <button
                              type="button"
                              onClick={() => {
                                setOverflowOpen(false);
                                onStartCombineFromTable();
                              }}
                              className="w-full min-h-[44px] px-3 rounded-xl hover:bg-teal-50 text-left text-xs font-semibold text-teal-800 flex items-center gap-2 cursor-pointer"
                            >
                              <Link2 className="w-4 h-4 text-teal-600" />
                              <span>Combinar mesas</span>
                            </button>
                          )}

                          {combinedTableNames.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setOverflowOpen(false);
                                onSeparateCombinedTables();
                              }}
                              className="w-full min-h-[44px] px-3 rounded-xl hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 flex items-center gap-2 cursor-pointer"
                            >
                              <Unlink className="w-4 h-4 text-teal-600" />
                              <span>Separar mesas</span>
                            </button>
                          )}

                          {activeTable.status !== 'LIBRE' && (
                            <button
                              type="button"
                              onClick={() => {
                                setOverflowOpen(false);
                                onOpenMoveMerge();
                              }}
                              className="w-full min-h-[44px] px-3 rounded-xl hover:bg-slate-100 text-left text-xs font-semibold text-slate-800 flex items-center gap-2 cursor-pointer"
                            >
                              <ArrowLeftRight className="w-4 h-4 text-sky-600" />
                              <span>Cambiar / Unir cuenta</span>
                            </button>
                          )}

                          {activeTable.status === 'LIBRE' &&
                            combinedTableNames.length === 0 &&
                            !activeTable.combinedWithTableId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOverflowOpen(false);
                                  onToggleDisableTable();
                                }}
                                className="w-full min-h-[44px] px-3 rounded-xl hover:bg-amber-50 text-left text-xs font-semibold text-amber-800 flex items-center gap-2 cursor-pointer"
                              >
                                <PowerOff className="w-4 h-4 text-amber-600" />
                                <span>Desactivar mesa (sin borrar)</span>
                              </button>
                            )}

                          {activeTable.status !== 'LIBRE' && (
                            <button
                              type="button"
                              onClick={() => {
                                setOverflowOpen(false);
                                onOpenConfirmClear();
                              }}
                              className="w-full min-h-[44px] px-3 rounded-xl hover:bg-rose-50 text-left text-xs font-semibold text-rose-700 flex items-center gap-2 cursor-pointer"
                            >
                              <RotateCcw className="w-4 h-4" />
                              <span>Liberar / Vaciar mesa</span>
                            </button>
                          )}

                          {isAdmin &&
                            tablesCount > 1 &&
                            combinedTableNames.length === 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOverflowOpen(false);
                                  onOpenConfirmDelete();
                                }}
                                className="w-full min-h-[44px] px-3 rounded-xl hover:bg-rose-50 text-left text-xs font-semibold text-rose-700 flex items-center gap-2 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                                <span>Eliminar mesa</span>
                              </button>
                            )}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {combinedTableNames.length > 0 && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-bold text-teal-900 min-w-0 truncate">
                      <Link2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                      <span className="truncate">
                        Combinada con: {combinedTableNames.join(', ')}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={onSeparateCombinedTables}
                      className="px-2.5 py-1 rounded-lg bg-white border border-teal-300 hover:bg-teal-100 text-teal-800 font-bold shrink-0 cursor-pointer"
                    >
                      Separar
                    </button>
                  </div>
                )}

                {/* Modalidad (Salón | Llevar | Delivery) + PAX + Mesero */}
                {activeTable.status !== 'LIBRE' && (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-3 gap-1 bg-slate-200/75 p-1 rounded-xl text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => onChangeOrderType('SALON')}
                        className={`min-h-[44px] rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer ${
                          (activeTable.orderType || 'SALON') === 'SALON'
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Utensils className="w-3.5 h-3.5" />
                        <span>Salón</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeOrderType('PARA_LLEVAR')}
                        className={`min-h-[44px] rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer ${
                          activeTable.orderType === 'PARA_LLEVAR'
                            ? 'bg-amber-500 text-slate-950 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Llevar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeOrderType('DELIVERY')}
                        className={`min-h-[44px] rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer ${
                          activeTable.orderType === 'DELIVERY'
                            ? 'bg-sky-500 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Delivery</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0 min-h-[44px] flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <input
                          type="text"
                          value={activeTable.waiterName || ''}
                          onChange={(e) =>
                            onUpdateTableMeta({ waiterName: e.target.value })
                          }
                          placeholder="Mesero"
                          className="bg-transparent text-slate-900 font-semibold text-xs focus:outline-none w-full min-w-0"
                        />
                      </div>

                      <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-0.5 shrink-0">
                        <span className="text-[10px] font-bold text-slate-500 pl-2 pr-1 flex items-center gap-1">
                          <Users className="w-3 h-3 text-sky-600" />
                          PAX
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTableMeta({
                              guests: Math.max(1, (activeTable.guests || 1) - 1),
                            })
                          }
                          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-sm font-extrabold text-slate-800 cursor-pointer"
                        >
                          -
                        </button>
                        <span className="font-mono font-extrabold text-xs px-1.5 tabular-nums">
                          {activeTable.guests || 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTableMeta({
                              guests: (activeTable.guests || 1) + 1,
                            })
                          }
                          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-sm font-extrabold text-slate-800 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. SLEEK UTILITY STRIP: Dividir | Descuento | Tasas */}
              {activeTable.items.length > 0 && (
                <div className="shrink-0 px-3 py-2 border-b border-slate-200 bg-white">
                  <div className="grid grid-cols-[0.9fr_1fr_1.15fr] gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveUtilityPanel((prev) =>
                          prev === 'SPLIT' ? null : 'SPLIT'
                        )
                      }
                      className={`min-h-[44px] px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap transition-all cursor-pointer ${
                        activeUtilityPanel === 'SPLIT' || splitBadgeText
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <Split className="w-3.5 h-3.5 shrink-0" />
                      <span>Dividir</span>
                      {splitBadgeText && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-mono text-[9px] font-extrabold">
                          {splitBadgeText}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveUtilityPanel((prev) =>
                          prev === 'DISCOUNT' ? null : 'DISCOUNT'
                        )
                      }
                      className={`min-h-[44px] px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap transition-all cursor-pointer ${
                        activeUtilityPanel === 'DISCOUNT' || discountBadgeText
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <Tag className="w-3.5 h-3.5 shrink-0" />
                      <span>{discountBadgeText ? 'Desc.' : 'Descuento'}</span>
                      {discountBadgeText && (
                        <span className="px-1.5 py-0.5 rounded bg-white/20 text-white font-mono text-[9px] font-extrabold">
                          {discountBadgeText}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveUtilityPanel((prev) =>
                          prev === 'TAX' ? null : 'TAX'
                        )
                      }
                      className={`min-h-[44px] px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap transition-all cursor-pointer ${
                        activeUtilityPanel === 'TAX' || exemptItbisOnTable
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <Percent className="w-3.5 h-3.5 shrink-0" />
                      <span>Tasas</span>
                      <span
                        className={`px-1 py-0.5 rounded font-mono text-[9px] font-extrabold ${
                          exemptItbisOnTable || activeUtilityPanel === 'TAX'
                            ? 'bg-slate-900/15 text-slate-950'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {taxBadgeText}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Banner Split Por Plato cuando está activo */}
              {splitMode === 'ITEMS' && activeTable.items.length > 0 && (
                <div className="shrink-0 px-3.5 py-2 bg-orange-50 border-b border-orange-200 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-orange-950">
                    Marca platos ({splitSelectedItems.length}) •{' '}
                    <span className="font-mono tabular-nums">
                      {formatMoney(selectedItemsTotal)}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={splitSelectedItems.length === 0}
                    onClick={() => onOpenCheckout('SELECTED_ITEMS')}
                    className="min-h-[44px] px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Cobrar Selección
                  </button>
                </div>
              )}

              {/* 3. CLEAN SCANNABLE CHECK ITEMS (~65–70% altura) */}
              <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
                {activeTable.items.length === 0 ? (
                  <div className="h-full min-h-[200px] flex flex-col items-center justify-center p-8 text-center">
                    <Utensils className="w-8 h-8 text-slate-300 mb-2" />
                    <p className="text-xs font-semibold text-slate-600">
                      La comanda está vacía
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Toca cualquier plato o bebida del panel izquierdo para añadirlo en 1 toque.
                    </p>
                  </div>
                ) : (
                  activeTable.items.map((item) => {
                    const isCheckedForSplit = selectedSplitItemIds.includes(
                      item.id
                    );
                    const sentQty = item.sentQuantity || 0;
                    const newQty = Math.max(0, item.quantity - sentQty);
                    const st = item.station || 'COCINA';
                    const extrasUnitSum = (item.extras || []).reduce(
                      (s, e) => s + e.price,
                      0
                    );
                    const effectiveUnit = item.isCourtesy
                      ? 0
                      : item.unitPrice + extrasUnitSum;
                    const lineTotal = item.isCourtesy
                      ? 0
                      : roundCurrency(item.quantity * effectiveUnit);

                    return (
                      <div
                        key={item.id}
                        className="px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-slate-50/90 transition-colors"
                      >
                        {splitMode === 'ITEMS' && (
                          <button
                            type="button"
                            onClick={() => onToggleSplitItem(item.id)}
                            className="w-11 h-11 min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                          >
                            {isCheckedForSplit ? (
                              <CheckSquare className="w-5 h-5 text-orange-600" />
                            ) : (
                              <Square className="w-5 h-5 text-slate-400" />
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setEditingItemId(item.id)}
                          className="flex-1 min-w-0 flex items-start gap-2.5 text-left py-1 cursor-pointer"
                        >
                          <span className="min-w-[34px] px-2 py-1 rounded-lg bg-slate-900 text-white font-mono text-xs font-extrabold text-center tabular-nums shrink-0">
                            {item.quantity}×
                          </span>

                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-[13px] font-bold text-slate-900 leading-snug">
                              {item.description}
                            </p>

                            {/* Extras y Notas en línea */}
                            {((item.extras && item.extras.length > 0) ||
                              item.notes ||
                              item.isCourtesy) && (
                              <div className="flex flex-wrap gap-1">
                                {item.isCourtesy && (
                                  <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 text-[10px] font-bold uppercase">
                                    Cortesía
                                  </span>
                                )}
                                {(item.extras || []).map((ex) => (
                                  <span
                                    key={ex.id}
                                    className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-mono font-bold"
                                  >
                                    +{ex.name}
                                  </span>
                                ))}
                                {item.notes && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-semibold">
                                    "{item.notes}"
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="flex items-center flex-wrap gap-1.5 text-[10px] font-semibold">
                              {sentQty > 0 && (
                                <span className="inline-flex items-center gap-1 text-emerald-700">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  En {st === 'BAR' ? 'Bar' : 'Cocina'} ({sentQty})
                                </span>
                              )}
                              {newQty > 0 && (
                                <span className="inline-flex items-center gap-1 text-orange-700 font-bold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                                  Nuevo ({newQty})
                                </span>
                              )}
                              {(item.assignedSubAccountIds || []).map((saId) => {
                                const sa = (subAccounts || []).find((s) => s.id === saId);
                                if (!sa) return null;
                                const pal = getSubAccountColor(sa.colorIndex);
                                return (
                                  <span
                                    key={sa.id}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9px] font-black ${pal.pillActive}`}
                                  >
                                    {sa.name}
                                  </span>
                                );
                              })}
                              <span className="text-slate-400 font-mono">
                                • Tocar para editar
                              </span>
                            </div>
                          </div>

                          <div className="text-right shrink-0 pl-1">
                            <span className="text-sm font-mono font-extrabold text-slate-900 tabular-nums">
                              {item.isCourtesy
                                ? 'RD$ 0.00'
                                : formatMoney(lineTotal)}
                            </span>
                          </div>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* SLIDE-OVER PANEL PARA UTILIDADES (DIVIDIR / DESCUENTO / IMPUESTOS) */}
              {activeUtilityPanel && (
                <div className="absolute inset-0 z-20 bg-slate-950/35 backdrop-blur-[1px] flex flex-col justify-end">
                  <div className="bg-white border-t border-slate-200 rounded-t-2xl shadow-2xl p-4 space-y-3 max-h-[82%] overflow-y-auto">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                        {activeUtilityPanel === 'SPLIT'
                          ? 'Dividir Cuenta (Split Bill)'
                          : activeUtilityPanel === 'DISCOUNT'
                            ? 'Descuentos y Códigos Promocionales'
                            : 'Impuestos y Propina Legal'}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setActiveUtilityPanel(null)}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {activeUtilityPanel === 'SPLIT' && (
                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={() => setStationMode('SPLIT_WORKBENCH')}
                          className="w-full min-h-[44px] px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-extrabold flex items-center justify-between transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-amber-600" />
                            Abrir Sub-Mesas (Arrastrar / Toggles)
                          </span>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-amber-200 text-amber-800">
                            {subAccounts?.length || activeTable.guests || 1} pers.
                          </span>
                        </button>
                        <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold">
                          <button
                            type="button"
                            disabled={hasPartialShares}
                            onClick={() => onChangeSplitMode('FULL')}
                            className={`min-h-[44px] rounded-lg transition-all disabled:opacity-40 cursor-pointer ${
                              splitMode === 'FULL'
                                ? 'bg-slate-900 text-white shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            Completa
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeSplitMode('PARTS')}
                            className={`min-h-[44px] rounded-lg transition-all cursor-pointer ${
                              splitMode === 'PARTS'
                                ? 'bg-slate-900 text-white shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            Partes Iguales
                          </button>
                          <button
                            type="button"
                            disabled={hasPartialShares}
                            onClick={() => onChangeSplitMode('ITEMS')}
                            className={`min-h-[44px] rounded-lg transition-all disabled:opacity-40 cursor-pointer ${
                              splitMode === 'ITEMS'
                                ? 'bg-slate-900 text-white shadow-xs'
                                : 'text-slate-600'
                            }`}
                          >
                            Por Plato
                          </button>
                        </div>

                        {splitMode === 'PARTS' && (
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-700">
                                Entre personas:
                              </span>
                              <div className="flex items-center gap-1.5">
                                {[2, 3, 4, 5, 6].map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    disabled={hasPartialShares}
                                    onClick={() => onChangeSplitCount(n)}
                                    className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl text-xs font-extrabold transition-all disabled:opacity-40 cursor-pointer ${
                                      (hasPartialShares
                                        ? splitWays
                                        : splitCount) === n
                                        ? 'bg-slate-900 text-white'
                                        : 'bg-white border border-slate-200 text-slate-700'
                                    }`}
                                  >
                                    {n}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {hasPartialShares && (
                              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 tabular-nums">
                                Pagadas: {paidShares}/{splitWays} • Cobrado:{' '}
                                {formatMoney(activeTable.paidAmount ?? 0)}
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <div>
                                <span className="text-[11px] text-slate-500 block">
                                  {paidShares >= splitWays - 1
                                    ? `Saldo restante (${splitWays}/${splitWays}):`
                                    : `Cuota (${paidShares + 1}/${splitWays}):`}
                                </span>
                                <span className="text-base font-mono font-extrabold text-emerald-700 tabular-nums">
                                  {formatMoney(partSharePreviewAmount)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveUtilityPanel(null);
                                  onOpenCheckout('PART_SHARE');
                                }}
                                className="min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                              >
                                {paidShares >= splitWays - 1
                                  ? `Cobrar Última (${splitWays}/${splitWays})`
                                  : `Facturar ${paidShares + 1}/${splitWays}`}
                              </button>
                            </div>
                          </div>
                        )}

                        {splitMode === 'ITEMS' && (
                          <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 space-y-2 text-xs">
                            <p className="text-orange-950 font-medium">
                              Cierra este panel y marca las casillas de los platos en la cuenta para facturarlos aparte.
                            </p>
                            <button
                              type="button"
                              onClick={() => setActiveUtilityPanel(null)}
                              className="min-h-[44px] w-full rounded-xl bg-orange-600 text-white font-bold cursor-pointer"
                            >
                              Seleccionar Platos en Cuenta
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {activeUtilityPanel === 'DISCOUNT' && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="Código cupón (Ej. VIP10)"
                            value={promoCodeInput}
                            onChange={(e) =>
                              onChangePromoCodeInput(
                                e.target.value.toUpperCase()
                              )
                            }
                            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono text-xs uppercase"
                          />
                          <button
                            type="button"
                            onClick={onApplyPromoCode}
                            className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                          >
                            Aplicar
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                          <div className="flex items-center gap-2">
                            <select
                              value={globalDiscountType}
                              onChange={(e) =>
                                onUpdateTableMeta({
                                  discountType: e.target.value as
                                    | 'PERCENT'
                                    | 'FIXED',
                                })
                              }
                              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold"
                            >
                              <option value="PERCENT">% Desc.</option>
                              <option value="FIXED">RD$ Fijo</option>
                            </select>
                            <input
                              type="number"
                              min={0}
                              value={globalDiscountVal}
                              onChange={(e) =>
                                onUpdateTableMeta({
                                  discountValue: Number(e.target.value),
                                  appliedPromoCode: '',
                                })
                              }
                              className="w-24 min-h-[44px] rounded-xl border border-slate-200 px-3 font-mono text-xs font-bold"
                            />
                          </div>

                          {tableTotals.discountTotal > 0 && (
                            <span className="font-mono text-xs font-extrabold text-rose-600 tabular-nums">
                              -{formatMoney(tableTotals.discountTotal)}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {activeUtilityPanel === 'TAX' && (
                      <div className="space-y-2.5">
                        <button
                          type="button"
                          onClick={onToggleZeroTaxesQuick}
                          className={`w-full min-h-[48px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            exemptItbisOnTable
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                          }`}
                        >
                          <Ban className="w-4 h-4" />
                          <span>
                            {exemptItbisOnTable
                              ? 'Sin Impuestos Activo (0% ITBIS / 0% Propina)'
                              : 'Cobrar Sin Impuestos ni Propina (Neto)'}
                          </span>
                        </button>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <label className="min-h-[48px] flex items-center justify-between gap-2 bg-amber-50 px-3 rounded-xl border border-amber-200 cursor-pointer font-bold text-amber-950">
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={activeTable.includeLegalTip}
                                onChange={(e) =>
                                  onUpdateTableMeta({
                                    includeLegalTip: e.target.checked,
                                  })
                                }
                                className="rounded text-amber-600"
                              />
                              <span>10% Prop.</span>
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatMoney(tableTotals.legalTipAmount)}
                            </span>
                          </label>

                          <label className="min-h-[48px] flex items-center justify-between gap-2 bg-white px-3 rounded-xl border border-slate-200 cursor-pointer font-bold text-slate-800">
                            <span className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={!exemptItbisOnTable}
                                onChange={(e) =>
                                  onUpdateTableMeta({
                                    exemptItbis: !e.target.checked,
                                  })
                                }
                                className="rounded text-slate-900"
                              />
                              <span>18% ITBIS</span>
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatMoney(tableTotals.itbisAmount)}
                            </span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 4. PINNED ACTION DOCK (SIEMPRE VISIBLE, CERO SCROLL) */}
              <div className="shrink-0 p-3 bg-slate-50 border-t border-slate-200 space-y-2">
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 tabular-nums">
                    <span className="truncate">
                      Sub: {formatMoney(tableTotals.netSubtotal)} • ITBIS:{' '}
                      {formatMoney(tableTotals.itbisAmount)} • Prop:{' '}
                      {formatMoney(tableTotals.legalTipAmount)}
                    </span>
                    {tableTotals.discountTotal > 0 && (
                      <span className="font-mono font-bold text-rose-600 shrink-0 ml-2">
                        -{formatMoney(tableTotals.discountTotal)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline justify-between gap-2 pt-0.5">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      TOTAL
                    </span>
                    <span className="text-xl font-extrabold font-mono text-slate-900 tabular-nums">
                      {formatMoney(tableTotals.totalAmount)}
                    </span>
                  </div>
                </div>

                {hasPartialShares && (
                  <div className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900 tabular-nums">
                    Split {paidShares}/{splitWays} pagado • Restan{' '}
                    {splitWays - paidShares} partes (
                    {formatMoney(partSharePreviewAmount)} c/u)
                  </div>
                )}

                {activeTable.status !== 'LIBRE' &&
                  activeTable.items.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSendKitchenCommand('COCINA')}
                        className="min-h-[44px] px-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ChefHat className="w-3.5 h-3.5 text-amber-600" />
                        <span>Cocina</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSendKitchenCommand('BAR')}
                        className="min-h-[44px] px-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Wine className="w-3.5 h-3.5 text-sky-600" />
                        <span>Bar</span>
                      </button>

                      <button
                        type="button"
                        onClick={onPreCuenta}
                        className="min-h-[44px] px-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-slate-700" />
                        <span>Pre-Cuenta</span>
                      </button>
                    </div>
                  )}

                {/* Bottom Dual Primary Bar: Comandar (N) (Amber) + COBRAR · RD$ ... (Emerald) */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      activeTable.status === 'LIBRE' ||
                      activeTable.items.length === 0
                    }
                    onClick={() => onSendKitchenCommand('ALL')}
                    className={`shrink-0 min-h-[54px] px-3.5 rounded-xl text-xs sm:text-[13px] font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap transition-all shadow-xs disabled:opacity-40 cursor-pointer ${
                      pendingUnsentCount > 0
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <ChefHat className="w-4 h-4 shrink-0" />
                    <span>
                      {pendingUnsentCount > 0
                        ? `Comandar (${pendingUnsentCount})`
                        : 'Reimprimir'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={activeTable.items.length === 0}
                    onClick={() =>
                      onOpenCheckout(hasPartialShares ? 'PART_SHARE' : 'FULL')
                    }
                    className="flex-1 min-w-0 min-h-[54px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-[13px] shadow-sm transition-all flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-40 tabular-nums cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {hasPartialShares
                        ? paidShares >= splitWays - 1
                          ? `COBRAR ${splitWays}/${splitWays} · ${formatMoney(partSharePreviewAmount)}`
                          : `COBRAR ${paidShares + 1}/${splitWays} · ${formatMoney(partSharePreviewAmount)}`
                        : `COBRAR · ${formatMoney(tableTotals.totalAmount)}`}
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      )}

      {/* MODAL MODIFICADOR DE ÍTEM */}
      <ItemModifierModal
        item={editingItem}
        onClose={() => setEditingItemId(null)}
        onUpdateQty={onUpdateDishQty}
        onUpdateField={onUpdateDishField}
        onAddExtra={onAddExtraToDish}
        onRemoveExtra={onRemoveExtraFromDish}
        onRemoveItem={onRemoveDish}
      />

      {/* POP-UP DE OPCIONES Y TÉRMINOS AL SELECCIONAR PRODUCTO CONFIGURABLE */}
      <ProductOptionsModal
        product={configuringDish}
        confirmLabel="Agregar a la Cuenta"
        onClose={() => setConfiguringDish(null)}
        onConfirm={(payload) => {
          if (configuringDish) {
            onAddDishToTable(configuringDish, payload);
            setConfiguringDish(null);
          }
        }}
      />
    </div>
  );
};
