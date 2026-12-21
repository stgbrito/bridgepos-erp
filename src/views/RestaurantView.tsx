import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Landmark,
  Power,
  Printer,
  Receipt,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  db,
  INITIAL_PROMO_CODES,
  INITIAL_STAFF_USERS,
  logAuditAction,
  type BrandProfile,
  type CatalogItem,
  type CorporateConfig,
  type InvoiceItem,
  type InvoiceItemExtra,
  type NCFSequence,
  type NCFType,
  type PaymentMethod,
  type RestaurantOrderType,
  type RestaurantTableAccount,
  type RestaurantZone,
  type StaffUser,
  type TableSubAccount,
} from '../db/db';
import {
  calculateInvoiceTotals,
  issueDocumentTransaction,
  roundCurrency,
} from '../services/fiscalService';
import {
  InvoicePrintModal,
  type KitchenTicketBlock,
  type PrintableDocumentData,
} from '../components/InvoicePrintModal';
import { TouchNumpad } from '../components/TouchNumpad';
import { CashShiftModal } from '../components/CashShiftModal';
import { SpatialFloorPlan } from '../components/restaurant/SpatialFloorPlan';
import { OrderStation } from '../components/restaurant/OrderStation';
import { type ProductOptionConfirmPayload } from '../components/ProductOptionsModal';
import {
  buildDefaultSubAccounts,
  computeSubAccountBreakdowns,
  SUB_ACCOUNT_COLORS,
} from '../components/restaurant/splitMath';

// Campos de la cuenta de mesa que se reinician al liberar/cobrar completamente la mesa
const TABLE_ACCOUNT_RESET: Partial<RestaurantTableAccount> = {
  exemptItbis: false,
  discountType: 'PERCENT',
  discountValue: 0,
  appliedPromoCode: '',
  paidShares: 0,
  totalShares: 0,
  paidAmount: 0,
  subAccounts: undefined,
};

interface RestaurantViewProps {
  activeBrand: BrandProfile;
  corporate: CorporateConfig;
  ncfSequences: NCFSequence[];
  tables: RestaurantTableAccount[];
  catalogItems: CatalogItem[];
}

function formatMoney(value: number): string {
  return `RD$ ${value.toLocaleString('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function inferStation(dish: CatalogItem): 'COCINA' | 'BAR' {
  if (dish.station) return dish.station;
  const cat = dish.category.toLowerCase();
  if (cat.includes('bebida') || cat.includes('bar') || cat.includes('trago')) {
    return 'BAR';
  }
  return 'COCINA';
}

function inferCourse(dish: CatalogItem): InvoiceItem['course'] {
  const cat = dish.category.toLowerCase();
  if (cat.includes('bebida')) return 'BEBIDA';
  if (cat.includes('postre')) return 'POSTRE';
  if (cat.includes('entrada')) return 'ENTRADA';
  return 'FUERTE';
}

export const RestaurantView: React.FC<RestaurantViewProps> = ({
  activeBrand,
  corporate,
  ncfSequences,
  tables,
  catalogItems,
}) => {
  const [selectedZone, setSelectedZone] = useState<'ALL' | RestaurantZone>(
    'ALL'
  );
  const [selectedTableId, setSelectedTableId] = useState<string>(
    tables[0]?.id || 'mesa-01'
  );

  // Usuario activo y permisos por rol
  const staffUsers =
    useLiveQuery(() => db.staffUsers.toArray(), []) ?? INITIAL_STAFF_USERS;
  const promoCodes =
    useLiveQuery(() => db.promoCodes.toArray(), []) ?? INITIAL_PROMO_CODES;

  const [activeUserId, setActiveUserId] = useState<string>(() =>
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('bridgepos_active_user_id') || 'user-admin'
      : 'user-admin'
  );

  useEffect(() => {
    const syncUser = () => {
      if (typeof localStorage !== 'undefined') {
        setActiveUserId(
          localStorage.getItem('bridgepos_active_user_id') || 'user-admin'
        );
      }
    };
    window.addEventListener('bridgepos-user-changed', syncUser);
    return () => window.removeEventListener('bridgepos-user-changed', syncUser);
  }, []);

  const currentUser: StaffUser =
    staffUsers.find((u) => u.id === activeUserId) || INITIAL_STAFF_USERS[0];
  const isAdmin = currentUser.role === 'ADMIN';

  // Reloj en tiempo real para cronómetro de mesas ocupadas
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(interval);
  }, []);

  // Filtros de Menú y Descuentos
  const [menuSearch, setMenuSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [promoCodeInput, setPromoCodeInput] = useState<string>('');

  // Corte de Caja X/Z accesible desde Restaurante
  const [cashShiftOpen, setCashShiftOpen] = useState<boolean>(false);

  // Teclado numérico táctil en el cobro (efectivo recibido / propina voluntaria)
  const [cashReceivedInput, setCashReceivedInput] = useState<string>('');
  const [numpadTarget, setNumpadTarget] = useState<'CASH' | 'TIP'>('CASH');

  // Split Bill Real (Completa, Partes Iguales o Por Ítems)
  const [splitMode, setSplitMode] = useState<'FULL' | 'PARTS' | 'ITEMS'>(
    'FULL'
  );
  const [splitCount, setSplitCount] = useState<number>(2);
  const [selectedSplitItemIds, setSelectedSplitItemIds] = useState<string[]>(
    []
  );

  // Vista activa del Restaurante: Salón Espacial vs Estación de Comanda
  const [viewMode, setViewMode] = useState<'FLOOR_PLAN' | 'ORDER_STATION'>(
    'FLOOR_PLAN'
  );
  const [floorLaunchMode, setFloorLaunchMode] = useState<
    'NORMAL' | 'COMBINE' | 'DISABLE'
  >('NORMAL');
  const [floorCombineSelection, setFloorCombineSelection] = useState<string[]>(
    []
  );
  const [reactivateTableCandidate, setReactivateTableCandidate] =
    useState<RestaurantTableAccount | null>(null);

  // Pestaña Móvil Activa dentro de ORDER_STATION (< 1024px)
  const [mobileSectionTab, setMobileSectionTab] = useState<'MENU' | 'BILL'>(
    'MENU'
  );

  // Propina Voluntaria / Extra Camarero (No altera base ITBIS ni 607)
  const [voluntaryTipInput, setVoluntaryTipInput] = useState<string>('');

  // Modal de Nueva Mesa
  const [showNewTableModal, setShowNewTableModal] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableZone, setNewTableZone] = useState<RestaurantZone>('SALON');
  const [newTableCapacity, setNewTableCapacity] = useState<number>(4);

  // Modal de Transferir / Unir Mesas
  const [showMoveMergeModal, setShowMoveMergeModal] = useState(false);
  const [targetTableId, setTargetTableId] = useState<string>('');

  // Modal de Confirmación Vaciar/Liberar Mesa y Eliminar Mesa
  const [confirmClearModal, setConfirmClearModal] = useState(false);
  const [confirmDeleteTableModal, setConfirmDeleteTableModal] = useState(false);

  // Modal de Cobro / Facturación
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [checkoutType, setCheckoutType] = useState<
    'FULL' | 'PART_SHARE' | 'SELECTED_ITEMS' | 'SUB_ACCOUNT'
  >('FULL');
  const [activeCheckoutSubAccountId, setActiveCheckoutSubAccountId] = useState<
    string | null
  >(null);
  const [isFiscal, setIsFiscal] = useState<boolean>(false);
  const [ncfType, setNcfType] = useState<NCFType>('B02');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('EFECTIVO');
  const [customCustomerName, setCustomCustomerName] =
    useState<string>('Consumidor Final');
  const [customCustomerRnc, setCustomCustomerRnc] = useState<string>('');
  const [customCustomerPhone, setCustomCustomerPhone] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modal de Impresión
  const [printDoc, setPrintDoc] = useState<PrintableDocumentData | null>(null);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const activeTable = useMemo(() => {
    return tables.find((t) => t.id === selectedTableId) || tables[0];
  }, [tables, selectedTableId]);

  const combinedTableNames = useMemo(() => {
    if (!activeTable?.combinedTableIds?.length) return [];
    return activeTable.combinedTableIds
      .map((id) => tables.find((t) => t.id === id)?.name)
      .filter((n): n is string => Boolean(n));
  }, [activeTable, tables]);

  // Estado fiscal/descuento/split derivado de la mesa activa (persistido en IndexedDB)
  const exemptItbisOnTable = activeTable?.exemptItbis ?? false;
  const globalDiscountType: 'PERCENT' | 'FIXED' =
    activeTable?.discountType ?? 'PERCENT';
  const globalDiscountVal = activeTable?.discountValue ?? 0;
  const appliedPromoCode = activeTable?.appliedPromoCode ?? '';
  const paidShares = activeTable?.paidShares ?? 0;
  const hasPartialShares = paidShares > 0;
  const splitWays = hasPartialShares
    ? Math.max(2, activeTable?.totalShares ?? splitCount)
    : Math.max(2, splitCount);

  const patchActiveTable = (patch: Partial<RestaurantTableAccount>) => {
    if (!activeTable) return;
    void db.restaurantTables.update(activeTable.id, patch);
  };

  // Mantener la pestaña de Partes Iguales activa si la mesa tiene cobros parciales en curso
  useEffect(() => {
    if (activeTable && (activeTable.paidShares ?? 0) > 0) {
      setSplitMode('PARTS');
      setSelectedSplitItemIds([]);
    }
  }, [activeTable?.id, activeTable?.paidShares]);

  const brandMenu = useMemo(() => {
    const items = catalogItems.filter(
      (i) => i.brandId === activeBrand.id && i.active
    );
    return items.length > 0 ? items : catalogItems.filter((i) => i.active);
  }, [catalogItems, activeBrand.id]);

  const menuCategories = useMemo(() => {
    return ['ALL', ...Array.from(new Set(brandMenu.map((m) => m.category)))];
  }, [brandMenu]);

  const filteredMenuItems = useMemo(() => {
    return brandMenu.filter((item) => {
      const matchesCat =
        selectedCategory === 'ALL' || item.category === selectedCategory;
      const q = menuSearch.trim().toLowerCase();
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [brandMenu, selectedCategory, menuSearch]);

  // Normaliza ítems cuando son cortesía (precio efectivo 0)
  const effectiveTableItems = useMemo(() => {
    return (activeTable?.items || []).map((i) =>
      i.isCourtesy ? { ...i, unitPrice: 0, discount: 0, extras: [] } : i
    );
  }, [activeTable?.items]);

  // Subtotal bruto incluyendo extras
  const rawTableGross = useMemo(() => {
    return effectiveTableItems.reduce((acc, item) => {
      const extrasSum = (item.extras || []).reduce((s, e) => s + e.price, 0);
      return acc + roundCurrency(item.quantity * (item.unitPrice + extrasSum));
    }, 0);
  }, [effectiveTableItems]);

  const computedGlobalDiscount = useMemo(() => {
    if (globalDiscountVal <= 0) return 0;
    if (globalDiscountType === 'PERCENT') {
      return roundCurrency(
        rawTableGross * (Math.min(100, globalDiscountVal) / 100)
      );
    }
    return Math.min(rawTableGross, roundCurrency(globalDiscountVal));
  }, [rawTableGross, globalDiscountType, globalDiscountVal]);

  const handleApplyPromoCode = () => {
    const clean = promoCodeInput.trim().toUpperCase();
    if (!clean) return;
    const found = promoCodes.find(
      (p) => p.code.toUpperCase() === clean && p.active
    );
    if (!found) {
      triggerToast(`El código "${clean}" no existe o está inactivo.`);
      return;
    }
    patchActiveTable({
      discountType: found.type,
      discountValue: found.value,
      appliedPromoCode: found.code,
    });
    triggerToast(`Cupón ${found.code} aplicado (${found.description}).`);
  };

  // Totales de la mesa completa (soporta cobro CON impuestos o SIN impuestos)
  const tableTotals = useMemo(() => {
    return calculateInvoiceTotals(effectiveTableItems, {
      isFiscal: !exemptItbisOnTable,
      includeLegalTip: activeTable?.includeLegalTip ?? true,
      depositPercentage: 100,
      globalDiscount: computedGlobalDiscount,
    });
  }, [
    effectiveTableItems,
    exemptItbisOnTable,
    activeTable?.includeLegalTip,
    computedGlobalDiscount,
  ]);

  // Cantidad de ítems nuevos pendientes de enviar a Cocina/Bar
  const pendingUnsentCount = useMemo(() => {
    if (!activeTable) return 0;
    return activeTable.items.reduce(
      (acc, i) => acc + Math.max(0, i.quantity - (i.sentQuantity || 0)),
      0
    );
  }, [activeTable]);

  // Ítems seleccionados en modo Split por Plato
  const splitSelectedItems = useMemo(() => {
    return effectiveTableItems.filter((i) =>
      selectedSplitItemIds.includes(i.id)
    );
  }, [effectiveTableItems, selectedSplitItemIds]);

  // Ítems prorrateados a 1/N para Split Bill en Partes Iguales
  const partShareItems: InvoiceItem[] = useMemo(() => {
    if (!activeTable) return [];
    const divisor = splitWays;
    return effectiveTableItems.map((i) => {
      const extrasSum = (i.extras || []).reduce((s, e) => s + e.price, 0);
      return {
        ...i,
        extras: [],
        description: `${i.description} (Parte ${paidShares + 1}/${divisor})`,
        unitPrice: roundCurrency((i.unitPrice + extrasSum) / divisor),
        discount: roundCurrency((i.discount || 0) / divisor),
      };
    });
  }, [activeTable, effectiveTableItems, splitWays, paidShares]);

  const isLastPartShare =
    checkoutType === 'PART_SHARE' && paidShares >= splitWays - 1;

  // Sub-Mesas interactivas (persistidas en IndexedDB o derivadas del PAX actual)
  const activeSubAccounts: TableSubAccount[] = useMemo(() => {
    if (activeTable?.subAccounts && activeTable.subAccounts.length > 0) {
      return activeTable.subAccounts;
    }
    return buildDefaultSubAccounts(activeTable?.guests || 2);
  }, [activeTable?.subAccounts, activeTable?.guests]);

  const subAccountSummary = useMemo(() => {
    return computeSubAccountBreakdowns({
      items: effectiveTableItems,
      subAccounts: activeSubAccounts,
      isFiscal: !exemptItbisOnTable,
      includeLegalTip: activeTable?.includeLegalTip ?? true,
      globalDiscount: computedGlobalDiscount,
      alreadyPaidAmount: activeTable?.paidAmount ?? 0,
    });
  }, [
    effectiveTableItems,
    activeSubAccounts,
    exemptItbisOnTable,
    activeTable?.includeLegalTip,
    computedGlobalDiscount,
    activeTable?.paidAmount,
  ]);

  const activeSubBreakdown = useMemo(() => {
    if (checkoutType !== 'SUB_ACCOUNT' || !activeCheckoutSubAccountId) {
      return undefined;
    }
    return subAccountSummary.byId[activeCheckoutSubAccountId];
  }, [checkoutType, activeCheckoutSubAccountId, subAccountSummary]);

  // Totales de la mesa completa bajo la modalidad fiscal elegida en el modal de cobro
  const fullCheckoutTotals = useMemo(() => {
    return calculateInvoiceTotals(effectiveTableItems, {
      isFiscal: isFiscal && !exemptItbisOnTable,
      includeLegalTip: activeTable?.includeLegalTip ?? true,
      depositPercentage: 100,
      globalDiscount: computedGlobalDiscount,
      forceZeroTaxes: !isFiscal || exemptItbisOnTable,
    });
  }, [
    effectiveTableItems,
    isFiscal,
    exemptItbisOnTable,
    activeTable?.includeLegalTip,
    computedGlobalDiscount,
  ]);

  // Saldo restante exacto para la última cuota de PART_SHARE (total - paidAmount redondeado a 2 dec.)
  const exactRemainingShareTotal = useMemo(() => {
    if (!activeTable) return 0;
    return Math.max(
      0,
      roundCurrency(fullCheckoutTotals.totalAmount - (activeTable.paidAmount ?? 0))
    );
  }, [activeTable, fullCheckoutTotals.totalAmount]);

  // Previsualización exacta en la tarjeta Split Bill (cuota 1..N-1 vs saldo restante en N/N)
  const partSharePreviewAmount = useMemo(() => {
    if (!activeTable) return 0;
    if (paidShares >= splitWays - 1) {
      return Math.max(
        0,
        roundCurrency(tableTotals.totalAmount - (activeTable.paidAmount ?? 0))
      );
    }
    return calculateInvoiceTotals(partShareItems, {
      isFiscal: !exemptItbisOnTable,
      includeLegalTip: activeTable?.includeLegalTip ?? true,
      depositPercentage: 100,
      globalDiscount: roundCurrency(computedGlobalDiscount / splitWays),
    }).totalAmount;
  }, [
    activeTable,
    paidShares,
    splitWays,
    tableTotals.totalAmount,
    partShareItems,
    exemptItbisOnTable,
    computedGlobalDiscount,
  ]);

  // Ítems efectivos a facturar según el modo de checkout elegido
  const activeCheckoutItems: InvoiceItem[] = useMemo(() => {
    if (!activeTable) return [];
    if (checkoutType === 'SUB_ACCOUNT') {
      return activeSubBreakdown?.virtualItems || [];
    }
    if (checkoutType === 'SELECTED_ITEMS') {
      return splitSelectedItems;
    }
    if (checkoutType === 'PART_SHARE') {
      return partShareItems;
    }
    return effectiveTableItems;
  }, [
    activeTable,
    checkoutType,
    activeSubBreakdown,
    splitSelectedItems,
    partShareItems,
    effectiveTableItems,
  ]);

  const checkoutGlobalDiscount = useMemo(() => {
    if (checkoutType === 'SUB_ACCOUNT') {
      return activeSubBreakdown?.allocatedDiscount ?? 0;
    }
    if (checkoutType === 'PART_SHARE') {
      return roundCurrency(computedGlobalDiscount / splitWays);
    }
    if (checkoutType === 'SELECTED_ITEMS') {
      return 0;
    }
    return computedGlobalDiscount;
  }, [
    checkoutType,
    activeSubBreakdown,
    computedGlobalDiscount,
    splitWays,
  ]);

  const checkoutExactTotalOverride = useMemo(() => {
    if (isLastPartShare) {
      return exactRemainingShareTotal;
    }
    if (
      checkoutType === 'SUB_ACCOUNT' &&
      activeSubBreakdown?.isFinalUnpaid &&
      activeTable
    ) {
      const baseSubTotals = calculateInvoiceTotals(activeCheckoutItems, {
        isFiscal: isFiscal && !exemptItbisOnTable,
        includeLegalTip: activeTable.includeLegalTip ?? true,
        depositPercentage: 100,
        globalDiscount: checkoutGlobalDiscount,
        forceZeroTaxes: !isFiscal || exemptItbisOnTable,
      });
      const remainingUnderModalFiscal = Math.max(
        0,
        roundCurrency(
          fullCheckoutTotals.totalAmount - (activeTable.paidAmount ?? 0)
        )
      );
      const tolerance = Math.max(0.5, activeSubAccounts.length * 0.05);
      if (
        Math.abs(remainingUnderModalFiscal - baseSubTotals.totalAmount) <=
        tolerance
      ) {
        return remainingUnderModalFiscal;
      }
    }
    return undefined;
  }, [
    isLastPartShare,
    exactRemainingShareTotal,
    checkoutType,
    activeSubBreakdown,
    activeTable,
    activeCheckoutItems,
    isFiscal,
    exemptItbisOnTable,
    checkoutGlobalDiscount,
    fullCheckoutTotals.totalAmount,
    activeSubAccounts.length,
  ]);

  const checkoutTotals = useMemo(() => {
    return calculateInvoiceTotals(activeCheckoutItems, {
      isFiscal: isFiscal && !exemptItbisOnTable,
      includeLegalTip: activeTable?.includeLegalTip ?? true,
      depositPercentage: 100,
      globalDiscount: checkoutGlobalDiscount,
      forceZeroTaxes: !isFiscal || exemptItbisOnTable,
      exactTotalOverride: checkoutExactTotalOverride,
    });
  }, [
    activeCheckoutItems,
    isFiscal,
    exemptItbisOnTable,
    activeTable?.includeLegalTip,
    checkoutGlobalDiscount,
    checkoutExactTotalOverride,
  ]);

  // --- Handlers de Sub-Mesas Interactivas (persistidos en IndexedDB) ---
  const ensureMaterializedSubAccounts = (
    table: RestaurantTableAccount
  ): TableSubAccount[] => {
    if (table.subAccounts && table.subAccounts.length > 0) {
      return table.subAccounts.map((s) => ({ ...s }));
    }
    return buildDefaultSubAccounts(table.guests || 2);
  };

  const handleInitOrSyncSubAccounts = async (targetCount?: number) => {
    if (!activeTable) return;
    const count = Math.max(
      2,
      Math.min(20, targetCount ?? activeTable.guests ?? 2)
    );
    const current = ensureMaterializedSubAccounts(activeTable);
    let nextSubs: TableSubAccount[];
    let removedIds = new Set<string>();

    if (!activeTable.subAccounts || activeTable.subAccounts.length === 0) {
      nextSubs = buildDefaultSubAccounts(count);
    } else if (count > current.length) {
      nextSubs = [...current];
      for (let i = current.length; i < count; i++) {
        nextSubs.push({
          id: `sub-p-${i + 1}-${Date.now().toString(36).slice(-3)}`,
          name: `Persona ${i + 1}`,
          colorIndex: i % SUB_ACCOUNT_COLORS.length,
          isGroup: false,
          status: 'OPEN',
        });
      }
    } else if (count < current.length) {
      const kept = [...current];
      while (kept.length > count) {
        const removableIdx = [...kept]
          .reverse()
          .findIndex((s) => s.status === 'OPEN' && !s.isGroup);
        if (removableIdx === -1) break;
        const actualIdx = kept.length - 1 - removableIdx;
        removedIds.add(kept[actualIdx].id);
        kept.splice(actualIdx, 1);
      }
      nextSubs = kept;
    } else {
      nextSubs = current;
    }

    const nextItems =
      removedIds.size > 0
        ? activeTable.items.map((item) => ({
            ...item,
            assignedSubAccountIds: (item.assignedSubAccountIds || []).filter(
              (id) => !removedIds.has(id)
            ),
          }))
        : activeTable.items;

    await db.restaurantTables.update(activeTable.id, {
      subAccounts: nextSubs,
      items: nextItems,
    });
    triggerToast(`Sub-mesas sincronizadas (${nextSubs.length} cuentas).`);
  };

  const handleAddSubAccount = async () => {
    if (!activeTable) return;
    const subs = ensureMaterializedSubAccounts(activeTable);
    const nextIdx = subs.length + 1;
    const newSub: TableSubAccount = {
      id: `sub-p-${Date.now().toString(36)}-${nextIdx}`,
      name: `Persona ${nextIdx}`,
      colorIndex: subs.length % SUB_ACCOUNT_COLORS.length,
      isGroup: false,
      status: 'OPEN',
    };
    await db.restaurantTables.update(activeTable.id, {
      subAccounts: [...subs, newSub],
    });
  };

  const handleRenameSubAccount = async (subId: string, name: string) => {
    if (!activeTable || !name.trim()) return;
    const subs = ensureMaterializedSubAccounts(activeTable);
    await db.restaurantTables.update(activeTable.id, {
      subAccounts: subs.map((s) =>
        s.id === subId ? { ...s, name: name.trim() } : s
      ),
    });
  };

  const handleRemoveSubAccount = async (subId: string) => {
    if (!activeTable) return;
    const subs = ensureMaterializedSubAccounts(activeTable);
    const target = subs.find((s) => s.id === subId);
    if (!target || target.status === 'PAID') return;
    if (subs.length <= 1) {
      triggerToast('Debe quedar al menos una sub-cuenta activa.');
      return;
    }
    const nextSubs = subs.filter((s) => s.id !== subId);
    const nextItems = activeTable.items.map((item) => ({
      ...item,
      assignedSubAccountIds: (item.assignedSubAccountIds || []).filter(
        (id) => id !== subId
      ),
    }));
    await db.restaurantTables.update(activeTable.id, {
      subAccounts: nextSubs,
      items: nextItems,
    });
  };

  const handleMergeSubAccountsIntoGroup = async (
    subIds: string[],
    groupName?: string
  ) => {
    if (!activeTable) return;
    const subs = ensureMaterializedSubAccounts(activeTable);
    const targets = subs.filter(
      (s) => subIds.includes(s.id) && s.status === 'OPEN'
    );
    if (targets.length < 2) {
      triggerToast(
        'Selecciona al menos 2 comensales abiertos para crear una cuenta junta.'
      );
      return;
    }
    const targetIdSet = new Set(targets.map((t) => t.id));
    const memberLabels = targets.flatMap((t) =>
      t.memberLabels && t.memberLabels.length > 0 ? t.memberLabels : [t.name]
    );
    const shortAutoName =
      groupName?.trim() ||
      `Grupo (${memberLabels
        .map((l) => l.replace(/^Persona\s+/i, 'P'))
        .join('+')})`;
    const groupId = `sub-grp-${Date.now().toString(36)}`;
    const groupSub: TableSubAccount = {
      id: groupId,
      name: shortAutoName,
      colorIndex: targets[0].colorIndex,
      isGroup: true,
      memberLabels,
      status: 'OPEN',
    };

    const nextSubs: TableSubAccount[] = [];
    let inserted = false;
    for (const s of subs) {
      if (targetIdSet.has(s.id)) {
        if (!inserted) {
          nextSubs.push(groupSub);
          inserted = true;
        }
      } else {
        nextSubs.push(s);
      }
    }

    const nextItems = activeTable.items.map((item) => {
      const currentIds = item.assignedSubAccountIds || [];
      const hadTarget = currentIds.some((id) => targetIdSet.has(id));
      if (!hadTarget) return item;
      const kept = currentIds.filter((id) => !targetIdSet.has(id));
      if (!kept.includes(groupId)) kept.push(groupId);
      return { ...item, assignedSubAccountIds: kept };
    });

    await db.restaurantTables.update(activeTable.id, {
      subAccounts: nextSubs,
      items: nextItems,
    });
    triggerToast(`Cuenta junta "${shortAutoName}" creada.`);
  };

  const handleUngroupSubAccount = async (groupId: string) => {
    if (!activeTable) return;
    const subs = ensureMaterializedSubAccounts(activeTable);
    const grp = subs.find(
      (s) => s.id === groupId && s.isGroup && s.status === 'OPEN'
    );
    if (!grp) return;
    const labels =
      grp.memberLabels && grp.memberLabels.length >= 2
        ? grp.memberLabels
        : ['Persona A', 'Persona B'];
    const stamp = Date.now().toString(36);
    const restoredSubs: TableSubAccount[] = labels.map((lbl, idx) => ({
      id: `sub-p-${stamp}-${idx}`,
      name: lbl,
      colorIndex: (grp.colorIndex + idx) % SUB_ACCOUNT_COLORS.length,
      isGroup: false,
      status: 'OPEN',
    }));
    const restoredIds = restoredSubs.map((r) => r.id);

    const nextSubs = subs.flatMap((s) =>
      s.id === groupId ? restoredSubs : [s]
    );
    const nextItems = activeTable.items.map((item) => {
      const currentIds = item.assignedSubAccountIds || [];
      if (!currentIds.includes(groupId)) return item;
      const expanded = currentIds.flatMap((id) =>
        id === groupId ? restoredIds : [id]
      );
      return {
        ...item,
        assignedSubAccountIds: Array.from(new Set(expanded)),
      };
    });

    await db.restaurantTables.update(activeTable.id, {
      subAccounts: nextSubs,
      items: nextItems,
    });
    triggerToast(`Grupo "${grp.name}" separado en ${restoredSubs.length} cuentas.`);
  };

  const handleToggleItemSubAccount = async (itemId: string, subId: string) => {
    if (!activeTable) return;
    const subs = ensureMaterializedSubAccounts(activeTable);
    const targetSub = subs.find((s) => s.id === subId);
    if (!targetSub || targetSub.status === 'PAID') return;

    const nextItems = activeTable.items.map((item) => {
      if (item.id !== itemId) return item;
      const current = item.assignedSubAccountIds || [];
      const next = current.includes(subId)
        ? current.filter((id) => id !== subId)
        : [...current, subId];
      return { ...item, assignedSubAccountIds: next };
    });
    await db.restaurantTables.update(activeTable.id, {
      subAccounts: subs,
      items: nextItems,
    });
  };

  const handleAssignItemToSubAccount = async (
    itemId: string,
    subId: string,
    mode: 'MOVE' | 'SHARE'
  ) => {
    if (!activeTable) return;
    const subs = ensureMaterializedSubAccounts(activeTable);
    const targetSub = subs.find((s) => s.id === subId);
    if (!targetSub || targetSub.status === 'PAID') return;
    const paidIds = new Set(
      subs.filter((s) => s.status === 'PAID').map((s) => s.id)
    );

    const nextItems = activeTable.items.map((item) => {
      if (item.id !== itemId) return item;
      const current = item.assignedSubAccountIds || [];
      if (mode === 'MOVE') {
        const keepPaid = current.filter((id) => paidIds.has(id));
        return {
          ...item,
          assignedSubAccountIds: Array.from(new Set([...keepPaid, subId])),
        };
      }
      return {
        ...item,
        assignedSubAccountIds: Array.from(new Set([...current, subId])),
      };
    });
    await db.restaurantTables.update(activeTable.id, {
      subAccounts: subs,
      items: nextItems,
    });
  };

  const handleAssignItemToAllOpenSubAccounts = async (itemId: string) => {
    if (!activeTable) return;
    const subs = ensureMaterializedSubAccounts(activeTable);
    const openIds = subs.filter((s) => s.status === 'OPEN').map((s) => s.id);
    if (openIds.length === 0) return;

    const nextItems = activeTable.items.map((item) => {
      if (item.id !== itemId) return item;
      const current = item.assignedSubAccountIds || [];
      const allOpenAlready = openIds.every((id) => current.includes(id));
      const openSet = new Set(openIds);
      const next = allOpenAlready
        ? current.filter((id) => !openSet.has(id))
        : Array.from(new Set([...current, ...openIds]));
      return { ...item, assignedSubAccountIds: next };
    });
    await db.restaurantTables.update(activeTable.id, {
      subAccounts: subs,
      items: nextItems,
    });
  };

  const handleSplitLineUnits = async (itemId: string) => {
    if (!activeTable) return;
    const targetItem = activeTable.items.find((i) => i.id === itemId);
    if (!targetItem || targetItem.quantity <= 1) return;
    const subs = ensureMaterializedSubAccounts(activeTable);
    const paidIdSet = new Set(
      subs.filter((s) => s.status === 'PAID').map((s) => s.id)
    );
    if ((targetItem.assignedSubAccountIds || []).some((id) => paidIdSet.has(id))) {
      triggerToast('No se puede separar un plato asignado a una sub-cuenta ya cobrada.');
      return;
    }

    const wholeUnits = Math.floor(targetItem.quantity);
    const remainder = roundCurrency(targetItem.quantity - wholeUnits);
    const unitCount = wholeUnits + (remainder > 0 ? 1 : 0);
    const totalDiscount = targetItem.discount || 0;
    const perUnitDiscount =
      unitCount > 0 ? roundCurrency(totalDiscount / unitCount) : 0;
    let remainingSent = targetItem.sentQuantity || 0;
    const stamp = Date.now().toString(36);

    const expandedUnits: InvoiceItem[] = [];
    for (let u = 0; u < unitCount; u++) {
      const qty = u < wholeUnits ? 1 : remainder;
      const unitSent = Math.min(qty, Math.max(0, remainingSent));
      remainingSent = Math.max(0, remainingSent - unitSent);
      expandedUnits.push({
        ...targetItem,
        id: `${targetItem.id}-u${u + 1}-${stamp}`,
        quantity: qty,
        sentQuantity: unitSent,
        discount:
          u === unitCount - 1
            ? roundCurrency(totalDiscount - perUnitDiscount * (unitCount - 1))
            : perUnitDiscount,
      });
    }

    const nextItems = activeTable.items.flatMap((i) =>
      i.id === itemId ? expandedUnits : [i]
    );
    await db.restaurantTables.update(activeTable.id, { items: nextItems });
    triggerToast(
      `"${targetItem.description}" separado en ${expandedUnits.length} líneas individuales (1×).`
    );
  };

  const handlePreCuentaSubAccount = async (subId: string) => {
    if (!activeTable) return;
    const bd = subAccountSummary.byId[subId];
    if (!bd || bd.lines.length === 0) {
      triggerToast('Asigna al menos un plato a esta sub-cuenta para imprimir Pre-Cuenta.');
      return;
    }
    if (activeTable.status === 'OCUPADA') {
      await db.restaurantTables.update(activeTable.id, { status: 'PRE_CUENTA' });
    }
    setPrintDoc({
      isFiscal: false,
      brand: activeBrand,
      corporate,
      documentCode: `PRE-${activeTable.name.replace(/\s+/g, '')}-${bd.subAccount.name.replace(/\s+/g, '')}`,
      customTitle: `PRE-CUENTA • ${bd.subAccount.name.toUpperCase()} (${activeTable.name})`,
      defaultFormat: 'THERMAL_80MM',
      clientName: `${bd.subAccount.name} (${activeTable.name})`,
      clientRncOrCedula: activeTable.clientRncOrCedula,
      createdAt: new Date().toISOString(),
      items: bd.virtualItems,
      subtotal: bd.totals.netSubtotal,
      discountTotal: bd.totals.discountTotal,
      promoCodeApplied: appliedPromoCode || undefined,
      itbisAmount: bd.totals.itbisAmount,
      legalTipAmount: bd.totals.legalTipAmount,
      totalAmount: bd.totals.totalAmount,
      amountPaid: 0,
      balanceDue: 0,
      notes: `Sub-Mesa: ${bd.subAccount.name} • Mesa: ${activeTable.name} • Mesero: ${activeTable.waiterName || 'Salón'}`,
    });
  };

  const openCheckoutForSubAccount = (subId: string) => {
    if (!activeTable) return;
    if (hasPartialShares) {
      triggerToast(
        `La mesa tiene ${paidShares} de ${splitWays} partes iguales cobradas.`
      );
      return;
    }
    const bd = subAccountSummary.byId[subId];
    if (!bd || bd.subAccount.status === 'PAID') return;
    if (bd.lines.length === 0) {
      triggerToast('Asigna al menos un plato a esta sub-cuenta antes de cobrarla.');
      return;
    }
    setErrorMsg(null);
    setActiveCheckoutSubAccountId(subId);
    setCheckoutType('SUB_ACCOUNT');
    setCashReceivedInput('');
    setNumpadTarget('CASH');
    setIsFiscal(!exemptItbisOnTable);
    setCustomCustomerName(`${bd.subAccount.name} (${activeTable.name})`);
    setCustomCustomerRnc(activeTable.clientRncOrCedula || '');
    setShowCheckoutModal(true);
  };

  // Abrir mesa libre
  const handleOpenTable = async (table: RestaurantTableAccount) => {
    const autoWaiter =
      currentUser.role === 'CAMARERO'
        ? currentUser.name
        : table.waiterName || currentUser.name;

    await db.restaurantTables.update(table.id, {
      status: 'OCUPADA',
      guests: table.guests > 0 ? table.guests : 2,
      waiterName: autoWaiter,
      orderType: table.orderType || 'SALON',
      openedAt: new Date().toISOString(),
    });
    await logAuditAction({
      user: currentUser,
      brandId: activeBrand.id,
      action: 'ABRIR_MESA',
      details: `${table.name} (${table.zone}) abierta por ${autoWaiter}`,
    });
    setSelectedTableId(table.id);
    setSelectedSplitItemIds([]);
  };

  // Crear nueva mesa en el mapa
  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableName.trim()) return;
    const newId = `mesa-${Date.now()}`;
    await db.restaurantTables.put({
      id: newId,
      name: newTableName.trim(),
      zone: newTableZone,
      capacity: Math.max(1, Number(newTableCapacity) || 4),
      status: 'LIBRE',
      guests: 2,
      waiterName: currentUser.name,
      clientName: 'Consumidor Final',
      clientRncOrCedula: '',
      includeLegalTip: true,
      orderType: 'SALON',
      splitWays: 1,
      items: [],
    });
    await logAuditAction({
      user: currentUser,
      brandId: activeBrand.id,
      action: 'CREAR_MESA',
      details: `Mesa "${newTableName.trim()}" creada en zona ${newTableZone}`,
    });
    setNewTableName('');
    setShowNewTableModal(false);
    setSelectedTableId(newId);
  };

  // Liberar mesa y deshacer combinaciones de mesas anexadas en una transacción atómica
  const releaseTableAndUncombine = async (hostTable: RestaurantTableAccount) => {
    await db.transaction('rw', db.restaurantTables, async () => {
      const hostFresh = (await db.restaurantTables.get(hostTable.id)) || hostTable;
      const linkedIds = hostFresh.combinedTableIds ?? [];

      await db.restaurantTables.update(hostTable.id, {
        status: 'LIBRE',
        capacity: hostFresh.baseCapacity ?? hostFresh.capacity,
        baseCapacity: undefined,
        combinedTableIds: undefined,
        combinedWithTableId: undefined,
        guests: 2,
        openedAt: undefined,
        orderType: 'SALON',
        includeLegalTip: true,
        items: [],
        clientName: 'Consumidor Final',
        clientRncOrCedula: '',
        ...TABLE_ACCOUNT_RESET,
      });

      for (const secId of linkedIds) {
        const secFresh = await db.restaurantTables.get(secId);
        if (!secFresh) continue;
        await db.restaurantTables.update(secId, {
          status: 'LIBRE',
          capacity: secFresh.baseCapacity ?? secFresh.capacity,
          baseCapacity: undefined,
          combinedTableIds: undefined,
          combinedWithTableId: undefined,
          guests: 2,
          openedAt: undefined,
          orderType: 'SALON',
          includeLegalTip: true,
          items: [],
          clientName: 'Consumidor Final',
          clientRncOrCedula: '',
          ...TABLE_ACCOUNT_RESET,
        });
      }
    });
  };

  // Combinar 2 o más mesas en el mapa (1.ª = mesa principal)
  const handleCombineTables = async (selectedIds: string[]) => {
    const uniqueIds = Array.from(new Set(selectedIds));
    if (uniqueIds.length < 2) {
      triggerToast('Selecciona al menos 2 mesas para combinar.');
      return;
    }

    const selectedTables = uniqueIds
      .map((id) => tables.find((t) => t.id === id))
      .filter((t): t is RestaurantTableAccount => Boolean(t));

    if (selectedTables.length < 2) return;

    if (selectedTables.some((t) => t.status === 'INACTIVA')) {
      triggerToast('No se pueden combinar mesas desactivadas (INACTIVA).');
      return;
    }

    if (selectedTables.some((t) => Boolean(t.combinedWithTableId))) {
      triggerToast(
        'Una de las mesas ya está anexada a otra cuenta. Sepárala primero.'
      );
      return;
    }

    if (selectedTables.slice(1).some((t) => (t.paidShares ?? 0) > 0)) {
      triggerToast(
        'Una mesa secundaria tiene pagos divididos en curso; cobra o libera antes de combinar.'
      );
      return;
    }

    let finalHostName = selectedTables[0].name;
    let finalCapacity = selectedTables[0].capacity;
    let secNames: string[] = [];

    await db.transaction('rw', db.restaurantTables, async () => {
      const hostFresh = await db.restaurantTables.get(selectedTables[0].id);
      if (!hostFresh) return;

      const secondaryFreshList: RestaurantTableAccount[] = [];
      for (const sec of selectedTables.slice(1)) {
        const fresh = await db.restaurantTables.get(sec.id);
        if (fresh) secondaryFreshList.push(fresh);
      }

      const absorbedIds = Array.from(
        new Set(
          secondaryFreshList
            .flatMap((s) => [s.id, ...(s.combinedTableIds ?? [])])
            .filter((id) => id !== hostFresh.id)
        )
      );

      const allSecondaryIds = Array.from(
        new Set([...(hostFresh.combinedTableIds ?? []), ...absorbedIds])
      );

      const hostBaseCap = hostFresh.baseCapacity ?? hostFresh.capacity;
      let totalCap = hostBaseCap;
      for (const secId of allSecondaryIds) {
        const secObj = await db.restaurantTables.get(secId);
        if (secObj) {
          totalCap += secObj.baseCapacity ?? secObj.capacity;
        }
      }

      const mergedItems = [
        ...hostFresh.items,
        ...secondaryFreshList.flatMap((s) => s.items),
      ];

      const occupiedGuestSum =
        (hostFresh.status !== 'LIBRE' ? hostFresh.guests || 0 : 0) +
        secondaryFreshList.reduce(
          (sum, t) => sum + (t.status !== 'LIBRE' ? t.guests || 0 : 0),
          0
        );
      const totalGuests =
        occupiedGuestSum > 0
          ? occupiedGuestSum
          : Math.min(totalCap, Math.max(hostFresh.guests || 2, 2));

      const openedAt = hostFresh.openedAt || new Date().toISOString();

      await db.restaurantTables.update(hostFresh.id, {
        status: hostFresh.status === 'PRE_CUENTA' ? 'PRE_CUENTA' : 'OCUPADA',
        baseCapacity: hostBaseCap,
        capacity: totalCap,
        combinedTableIds: allSecondaryIds,
        combinedWithTableId: undefined,
        guests: totalGuests,
        waiterName: hostFresh.waiterName || currentUser.name,
        openedAt,
        orderType: hostFresh.orderType || 'SALON',
        items: mergedItems,
      });

      for (const secId of absorbedIds) {
        const secFresh = await db.restaurantTables.get(secId);
        if (!secFresh) continue;
        await db.restaurantTables.update(secId, {
          status: 'OCUPADA',
          baseCapacity: secFresh.baseCapacity ?? secFresh.capacity,
          combinedWithTableId: hostFresh.id,
          combinedTableIds: undefined,
          items: [],
          guests: 0,
          openedAt,
          ...TABLE_ACCOUNT_RESET,
        });
      }

      finalHostName = hostFresh.name;
      finalCapacity = totalCap;
      secNames = secondaryFreshList.map((s) => s.name);
    });

    await logAuditAction({
      user: currentUser,
      brandId: activeBrand.id,
      action: 'COMBINAR_MESAS',
      details: `${finalHostName} combinada con ${secNames.join(', ')} (${finalCapacity} sillas)`,
    });

    setSelectedTableId(selectedTables[0].id);
    setSelectedSplitItemIds([]);
    setFloorLaunchMode('NORMAL');
    setFloorCombineSelection([]);
    triggerToast(
      `${finalHostName} combinada con ${secNames.join(', ')} (${finalCapacity} sillas).`
    );
  };

  // Separar mesas combinadas conservando la cuenta activa en la mesa principal
  const handleSeparateCombinedTables = async (hostTableId: string) => {
    const host = tables.find((t) => t.id === hostTableId);
    if (!host || !host.combinedTableIds?.length) return;

    await db.transaction('rw', db.restaurantTables, async () => {
      const hostFresh = (await db.restaurantTables.get(host.id)) || host;
      const linkedIds = hostFresh.combinedTableIds ?? [];
      const restoredCap = hostFresh.baseCapacity ?? hostFresh.capacity;

      await db.restaurantTables.update(host.id, {
        capacity: restoredCap,
        baseCapacity: undefined,
        combinedTableIds: undefined,
        guests: Math.min(hostFresh.guests || 2, restoredCap),
      });

      for (const secId of linkedIds) {
        const secFresh = await db.restaurantTables.get(secId);
        if (!secFresh) continue;
        await db.restaurantTables.update(secId, {
          status: 'LIBRE',
          capacity: secFresh.baseCapacity ?? secFresh.capacity,
          baseCapacity: undefined,
          combinedWithTableId: undefined,
          combinedTableIds: undefined,
          guests: 2,
          openedAt: undefined,
          orderType: 'SALON',
          includeLegalTip: true,
          items: [],
          clientName: 'Consumidor Final',
          clientRncOrCedula: '',
          ...TABLE_ACCOUNT_RESET,
        });
      }
    });

    await logAuditAction({
      user: currentUser,
      brandId: activeBrand.id,
      action: 'SEPARAR_MESAS',
      details: `Mesas anexadas separadas de ${host.name} por ${currentUser.name}`,
    });

    triggerToast(
      `Mesas separadas de ${host.name}. Las mesas anexadas están LIBRES.`
    );
  };

  // Desactivar o Reactivar mesa en el salón sin borrarla de IndexedDB
  const handleToggleTableDisabled = async (
    table: RestaurantTableAccount,
    reason?: string
  ) => {
    if (table.status === 'INACTIVA') {
      await db.restaurantTables.update(table.id, {
        status: 'LIBRE',
        disabledReason: undefined,
      });
      await logAuditAction({
        user: currentUser,
        brandId: activeBrand.id,
        action: 'REACTIVAR_MESA',
        details: `${table.name} reactivada por ${currentUser.name}`,
      });
      setReactivateTableCandidate(null);
      triggerToast(`${table.name} reactivada y disponible en el salón.`);
      return;
    }

    if (
      table.status !== 'LIBRE' ||
      table.items.length > 0 ||
      Boolean(table.combinedWithTableId) ||
      (table.combinedTableIds?.length ?? 0) > 0
    ) {
      triggerToast(`Libera o separa ${table.name} antes de desactivarla.`);
      return;
    }

    await db.restaurantTables.update(table.id, {
      status: 'INACTIVA',
      disabledReason: reason || 'Fuera de servicio',
    });
    await logAuditAction({
      user: currentUser,
      brandId: activeBrand.id,
      action: 'DESACTIVAR_MESA',
      details: `${table.name} desactivada (sin borrar) por ${currentUser.name}`,
    });

    if (activeTable?.id === table.id && viewMode === 'ORDER_STATION') {
      setViewMode('FLOOR_PLAN');
    }
    triggerToast(`${table.name} desactivada (conservada en el mapa sin borrar).`);
  };

  // Eliminar mesa permanentemente (Solo ADMIN)
  const handleDeleteTable = async () => {
    if (!activeTable || !isAdmin) return;
    if (
      activeTable.combinedWithTableId ||
      (activeTable.combinedTableIds?.length ?? 0) > 0
    ) {
      setConfirmDeleteTableModal(false);
      triggerToast('Separa las mesas combinadas antes de eliminar.');
      return;
    }
    const deletedName = activeTable.name;
    const remaining = tables.filter((t) => t.id !== activeTable.id);
    await db.restaurantTables.delete(activeTable.id);
    await logAuditAction({
      user: currentUser,
      brandId: activeBrand.id,
      action: 'ELIMINAR_MESA',
      details: `Mesa "${deletedName}" eliminada del mapa por ${currentUser.name}`,
    });
    setConfirmDeleteTableModal(false);
    setViewMode('FLOOR_PLAN');
    if (remaining[0]) {
      setSelectedTableId(remaining[0].id);
    }
    triggerToast(`Mesa "${deletedName}" eliminada.`);
  };

  // Botón rápido "+ Para Llevar"
  const handleQuickTakeoutOrder = async () => {
    const freeTable = tables.find(
      (t) => t.status === 'LIBRE' && !t.combinedWithTableId
    );
    if (freeTable) {
      await db.restaurantTables.update(freeTable.id, {
        status: 'OCUPADA',
        guests: 1,
        waiterName: currentUser.name,
        orderType: 'PARA_LLEVAR',
        includeLegalTip: false,
        openedAt: new Date().toISOString(),
        items: [],
      });
      await logAuditAction({
        user: currentUser,
        brandId: activeBrand.id,
        action: 'VENTA_RAPIDA_LLEVAR',
        details: `Orden Para Llevar iniciada en ${freeTable.name} por ${currentUser.name}`,
      });
      setSelectedTableId(freeTable.id);
      setSelectedSplitItemIds([]);
      setMobileSectionTab('MENU');
      setViewMode('ORDER_STATION');
      return;
    }

    const newId = `llevar-${Date.now()}`;
    const counterCount =
      tables.filter((t) => t.name.toLowerCase().includes('llevar')).length + 1;
    await db.restaurantTables.put({
      id: newId,
      name: `Mostrador / Llevar #${counterCount}`,
      zone: 'SALON',
      capacity: 1,
      status: 'OCUPADA',
      guests: 1,
      waiterName: currentUser.name,
      clientName: 'Consumidor Final',
      clientRncOrCedula: '',
      includeLegalTip: false,
      orderType: 'PARA_LLEVAR',
      openedAt: new Date().toISOString(),
      splitWays: 1,
      items: [],
    });
    setSelectedTableId(newId);
    setSelectedSplitItemIds([]);
    setMobileSectionTab('MENU');
    setViewMode('ORDER_STATION');
  };

  const handleUpdateTableMeta = async (
    patch: Partial<RestaurantTableAccount>
  ) => {
    if (!activeTable) return;
    await db.restaurantTables.update(activeTable.id, patch);
  };

  // Botón rápido: Sin Impuestos ni Propina (0% ITBIS y 0% Propina)
  const handleToggleZeroTaxesQuick = async () => {
    if (!activeTable) return;
    const nextExempt = !exemptItbisOnTable;
    if (nextExempt) {
      await db.restaurantTables.update(activeTable.id, {
        exemptItbis: true,
        includeLegalTip: false,
      });
      triggerToast('Modo Sin Impuestos activado (0% ITBIS / 0% Propina).');
    } else {
      await db.restaurantTables.update(activeTable.id, {
        exemptItbis: false,
        includeLegalTip: (activeTable.orderType || 'SALON') === 'SALON',
      });
      triggerToast('Cálculo de ITBIS (18%) y Propina (10%) activado.');
    }
  };

  // Cambiar modalidad de pedido (Salón vs Para Llevar / Delivery)
  const handleChangeOrderType = async (newType: RestaurantOrderType) => {
    if (!activeTable) return;
    const shouldIncludeTip = newType === 'SALON' && !exemptItbisOnTable;
    await db.restaurantTables.update(activeTable.id, {
      orderType: newType,
      includeLegalTip: shouldIncludeTip,
    });
  };

  // Agregar plato a la mesa activa (con soporte para pop-up de opciones configurables)
  const handleAddDishToTable = async (
    dish: CatalogItem,
    config?: ProductOptionConfirmPayload
  ) => {
    if (!activeTable) return;

    const currentItems = [...activeTable.items];
    const station = inferStation(dish);
    const course = inferCourse(dish);
    const qtyToAdd = Math.max(1, config?.quantity ?? 1);

    const optionLabels = (config?.selectedOptions || []).map(
      (o) => o.choiceLabel
    );
    const combinedNotes = [
      ...optionLabels,
      config?.extraNote?.trim() || '',
    ]
      .filter(Boolean)
      .join(' · ');

    const stamp = Date.now();
    const extras: InvoiceItemExtra[] = (config?.paidExtras || []).map(
      (ex, idx) => ({
        id: `opt-${stamp}-${idx}`,
        name: ex.name,
        price: ex.price,
      })
    );

    const buildSignature = (
      itemExtras: InvoiceItemExtra[] | undefined,
      itemNotes: string | undefined
    ) => {
      const exSig = (itemExtras || [])
        .map((e) => `${e.name}:${e.price}`)
        .sort()
        .join('|');
      return `${(itemNotes || '').trim()}::${exSig}`;
    };

    const incomingSig = buildSignature(extras, combinedNotes);

    const existingIdx = currentItems.findIndex(
      (i) =>
        i.code === dish.code &&
        !i.isCourtesy &&
        buildSignature(i.extras, i.notes) === incomingSig
    );

    if (existingIdx >= 0) {
      currentItems[existingIdx] = {
        ...currentItems[existingIdx],
        quantity: currentItems[existingIdx].quantity + qtyToAdd,
        station: currentItems[existingIdx].station || station,
        course: currentItems[existingIdx].course || course,
      };
    } else {
      currentItems.push({
        id: `${dish.code}-${stamp}`,
        code: dish.code,
        description: dish.name,
        quantity: qtyToAdd,
        sentQuantity: 0,
        station,
        course,
        unit: dish.unit || 'UND',
        unitPrice: dish.price,
        discount: 0,
        notes: combinedNotes,
        extras,
        selectedOptions: config?.selectedOptions,
      });
    }

    const autoWaiter =
      activeTable.status === 'LIBRE' && currentUser.role === 'CAMARERO'
        ? currentUser.name
        : activeTable.waiterName || currentUser.name;

    await db.restaurantTables.update(activeTable.id, {
      status: activeTable.status === 'LIBRE' ? 'OCUPADA' : activeTable.status,
      waiterName: autoWaiter,
      openedAt: activeTable.openedAt || new Date().toISOString(),
      orderType: activeTable.orderType || 'SALON',
      items: currentItems,
    });
  };

  const handleUpdateDishQty = async (itemId: string, delta: number) => {
    if (!activeTable) return;
    const updated = activeTable.items
      .map((item) => {
        if (item.id !== itemId) return item;
        const nextQty = item.quantity + delta;
        return {
          ...item,
          quantity: nextQty,
          sentQuantity: Math.min(item.sentQuantity || 0, Math.max(0, nextQty)),
        };
      })
      .filter((item) => item.quantity > 0);

    await db.restaurantTables.update(activeTable.id, { items: updated });
    setSelectedSplitItemIds((prev) =>
      prev.filter((id) => updated.some((u) => u.id === id))
    );
  };

  const handleUpdateDishField = async (
    itemId: string,
    patch: Partial<InvoiceItem>
  ) => {
    if (!activeTable) return;
    const updated = activeTable.items.map((item) =>
      item.id === itemId ? { ...item, ...patch } : item
    );
    await db.restaurantTables.update(activeTable.id, { items: updated });
  };

  const handleAddExtraToDish = async (
    itemId: string,
    extraName: string,
    extraPrice: number
  ) => {
    if (!activeTable || !extraName.trim()) return;
    const newExtra: InvoiceItemExtra = {
      id: `ext-${Date.now()}-${Math.random()}`,
      name: extraName.trim(),
      price: Math.max(0, Number(extraPrice) || 0),
    };
    const updated = activeTable.items.map((item) =>
      item.id === itemId
        ? { ...item, extras: [...(item.extras || []), newExtra] }
        : item
    );
    await db.restaurantTables.update(activeTable.id, { items: updated });
  };

  const handleRemoveExtraFromDish = async (itemId: string, extraId: string) => {
    if (!activeTable) return;
    const updated = activeTable.items.map((item) =>
      item.id === itemId
        ? {
            ...item,
            extras: (item.extras || []).filter((ex) => ex.id !== extraId),
          }
        : item
    );
    await db.restaurantTables.update(activeTable.id, { items: updated });
  };

  const handleRemoveDish = async (itemId: string) => {
    if (!activeTable) return;
    const updated = activeTable.items.filter((item) => item.id !== itemId);
    await db.restaurantTables.update(activeTable.id, { items: updated });
    setSelectedSplitItemIds((prev) => prev.filter((id) => id !== itemId));
  };

  // ==========================================
  // FLUJO DIRECTO DE COMANDA (COCINA vs BAR) SIN PRECIOS
  // ==========================================
  const handleSendKitchenCommand = async (
    targetStation: 'ALL' | 'COCINA' | 'BAR'
  ) => {
    if (!activeTable || activeTable.items.length === 0) return;

    const hasNewItems = activeTable.items.some(
      (i) => i.quantity > (i.sentQuantity || 0)
    );

    const itemsForCommand: InvoiceItem[] = activeTable.items
      .map((item) => {
        const st = item.station || 'COCINA';
        const diffQty = hasNewItems
          ? Math.max(0, item.quantity - (item.sentQuantity || 0))
          : item.quantity;
        return {
          ...item,
          station: st,
          quantity: diffQty,
        };
      })
      .filter((item) => {
        if (item.quantity <= 0) return false;
        if (targetStation === 'ALL') return true;
        return item.station === targetStation;
      });

    if (itemsForCommand.length === 0) {
      const fallbackStationItems = activeTable.items.filter(
        (i) =>
          targetStation === 'ALL' || (i.station || 'COCINA') === targetStation
      );
      if (fallbackStationItems.length === 0) {
        triggerToast(
          `No hay ítems de ${
            targetStation === 'BAR' ? 'Bar / Bebidas' : 'Cocina'
          } en esta mesa.`
        );
        return;
      }
      itemsForCommand.push(...fallbackStationItems);
    }

    const cocinaItems = itemsForCommand.filter(
      (i) => (i.station || 'COCINA') === 'COCINA'
    );
    const barItems = itemsForCommand.filter((i) => i.station === 'BAR');

    const nowIso = new Date().toISOString();
    const orderNumber = `${activeTable.name.replace(/\s+/g, '')}-${new Date().getMinutes()}${new Date().getSeconds()}`;

    const tickets: KitchenTicketBlock[] = [];
    if (cocinaItems.length > 0) {
      tickets.push({
        station: 'COCINA',
        tableName: activeTable.name,
        zone: activeTable.zone,
        waiterName: activeTable.waiterName || currentUser.name,
        guests: activeTable.guests || 1,
        orderNumber,
        orderType: activeTable.orderType || 'SALON',
        createdAt: nowIso,
        items: cocinaItems,
      });
    }
    if (barItems.length > 0) {
      tickets.push({
        station: 'BAR',
        tableName: activeTable.name,
        zone: activeTable.zone,
        waiterName: activeTable.waiterName || currentUser.name,
        guests: activeTable.guests || 1,
        orderNumber,
        orderType: activeTable.orderType || 'SALON',
        createdAt: nowIso,
        items: barItems,
      });
    }

    const updatedTableItems = activeTable.items.map((item) => {
      const st = item.station || 'COCINA';
      if (targetStation === 'ALL' || st === targetStation) {
        return { ...item, sentQuantity: item.quantity };
      }
      return item;
    });

    await db.restaurantTables.update(activeTable.id, {
      status: activeTable.status === 'LIBRE' ? 'OCUPADA' : activeTable.status,
      items: updatedTableItems,
    });

    await logAuditAction({
      user: currentUser,
      brandId: activeBrand.id,
      action: 'COMANDA_COCINA_BAR',
      details: `Comanda enviada en ${activeTable.name} (${itemsForCommand.length} líneas)`,
    });

    setPrintDoc({
      isFiscal: false,
      isKitchenOrder: true,
      autoPrint: true,
      kitchenTickets: tickets,
      brand: activeBrand,
      corporate,
      documentCode: `CMD-${orderNumber}`,
      defaultFormat: 'THERMAL_80MM',
      clientName: activeTable.name,
      createdAt: nowIso,
      items: itemsForCommand,
      subtotal: 0,
      itbisAmount: 0,
      totalAmount: 0,
      amountPaid: 0,
      balanceDue: 0,
    });
  };

  // ==========================================
  // TRANSFERIR / CAMBIAR DE MESA O UNIR MESAS
  // ==========================================
  const handleMoveOrMergeTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable || !targetTableId || targetTableId === activeTable.id) {
      return;
    }

    const destTable = tables.find((t) => t.id === targetTableId);
    if (!destTable) return;
    if (destTable.status === 'INACTIVA' || destTable.combinedWithTableId) {
      triggerToast('Selecciona una mesa activa y principal como destino.');
      return;
    }

    if (destTable.status === 'LIBRE' || destTable.items.length === 0) {
      await db.restaurantTables.update(destTable.id, {
        status: activeTable.status === 'LIBRE' ? 'OCUPADA' : activeTable.status,
        guests: activeTable.guests,
        waiterName: activeTable.waiterName,
        clientName: activeTable.clientName,
        clientRncOrCedula: activeTable.clientRncOrCedula,
        includeLegalTip: activeTable.includeLegalTip,
        exemptItbis: activeTable.exemptItbis ?? false,
        discountType: activeTable.discountType ?? 'PERCENT',
        discountValue: activeTable.discountValue ?? 0,
        appliedPromoCode: activeTable.appliedPromoCode ?? '',
        paidShares: activeTable.paidShares ?? 0,
        totalShares: activeTable.totalShares ?? 0,
        paidAmount: activeTable.paidAmount ?? 0,
        subAccounts: activeTable.subAccounts,
        orderType: activeTable.orderType || 'SALON',
        openedAt: activeTable.openedAt || new Date().toISOString(),
        items: activeTable.items,
      });
      await logAuditAction({
        user: currentUser,
        brandId: activeBrand.id,
        action: 'TRANSFERIR_MESA',
        details: `Cuenta transferida de ${activeTable.name} a ${destTable.name}`,
      });
      triggerToast(
        `Cuenta transferida de ${activeTable.name} a ${destTable.name}.`
      );
    } else {
      const activeHasPaidSubs = (activeTable.subAccounts || []).some(
        (s) => s.status === 'PAID'
      );
      const destHasPaidSubs = (destTable.subAccounts || []).some(
        (s) => s.status === 'PAID'
      );
      if (
        (activeTable.paidShares ?? 0) > 0 ||
        (destTable.paidShares ?? 0) > 0 ||
        activeHasPaidSubs ||
        destHasPaidSubs
      ) {
        triggerToast(
          'No se pueden unir mesas con partes o sub-cuentas ya cobradas.'
        );
        return;
      }
      const mergedItems = [...destTable.items, ...activeTable.items];
      await db.restaurantTables.update(destTable.id, {
        status: 'OCUPADA',
        guests: (destTable.guests || 1) + (activeTable.guests || 1),
        items: mergedItems,
      });
      await logAuditAction({
        user: currentUser,
        brandId: activeBrand.id,
        action: 'UNIR_MESAS',
        details: `${activeTable.name} unida con ${destTable.name}`,
      });
      triggerToast(
        `${activeTable.name} unida con ${destTable.name} (${mergedItems.length} líneas).`
      );
    }

    await releaseTableAndUncombine(activeTable);

    setShowMoveMergeModal(false);
    setSelectedTableId(destTable.id);
    setSelectedSplitItemIds([]);
  };

  // Emitir Pre-Cuenta
  const handlePreCuenta = async () => {
    if (!activeTable || activeTable.items.length === 0) return;

    await db.restaurantTables.update(activeTable.id, {
      status: 'PRE_CUENTA',
    });

    const ways = splitMode === 'PARTS' || hasPartialShares ? splitWays : 1;
    const voluntaryTipNum = Math.max(
      0,
      roundCurrency(Number(voluntaryTipInput) || 0)
    );
    const perPerson = roundCurrency(
      (tableTotals.totalAmount + voluntaryTipNum) / ways
    );

    setPrintDoc({
      isFiscal: false,
      brand: activeBrand,
      corporate,
      documentCode: `PRE-${activeTable.name.replace(/\s+/g, '')}`,
      customTitle: `PRE-CUENTA • ${activeTable.name.toUpperCase()}`,
      defaultFormat: 'THERMAL_80MM',
      clientName:
        activeTable.clientName || `${activeTable.name} (${activeTable.zone})`,
      clientRncOrCedula: activeTable.clientRncOrCedula,
      createdAt: new Date().toISOString(),
      items: activeTable.items,
      subtotal: tableTotals.netSubtotal,
      discountTotal: tableTotals.discountTotal,
      promoCodeApplied: appliedPromoCode || undefined,
      itbisAmount: tableTotals.itbisAmount,
      legalTipAmount: tableTotals.legalTipAmount,
      voluntaryTipAmount: voluntaryTipNum > 0 ? voluntaryTipNum : undefined,
      totalAmount: tableTotals.totalAmount,
      amountPaid: 0,
      balanceDue: 0,
      notes:
        ways > 1
          ? `Dividida entre ${ways} personas: ${formatMoney(perPerson)} c/u`
          : `Mesero: ${activeTable.waiterName || 'Salón'} • Comensales: ${
              activeTable.guests || 1
            }`,
    });
  };

  const openCheckoutWithMode = (
    mode: 'FULL' | 'PART_SHARE' | 'SELECTED_ITEMS'
  ) => {
    setErrorMsg(null);
    const hasPaidSubAccounts = (activeTable?.subAccounts || []).some(
      (s) => s.status === 'PAID'
    );
    if (hasPaidSubAccounts) {
      triggerToast(
        'Esta mesa tiene sub-cuentas cobradas. Cobra las sub-cuentas restantes desde Sub-Mesas.'
      );
      return;
    }
    if (hasPartialShares && mode !== 'PART_SHARE') {
      triggerToast(
        `La mesa tiene ${paidShares} de ${splitWays} partes cobradas. Complete las partes restantes o libere la mesa.`
      );
      return;
    }
    setActiveCheckoutSubAccountId(null);
    setCheckoutType(mode);
    setCashReceivedInput('');
    setNumpadTarget('CASH');
    setIsFiscal(!exemptItbisOnTable);
    if (activeTable) {
      setCustomCustomerName(
        activeTable.clientName && !activeTable.clientName.startsWith('Mesa')
          ? activeTable.clientName
          : 'Consumidor Final'
      );
      setCustomCustomerRnc(activeTable.clientRncOrCedula || '');
    }
    setShowCheckoutModal(true);
  };

  // Descuenta stock en catálogo (solo ítems físicos con stock numérico)
  const decrementStockForItems = async (lines: InvoiceItem[]) => {
    for (const line of lines) {
      if (!line.code) continue;
      const prod = brandMenu.find((p) => p.code === line.code);
      if (!prod || !prod.id || prod.isService) continue;
      const fresh = await db.catalogItems.get(prod.id);
      if (fresh && typeof fresh.stock === 'number') {
        await db.catalogItems.update(prod.id, {
          stock: Math.max(0, fresh.stock - line.quantity),
        });
      }
    }
  };

  const handleCloseTableAndPay = async () => {
    if (!activeTable || activeCheckoutItems.length === 0) return;
    setErrorMsg(null);

    const cleanRnc = customCustomerRnc.replace(/\D/g, '');
    if (isFiscal && cleanRnc.length !== 9 && cleanRnc.length !== 11) {
      setErrorMsg(
        'Para facturar con Comprobante Fiscal (NCF) debe ingresar un RNC (9 dígitos) o Cédula (11 dígitos) válido.'
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const voluntaryTipNum = Math.max(
        0,
        roundCurrency(Number(voluntaryTipInput) || 0)
      );

      const issued = await issueDocumentTransaction({
        brandId: activeBrand.id,
        moduleUsed: 'RESTAURANT_MODULE',
        isFiscal,
        ncfType: isFiscal ? ncfType : undefined,
        internalDocTitle: 'RECIBO_DE_PAGO',
        customerName: customCustomerName.trim() || 'Consumidor Final',
        customerRncOrCedula: isFiscal ? cleanRnc : undefined,
        customerPhone: customCustomerPhone.trim() || undefined,
        paymentMethod,
        items: activeCheckoutItems,
        includeLegalTip: activeTable.includeLegalTip,
        voluntaryTipAmount: voluntaryTipNum > 0 ? voluntaryTipNum : undefined,
        depositPercentage: 100,
        globalDiscount: checkoutGlobalDiscount,
        forceZeroTaxes: !isFiscal || exemptItbisOnTable,
        exactTotalOverride: checkoutExactTotalOverride,
      });

      await logAuditAction({
        user: currentUser,
        brandId: activeBrand.id,
        action: 'COBRO_RESTAURANTE',
        details: `${activeTable.name} • ${issued.documentCode} • Total RD$ ${issued.totalAmount}${
          voluntaryTipNum > 0
            ? ` (+Propina Extra Mesero RD$ ${voluntaryTipNum})`
            : ''
        } (Mesero: ${activeTable.waiterName})`,
      });

      if (checkoutType === 'SUB_ACCOUNT' && activeCheckoutSubAccountId) {
        const subs = ensureMaterializedSubAccounts(activeTable);
        const nextSubs: TableSubAccount[] = subs.map((s) =>
          s.id === activeCheckoutSubAccountId
            ? {
                ...s,
                status: 'PAID',
                paidDocCode: issued.documentCode,
                paidAmount: issued.totalAmount,
              }
            : s
        );
        const nextPaidAmount = roundCurrency(
          (activeTable.paidAmount ?? 0) + issued.totalAmount
        );
        const paidSub = nextSubs.find(
          (s) => s.id === activeCheckoutSubAccountId
        );

        const postSummary = computeSubAccountBreakdowns({
          items: effectiveTableItems,
          subAccounts: nextSubs,
          isFiscal: !exemptItbisOnTable,
          includeLegalTip: activeTable.includeLegalTip ?? true,
          globalDiscount: computedGlobalDiscount,
          alreadyPaidAmount: nextPaidAmount,
        });
        const remainingOpenWithItems = postSummary.breakdowns.filter(
          (b) => b.subAccount.status === 'OPEN' && b.lines.length > 0
        ).length;

        if (
          postSummary.unassignedItems.length === 0 &&
          remainingOpenWithItems === 0
        ) {
          await decrementStockForItems(activeTable.items);
          await releaseTableAndUncombine(activeTable);
          setPromoCodeInput('');
          setSelectedSplitItemIds([]);
          setActiveCheckoutSubAccountId(null);
          setViewMode('FLOOR_PLAN');
          triggerToast(
            `Todas las sub-cuentas cobradas: ${activeTable.name} liberada.`
          );
        } else {
          await db.restaurantTables.update(activeTable.id, {
            status: 'PRE_CUENTA',
            subAccounts: nextSubs,
            paidAmount: nextPaidAmount,
          });
          setActiveCheckoutSubAccountId(null);
          triggerToast(
            `Sub-cuenta "${paidSub?.name || 'Cliente'}" cobrada (${issued.documentCode}).`
          );
        }
      } else if (checkoutType === 'SELECTED_ITEMS') {
        await decrementStockForItems(activeCheckoutItems);
        const remainingItems = activeTable.items.filter(
          (i) => !selectedSplitItemIds.includes(i.id)
        );
        if (remainingItems.length > 0) {
          await db.restaurantTables.update(activeTable.id, {
            status: 'OCUPADA',
            items: remainingItems,
          });
        } else {
          await releaseTableAndUncombine(activeTable);
          setViewMode('FLOOR_PLAN');
        }
        setSelectedSplitItemIds([]);
      } else if (checkoutType === 'PART_SHARE') {
        const nextPaidShares = paidShares + 1;
        const nextPaidAmount = roundCurrency(
          (activeTable.paidAmount ?? 0) + issued.totalAmount
        );
        if (nextPaidShares >= splitWays) {
          await decrementStockForItems(activeTable.items);
          await releaseTableAndUncombine(activeTable);
          setPromoCodeInput('');
          setSelectedSplitItemIds([]);
          setViewMode('FLOOR_PLAN');
          triggerToast(
            `Última parte (${splitWays}/${splitWays}) cobrada: ${activeTable.name} liberada.`
          );
        } else {
          await db.restaurantTables.update(activeTable.id, {
            status: 'PRE_CUENTA',
            paidShares: nextPaidShares,
            totalShares: splitWays,
            paidAmount: nextPaidAmount,
          });
          triggerToast(
            `Parte ${nextPaidShares}/${splitWays} cobrada. Faltan ${
              splitWays - nextPaidShares
            }.`
          );
        }
      } else {
        await decrementStockForItems(activeTable.items);
        await releaseTableAndUncombine(activeTable);
        setPromoCodeInput('');
        setViewMode('FLOOR_PLAN');
      }

      setVoluntaryTipInput('');
      setCashReceivedInput('');
      setShowCheckoutModal(false);

      const seqUsed = isFiscal
        ? ncfSequences.find((s) => s.type === ncfType)
        : undefined;

      setPrintDoc({
        isFiscal: issued.isFiscal,
        brand: activeBrand,
        corporate,
        ncfSequence: seqUsed,
        documentCode: issued.documentCode,
        internalDocTitle: 'RECIBO_DE_PAGO',
        authorizationNo: issued.authorizationNo,
        expirationDate: issued.expirationDate,
        clientName: issued.customerName,
        clientRncOrCedula: issued.customerRncOrCedula,
        clientPhone: customCustomerPhone,
        createdAt: issued.createdAt,
        items: issued.items,
        subtotal: issued.subtotal,
        discountTotal: issued.discountTotal,
        promoCodeApplied: appliedPromoCode || undefined,
        itbisAmount: issued.itbisAmount,
        legalTipAmount: issued.legalTipAmount,
        voluntaryTipAmount: issued.voluntaryTipAmount,
        totalAmount: issued.totalAmount,
        amountPaid: issued.amountPaid,
        balanceDue: 0,
        notes: `${activeTable.name} (${activeTable.zone}) • Mesero: ${activeTable.waiterName} • Pago: ${paymentMethod}`,
      });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Error al facturar la cuenta de la mesa.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMarkTableFree = async () => {
    if (!activeTable) return;
    await releaseTableAndUncombine(activeTable);
    await logAuditAction({
      user: currentUser,
      brandId: activeBrand.id,
      action: 'LIBERAR_MESA',
      details: `${activeTable.name} liberada/vaciada por ${currentUser.name}`,
    });
    setSelectedSplitItemIds([]);
    setConfirmClearModal(false);
    setViewMode('FLOOR_PLAN');
    triggerToast(`${activeTable.name} liberada correctamente.`);
  };

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col lg:overflow-hidden">
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-semibold shadow-2xl">
          {toastMsg}
        </div>
      )}

      {viewMode === 'FLOOR_PLAN' ? (
        <SpatialFloorPlan
          tables={tables}
          selectedZone={selectedZone}
          onSelectZone={setSelectedZone}
          selectedTableId={activeTable?.id || selectedTableId}
          nowTick={nowTick}
          initialFloorMode={floorLaunchMode}
          initialCombineSelection={floorCombineSelection}
          onClearInitialMode={() => {
            setFloorLaunchMode('NORMAL');
            setFloorCombineSelection([]);
          }}
          onSelectTable={(table) => {
            if (table.status === 'INACTIVA') {
              setReactivateTableCandidate(table);
              return;
            }
            if (table.combinedWithTableId) {
              const host = tables.find(
                (t) => t.id === table.combinedWithTableId
              );
              if (host) {
                setSelectedTableId(host.id);
                setSelectedSplitItemIds([]);
                setMobileSectionTab('MENU');
                setViewMode('ORDER_STATION');
                triggerToast(`Abriendo cuenta combinada en ${host.name}`);
                return;
              }
            }
            setSelectedTableId(table.id);
            setSelectedSplitItemIds([]);
            setMobileSectionTab('MENU');
            setViewMode('ORDER_STATION');
          }}
          onCombineTables={handleCombineTables}
          onSeparateCombinedTables={handleSeparateCombinedTables}
          onToggleTableDisabled={(table) => handleToggleTableDisabled(table)}
          onQuickTakeout={handleQuickTakeoutOrder}
          onOpenCashShift={() => setCashShiftOpen(true)}
          onOpenNewTable={() => setShowNewTableModal(true)}
        />
      ) : (
        <OrderStation
          activeTable={activeTable}
          combinedTableNames={combinedTableNames}
          tablesCount={tables.length}
          isAdmin={isAdmin}
          menuCategories={menuCategories}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          menuSearch={menuSearch}
          onChangeMenuSearch={setMenuSearch}
          filteredMenuItems={filteredMenuItems}
          mobileSectionTab={mobileSectionTab}
          onChangeMobileSectionTab={setMobileSectionTab}
          onBackToFloor={() => {
            setFloorLaunchMode('NORMAL');
            setFloorCombineSelection([]);
            setViewMode('FLOOR_PLAN');
          }}
          onOpenCashShift={() => setCashShiftOpen(true)}
          onAddDishToTable={handleAddDishToTable}
          onOpenTable={handleOpenTable}
          onUpdateTableMeta={handleUpdateTableMeta}
          onChangeOrderType={handleChangeOrderType}
          onOpenMoveMerge={() => {
            if (!activeTable) return;
            const other = tables.find(
              (t) =>
                t.id !== activeTable.id &&
                t.status !== 'INACTIVA' &&
                !t.combinedWithTableId
            );
            setTargetTableId(other?.id || '');
            setShowMoveMergeModal(true);
          }}
          onStartCombineFromTable={() => {
            if (!activeTable) return;
            if (hasPartialShares) {
              triggerToast(
                'No se pueden combinar mesas con pagos divididos en curso.'
              );
              return;
            }
            setFloorLaunchMode('COMBINE');
            setFloorCombineSelection([activeTable.id]);
            setViewMode('FLOOR_PLAN');
          }}
          onSeparateCombinedTables={() => {
            if (activeTable) {
              void handleSeparateCombinedTables(activeTable.id);
            }
          }}
          onToggleDisableTable={() => {
            if (activeTable) {
              void handleToggleTableDisabled(activeTable);
            }
          }}
          onOpenConfirmClear={() => setConfirmClearModal(true)}
          onOpenConfirmDelete={() => setConfirmDeleteTableModal(true)}
          onUpdateDishQty={handleUpdateDishQty}
          onUpdateDishField={handleUpdateDishField}
          onAddExtraToDish={handleAddExtraToDish}
          onRemoveExtraFromDish={handleRemoveExtraFromDish}
          onRemoveDish={handleRemoveDish}
          subAccounts={activeSubAccounts}
          subAccountSummary={subAccountSummary}
          onInitOrSyncSubAccounts={(targetCount) =>
            void handleInitOrSyncSubAccounts(targetCount)
          }
          onAddSubAccount={() => void handleAddSubAccount()}
          onRenameSubAccount={(subId, name) =>
            void handleRenameSubAccount(subId, name)
          }
          onRemoveSubAccount={(subId) => void handleRemoveSubAccount(subId)}
          onMergeSubAccountsIntoGroup={(subIds, groupName) =>
            void handleMergeSubAccountsIntoGroup(subIds, groupName)
          }
          onUngroupSubAccount={(groupId) =>
            void handleUngroupSubAccount(groupId)
          }
          onToggleItemSubAccount={(itemId, subId) =>
            void handleToggleItemSubAccount(itemId, subId)
          }
          onAssignItemToSubAccount={(itemId, subId, mode) =>
            void handleAssignItemToSubAccount(itemId, subId, mode)
          }
          onAssignItemToAllOpenSubAccounts={(itemId) =>
            void handleAssignItemToAllOpenSubAccounts(itemId)
          }
          onSplitLineUnits={(itemId) => void handleSplitLineUnits(itemId)}
          onPreCuentaSubAccount={(subId) =>
            void handlePreCuentaSubAccount(subId)
          }
          onCheckoutSubAccount={openCheckoutForSubAccount}
          splitMode={splitMode}
          onChangeSplitMode={setSplitMode}
          splitCount={splitCount}
          onChangeSplitCount={setSplitCount}
          splitWays={splitWays}
          paidShares={paidShares}
          hasPartialShares={hasPartialShares}
          partSharePreviewAmount={partSharePreviewAmount}
          selectedSplitItemIds={selectedSplitItemIds}
          onToggleSplitItem={(itemId) =>
            setSelectedSplitItemIds((prev) =>
              prev.includes(itemId)
                ? prev.filter((id) => id !== itemId)
                : [...prev, itemId]
            )
          }
          splitSelectedItems={splitSelectedItems}
          promoCodeInput={promoCodeInput}
          onChangePromoCodeInput={setPromoCodeInput}
          onApplyPromoCode={handleApplyPromoCode}
          appliedPromoCode={appliedPromoCode}
          globalDiscountType={globalDiscountType}
          globalDiscountVal={globalDiscountVal}
          exemptItbisOnTable={exemptItbisOnTable}
          onToggleZeroTaxesQuick={handleToggleZeroTaxesQuick}
          tableTotals={tableTotals}
          pendingUnsentCount={pendingUnsentCount}
          onSendKitchenCommand={handleSendKitchenCommand}
          onPreCuenta={handlePreCuenta}
          onOpenCheckout={openCheckoutWithMode}
        />
      )}

      {/* MODAL CONFIRMAR ELIMINAR MESA DEL MAPA (SOLO ADMIN) */}
      {confirmDeleteTableModal && activeTable && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full border border-slate-200 shadow-2xl overflow-hidden text-slate-900">
            <div className="p-4 bg-[#0F141F] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Eliminar {activeTable.name} del Mapa
              </h3>
              <button
                type="button"
                onClick={() => setConfirmDeleteTableModal(false)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-xs text-slate-600 space-y-2">
              <p>
                ¿Deseas eliminar permanentemente la{' '}
                <strong>{activeTable.name}</strong> ({activeTable.zone}) del
                mapa del restaurante?
              </p>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTableModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDeleteTable}
                className="min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Eliminar Mesa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CAMBIAR / UNIR MESAS */}
      {showMoveMergeModal && activeTable && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleMoveOrMergeTable}
            className="bg-white rounded-2xl max-w-sm w-full border border-slate-200 shadow-2xl overflow-hidden text-slate-900"
          >
            <div className="p-4 bg-[#0F141F] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">
                  Cambiar o Unir Mesa • {activeTable.name}
                </h3>
                <p className="text-[11px] text-slate-300">
                  Si eliges una mesa libre se transfiere; si está ocupada se
                  fusionan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMoveMergeModal(false)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <label className="block text-[11px] font-bold uppercase text-slate-500">
                Seleccionar Mesa Destino
              </label>
              <select
                value={targetTableId}
                onChange={(e) => setTargetTableId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
              >
                {tables
                  .filter(
                    (t) =>
                      t.id !== activeTable.id &&
                      t.status !== 'INACTIVA' &&
                      !t.combinedWithTableId
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.zone}) —{' '}
                      {t.status === 'LIBRE'
                        ? 'LIBRE (Transferir cuenta)'
                        : 'OCUPADA (Unir cuentas)'}
                    </option>
                  ))}
              </select>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMoveMergeModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[48px] px-4 rounded-xl bg-slate-900 text-white text-xs font-bold"
              >
                Confirmar Cambio / Unión
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL REACTIVAR MESA INACTIVA */}
      {reactivateTableCandidate && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full border border-slate-200 shadow-2xl overflow-hidden text-slate-900">
            <div className="p-4 bg-[#0F141F] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Power className="w-4 h-4 text-teal-400" />
                <h3 className="text-sm font-bold">
                  {reactivateTableCandidate.name} está desactivada
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReactivateTableCandidate(null)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-xs text-slate-600 space-y-2">
              <p>
                Esta mesa ({reactivateTableCandidate.zone},{' '}
                {reactivateTableCandidate.capacity} sillas) se encuentra{' '}
                <strong>INACTIVA</strong> ({reactivateTableCandidate.disabledReason || 'Fuera de servicio'}) para no recibir comandas sin borrarla del mapa.
              </p>
              <p className="text-[11px] text-slate-500">
                ¿Deseas reactivarla y marcarla como <strong>LIBRE</strong> ahora?
              </p>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReactivateTableCandidate(null)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleToggleTableDisabled(reactivateTableCandidate)
                }
                className="min-h-[48px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Power className="w-4 h-4" />
                <span>Reactivar Mesa</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMAR LIBERAR / VACIAR MESA */}
      {confirmClearModal && activeTable && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full border border-slate-200 shadow-2xl overflow-hidden text-slate-900">
            <div className="p-4 bg-[#0F141F] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Liberar / Vaciar {activeTable.name}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmClearModal(false)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-xs text-slate-600 space-y-2">
              <p>
                ¿Estás seguro de que deseas vaciar y marcar como{' '}
                <strong>LIBRE</strong> la <strong>{activeTable.name}</strong>?
              </p>
              <p className="text-[11px] text-slate-400">
                Úsalo cuando los clientes se retiran sin consumir o tras haber
                cobrado todas las partes divididas.
              </p>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleMarkTableFree}
                className="min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Sí, Liberar Mesa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL NUEVA MESA */}
      {showNewTableModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTable}
            className="bg-white rounded-2xl max-w-sm w-full border border-slate-200 shadow-2xl overflow-hidden text-slate-900"
          >
            <div className="p-4 bg-[#0F141F] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Agregar Nueva Mesa</h3>
              <button
                type="button"
                onClick={() => setShowNewTableModal(false)}
                className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Nombre / Número de Mesa
                </label>
                <input
                  type="text"
                  required
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  placeholder="Ej: Mesa 09 o VIP-03"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Zona
                  </label>
                  <select
                    value={newTableZone}
                    onChange={(e) =>
                      setNewTableZone(e.target.value as RestaurantZone)
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                  >
                    <option value="SALON">SALON</option>
                    <option value="TERRAZA">TERRAZA</option>
                    <option value="VIP">VIP</option>
                    <option value="EVENTOS">EVENTOS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Capacidad (Pers.)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={newTableCapacity}
                    onChange={(e) =>
                      setNewTableCapacity(Number(e.target.value))
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono font-bold"
                  />
                </div>
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewTableModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[48px] px-4 rounded-xl bg-slate-900 text-white text-xs font-bold"
              >
                Guardar Mesa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL DE COBRO 2 COLUMNAS (max-w-2xl) CON TOUCHNUMPAD */}
      {showCheckoutModal && activeTable && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col border border-slate-200 shadow-2xl overflow-hidden text-slate-900">
            <div className="shrink-0 p-4 bg-[#0F141F] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold truncate">
                  {checkoutType === 'SUB_ACCOUNT'
                    ? `Facturar ${
                        activeSubBreakdown?.subAccount.name || 'Sub-Cuenta'
                      } • ${activeTable.name}`
                    : checkoutType === 'SELECTED_ITEMS'
                      ? `Facturar Platos Seleccionados • ${activeTable.name}`
                      : checkoutType === 'PART_SHARE'
                        ? `Facturar Parte ${paidShares + 1}/${splitWays} • ${activeTable.name}`
                        : `Facturar Cuenta Completa • ${activeTable.name}`}
                </h3>
                <p className="text-xs text-slate-300 tabular-nums font-mono mt-0.5">
                  Total a cobrar: {formatMoney(checkoutTotals.totalAmount)}
                  {(isLastPartShare || checkoutExactTotalOverride !== undefined) && (
                    <span className="ml-2 text-emerald-300 font-semibold">
                      (Saldo exacto restante)
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="min-h-[44px] px-3.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 text-xs font-bold transition-colors shrink-0 cursor-pointer"
              >
                Cerrar
              </button>
            </div>

            {(() => {
              const tipNum = Math.max(0, Number(voluntaryTipInput) || 0);
              const totalDue = roundCurrency(
                checkoutTotals.totalAmount + tipNum
              );
              const received = Number(cashReceivedInput) || 0;
              const change =
                received > totalDue ? roundCurrency(received - totalDue) : 0;
              const showCash = paymentMethod === 'EFECTIVO';

              return (
                <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
                  {errorMsg && (
                    <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                      {errorMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                    {/* Columna Izquierda: Fiscal, Propina, Cliente, Método, Resumen */}
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setIsFiscal(false)}
                          className={`min-h-[44px] px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            !isFiscal
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>Interno (0%)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsFiscal(true);
                            patchActiveTable({ exemptItbis: false });
                          }}
                          className={`min-h-[44px] px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            isFiscal
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Con NCF (+18%)</span>
                        </button>
                      </div>

                      {isFiscal && (
                        <div className="grid grid-cols-2 gap-1.5">
                          {(['B02', 'B01'] as NCFType[]).map((type) => (
                            <button
                              key={type}
                              type="button"
                              onClick={() => setNcfType(type)}
                              className={`min-h-[44px] rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                ncfType === type
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {type === 'B01'
                                ? 'B01 • Crédito Fiscal'
                                : 'B02 • Consumo'}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between px-3 min-h-[44px] rounded-xl bg-amber-50 border border-amber-200 text-xs">
                        <label className="flex items-center gap-2 font-semibold text-amber-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeTable.includeLegalTip}
                            onChange={(e) =>
                              handleUpdateTableMeta({
                                includeLegalTip: e.target.checked,
                              })
                            }
                            className="rounded accent-amber-600"
                          />
                          <span>10% Propina Legal</span>
                        </label>
                        <span className="font-mono font-bold text-amber-900 tabular-nums">
                          {formatMoney(checkoutTotals.legalTipAmount)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                        <label className="font-semibold text-slate-700">
                          Propina Extra (RD$):
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={50}
                          value={voluntaryTipInput}
                          onFocus={() => setNumpadTarget('TIP')}
                          onChange={(e) => setVoluntaryTipInput(e.target.value)}
                          placeholder="0.00"
                          className={`w-28 min-h-[38px] px-2.5 rounded-lg border bg-white text-right font-mono font-bold text-slate-900 text-xs ${
                            numpadTarget === 'TIP'
                              ? 'border-emerald-500 ring-1 ring-emerald-400'
                              : 'border-slate-300'
                          }`}
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Comensal / Cliente
                        </label>
                        <input
                          type="text"
                          value={customCustomerName}
                          onChange={(e) =>
                            setCustomCustomerName(e.target.value)
                          }
                          placeholder="Nombre o Razón Social"
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={customCustomerRnc}
                            onChange={(e) => {
                              setCustomCustomerRnc(e.target.value);
                              setErrorMsg(null);
                            }}
                            placeholder={
                              isFiscal ? 'RNC / Cédula *' : 'RNC o Cédula'
                            }
                            className={`min-h-[44px] px-3 rounded-xl border text-xs font-mono ${
                              isFiscal &&
                              customCustomerRnc.replace(/\D/g, '').length !==
                                9 &&
                              customCustomerRnc.replace(/\D/g, '').length !== 11
                                ? 'border-amber-400 bg-amber-50/40'
                                : 'border-slate-200'
                            }`}
                          />
                          <input
                            type="text"
                            value={customCustomerPhone}
                            onChange={(e) =>
                              setCustomCustomerPhone(e.target.value)
                            }
                            placeholder="WhatsApp"
                            className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-mono"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                          Método de Pago
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              {
                                id: 'EFECTIVO',
                                label: 'Efectivo',
                                icon: Banknote,
                              },
                              {
                                id: 'TARJETA',
                                label: 'Tarjeta',
                                icon: CreditCard,
                              },
                              {
                                id: 'TRANSFERENCIA',
                                label: 'Transf.',
                                icon: Landmark,
                              },
                            ] as const
                          ).map((m) => {
                            const Icon = m.icon;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setPaymentMethod(m.id)}
                                className={`min-h-[48px] px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                  paymentMethod === m.id
                                    ? 'bg-emerald-50 border-emerald-600 text-emerald-900 shadow-xs'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                                <span>{m.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Resumen de Pago y Devuelta */}
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200">
                          <span className="text-[10px] font-semibold text-slate-500 block">
                            Total Final
                          </span>
                          <span className="font-mono font-extrabold text-slate-900 tabular-nums">
                            {formatMoney(totalDue)}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                          <span className="text-[10px] font-semibold text-slate-500 block">
                            Recibido
                          </span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {formatMoney(showCash ? received : totalDue)}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200">
                          <span className="text-[10px] font-semibold text-teal-700 block">
                            Devuelta
                          </span>
                          <span className="font-mono font-extrabold text-teal-900 tabular-nums">
                            {formatMoney(showCash ? change : 0)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Columna Derecha: TouchNumpad */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs font-bold">
                        {showCash && (
                          <button
                            type="button"
                            onClick={() => setNumpadTarget('CASH')}
                            className={`flex-1 min-h-[44px] rounded-lg transition-all cursor-pointer ${
                              numpadTarget === 'CASH'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-500'
                            }`}
                          >
                            Efectivo Recibido
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNumpadTarget('TIP')}
                          className={`flex-1 min-h-[44px] rounded-lg transition-all cursor-pointer ${
                            numpadTarget === 'TIP' || !showCash
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          Propina Voluntaria
                        </button>
                      </div>

                      {showCash && numpadTarget === 'CASH' ? (
                        <TouchNumpad
                          value={cashReceivedInput}
                          onChange={setCashReceivedInput}
                          exactAmount={totalDue}
                          label="Teclado Táctil — Efectivo Recibido"
                        />
                      ) : (
                        <TouchNumpad
                          value={voluntaryTipInput}
                          onChange={setVoluntaryTipInput}
                          quickBills={[50, 100, 200, 500, 1000]}
                          label="Teclado Táctil — Propina Voluntaria"
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="shrink-0 p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCloseTableAndPay}
                disabled={isSubmitting}
                className="min-h-[48px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {isSubmitting ? 'Procesando...' : 'Emitir Comprobante'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BARRA FLOTANTE INFERIOR EN MÓVIL DENTRO DE LA ESTACIÓN DE MENÚ */}
      {viewMode === 'ORDER_STATION' &&
        mobileSectionTab === 'MENU' &&
        activeTable &&
        activeTable.items.length > 0 && (
          <div className="fixed bottom-16 inset-x-3 z-30 lg:hidden bg-[#0F141F] border border-white/15 text-white rounded-2xl p-3 shadow-2xl flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-bold text-amber-400 block truncate">
                {activeTable.name} • {activeTable.items.length} ítems
              </span>
              <span className="text-sm font-mono font-extrabold text-white tabular-nums">
                {formatMoney(tableTotals.totalAmount)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleSendKitchenCommand('ALL')}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Comandar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSectionTab('BILL');
                  openCheckoutWithMode(
                    hasPartialShares ? 'PART_SHARE' : 'FULL'
                  );
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Cobrar</span>
              </button>
            </div>
          </div>
        )}

      <CashShiftModal
        open={cashShiftOpen}
        onClose={() => setCashShiftOpen(false)}
        activeBrand={activeBrand}
        corporate={corporate}
        onPrintReport={(report) => setPrintDoc(report)}
        onToast={triggerToast}
      />

      {printDoc && (
        <InvoicePrintModal data={printDoc} onClose={() => setPrintDoc(null)} />
      )}
    </div>
  );
};
