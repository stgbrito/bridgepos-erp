import { type InvoiceItem, type TableSubAccount } from '../../db/db';
import {
  calculateInvoiceTotals,
  type FiscalCalculationResult,
  roundCurrency,
} from '../../services/fiscalService';

export interface SubAccountColorTheme {
  label: string;
  dot: string;
  pillActive: string;
  pillIdle: string;
  cardBorder: string;
  cardBg: string;
  textAccent: string;
}

export const SUB_ACCOUNT_COLORS: SubAccountColorTheme[] = [
  {
    label: 'Esmeralda',
    dot: 'bg-emerald-400',
    pillActive: 'bg-emerald-500 text-slate-950 border-emerald-400',
    pillIdle: 'bg-slate-800/80 text-slate-300 border-white/10 hover:border-emerald-400/50',
    cardBorder: 'border-emerald-500/35',
    cardBg: 'bg-emerald-950/15',
    textAccent: 'text-emerald-300',
  },
  {
    label: 'Cielo',
    dot: 'bg-sky-400',
    pillActive: 'bg-sky-400 text-slate-950 border-sky-300',
    pillIdle: 'bg-slate-800/80 text-slate-300 border-white/10 hover:border-sky-400/50',
    cardBorder: 'border-sky-500/35',
    cardBg: 'bg-sky-950/15',
    textAccent: 'text-sky-300',
  },
  {
    label: 'Ámbar',
    dot: 'bg-amber-400',
    pillActive: 'bg-amber-400 text-slate-950 border-amber-300',
    pillIdle: 'bg-slate-800/80 text-slate-300 border-white/10 hover:border-amber-400/50',
    cardBorder: 'border-amber-500/35',
    cardBg: 'bg-amber-950/15',
    textAccent: 'text-amber-300',
  },
  {
    label: 'Coral',
    dot: 'bg-rose-400',
    pillActive: 'bg-rose-400 text-slate-950 border-rose-300',
    pillIdle: 'bg-slate-800/80 text-slate-300 border-white/10 hover:border-rose-400/50',
    cardBorder: 'border-rose-500/35',
    cardBg: 'bg-rose-950/15',
    textAccent: 'text-rose-300',
  },
  {
    label: 'Teal',
    dot: 'bg-teal-400',
    pillActive: 'bg-teal-400 text-slate-950 border-teal-300',
    pillIdle: 'bg-slate-800/80 text-slate-300 border-white/10 hover:border-teal-400/50',
    cardBorder: 'border-teal-500/35',
    cardBg: 'bg-teal-950/15',
    textAccent: 'text-teal-300',
  },
  {
    label: 'Naranja',
    dot: 'bg-orange-400',
    pillActive: 'bg-orange-400 text-slate-950 border-orange-300',
    pillIdle: 'bg-slate-800/80 text-slate-300 border-white/10 hover:border-orange-400/50',
    cardBorder: 'border-orange-500/35',
    cardBg: 'bg-orange-950/15',
    textAccent: 'text-orange-300',
  },
  {
    label: 'Cian',
    dot: 'bg-cyan-400',
    pillActive: 'bg-cyan-400 text-slate-950 border-cyan-300',
    pillIdle: 'bg-slate-800/80 text-slate-300 border-white/10 hover:border-cyan-400/50',
    cardBorder: 'border-cyan-500/35',
    cardBg: 'bg-cyan-950/15',
    textAccent: 'text-cyan-300',
  },
  {
    label: 'Lima',
    dot: 'bg-lime-400',
    pillActive: 'bg-lime-400 text-slate-950 border-lime-300',
    pillIdle: 'bg-slate-800/80 text-slate-300 border-white/10 hover:border-lime-400/50',
    cardBorder: 'border-lime-500/35',
    cardBg: 'bg-lime-950/15',
    textAccent: 'text-lime-300',
  },
];

export function getSubAccountColor(colorIndex: number): SubAccountColorTheme {
  const idx = Math.abs(colorIndex) % SUB_ACCOUNT_COLORS.length;
  return SUB_ACCOUNT_COLORS[idx];
}

export function buildDefaultSubAccounts(guests: number): TableSubAccount[] {
  const count = Math.max(2, Math.min(20, guests || 2));
  return Array.from({ length: count }).map((_, idx) => ({
    id: `sub-p-${idx + 1}`,
    name: `Persona ${idx + 1}`,
    colorIndex: idx % SUB_ACCOUNT_COLORS.length,
    isGroup: false,
    status: 'OPEN',
  }));
}

export interface SubAccountAssignedLine {
  sourceItem: InvoiceItem;
  virtualItem: InvoiceItem;
  shareCount: number;
  lineTotal: number;
}

export interface SubAccountBreakdown {
  subAccount: TableSubAccount;
  lines: SubAccountAssignedLine[];
  virtualItems: InvoiceItem[];
  rawGross: number;
  allocatedDiscount: number;
  totals: FiscalCalculationResult;
  isFinalUnpaid: boolean;
  exactRemainingTotal: number | undefined;
}

export interface SubAccountSplitSummary {
  breakdowns: SubAccountBreakdown[];
  byId: Record<string, SubAccountBreakdown>;
  unassignedItems: InvoiceItem[];
  fullTableTotals: FiscalCalculationResult;
  openCount: number;
  paidCount: number;
}

export function computeSubAccountBreakdowns(params: {
  items: InvoiceItem[];
  subAccounts: TableSubAccount[];
  isFiscal: boolean;
  includeLegalTip: boolean;
  globalDiscount: number;
  alreadyPaidAmount: number;
  forceZeroTaxes?: boolean;
}): SubAccountSplitSummary {
  const {
    items,
    subAccounts,
    isFiscal,
    includeLegalTip,
    globalDiscount,
    alreadyPaidAmount,
    forceZeroTaxes,
  } = params;

  const validSubIds = new Set(subAccounts.map((s) => s.id));
  const normalizedItems: InvoiceItem[] = items.map((i) =>
    i.isCourtesy ? { ...i, unitPrice: 0, discount: 0, extras: [] } : i
  );

  const fullTableTotals = calculateInvoiceTotals(normalizedItems, {
    isFiscal,
    includeLegalTip,
    depositPercentage: 100,
    globalDiscount,
    forceZeroTaxes,
  });

  const unassignedItems: InvoiceItem[] = [];
  const rawPerSub = new Map<
    string,
    { lines: SubAccountAssignedLine[]; rawGross: number }
  >();
  for (const sub of subAccounts) {
    rawPerSub.set(sub.id, { lines: [], rawGross: 0 });
  }

  for (const item of items) {
    const assignees = Array.from(
      new Set(
        (item.assignedSubAccountIds || []).filter((id) => validSubIds.has(id))
      )
    );
    if (assignees.length === 0) {
      unassignedItems.push(item);
      continue;
    }

    const shareCount = assignees.length;
    const extrasSum = item.isCourtesy
      ? 0
      : (item.extras || []).reduce((s, e) => s + e.price, 0);
    const effectiveUnit = item.isCourtesy ? 0 : item.unitPrice + extrasSum;
    const shareUnitPrice = roundCurrency(effectiveUnit / shareCount);
    const shareDiscount = item.isCourtesy
      ? 0
      : roundCurrency((item.discount || 0) / shareCount);
    const lineTotal = Math.max(
      0,
      roundCurrency(item.quantity * shareUnitPrice - shareDiscount)
    );

    const shareLabel = shareCount > 1 ? ` (1/${shareCount})` : '';
    const virtualItem: InvoiceItem = {
      ...item,
      extras: [],
      description: `${item.description}${shareLabel}`,
      unitPrice: shareUnitPrice,
      discount: shareDiscount,
    };

    for (const subId of assignees) {
      const bucket = rawPerSub.get(subId);
      if (!bucket) continue;
      bucket.lines.push({
        sourceItem: item,
        virtualItem,
        shareCount,
        lineTotal,
      });
      bucket.rawGross = roundCurrency(bucket.rawGross + lineTotal);
    }
  }

  const totalAssignedGross = Array.from(rawPerSub.values()).reduce(
    (sum, b) => roundCurrency(sum + b.rawGross),
    0
  );

  const openNonEmptySubs = subAccounts.filter((s) => {
    if (s.status !== 'OPEN') return false;
    const b = rawPerSub.get(s.id);
    return Boolean(b && b.lines.length > 0);
  });
  const onlyOneOpenRemains =
    unassignedItems.length === 0 && openNonEmptySubs.length === 1;
  const remainingTableTotal = Math.max(
    0,
    roundCurrency(fullTableTotals.totalAmount - alreadyPaidAmount)
  );

  const breakdowns: SubAccountBreakdown[] = [];
  const byId: Record<string, SubAccountBreakdown> = {};

  for (const sub of subAccounts) {
    const bucket = rawPerSub.get(sub.id) || { lines: [], rawGross: 0 };
    const virtualItems = bucket.lines.map((l) => l.virtualItem);
    const allocatedDiscount =
      totalAssignedGross > 0 && globalDiscount > 0
        ? roundCurrency(globalDiscount * (bucket.rawGross / totalAssignedGross))
        : 0;

    const isFinalUnpaid =
      onlyOneOpenRemains && openNonEmptySubs[0]?.id === sub.id;
    const exactRemainingTotal = isFinalUnpaid ? remainingTableTotal : undefined;

    const totals = calculateInvoiceTotals(virtualItems, {
      isFiscal,
      includeLegalTip,
      depositPercentage: 100,
      globalDiscount: allocatedDiscount,
      forceZeroTaxes,
      exactTotalOverride: exactRemainingTotal,
    });

    const bd: SubAccountBreakdown = {
      subAccount: sub,
      lines: bucket.lines,
      virtualItems,
      rawGross: bucket.rawGross,
      allocatedDiscount,
      totals,
      isFinalUnpaid,
      exactRemainingTotal,
    };
    breakdowns.push(bd);
    byId[sub.id] = bd;
  }

  return {
    breakdowns,
    byId,
    unassignedItems,
    fullTableTotals,
    openCount: subAccounts.filter((s) => s.status === 'OPEN').length,
    paidCount: subAccounts.filter((s) => s.status === 'PAID').length,
  };
}
