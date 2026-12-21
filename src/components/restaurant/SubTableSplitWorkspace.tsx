import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  Printer,
  Scissors,
  Trash2,
  Unlink,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { type InvoiceItem, type TableSubAccount } from '../../db/db';
import { roundCurrency } from '../../services/fiscalService';
import {
  getSubAccountColor,
  type SubAccountBreakdown,
  type SubAccountSplitSummary,
} from './splitMath';

interface SubTableSplitWorkspaceProps {
  tableName: string;
  guests: number;
  items: InvoiceItem[];
  subAccounts: TableSubAccount[];
  summary: SubAccountSplitSummary;
  alreadyPaidAmount: number;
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
  onAssignItemToAllOpen: (itemId: string) => void;
  onSplitLineUnits: (itemId: string) => void;
  onPreCuentaSubAccount: (subId: string) => void;
  onCheckoutSubAccount: (subId: string) => void;
}

function formatMoney(value: number): string {
  return `RD$ ${value.toLocaleString('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getShortPillLabel(sub: TableSubAccount, index: number): string {
  const m = sub.name.match(/^Persona\s+(\d+)$/i);
  if (m) return `P${m[1]}`;
  if (sub.isGroup) {
    return sub.name.length > 10 ? `${sub.name.slice(0, 9)}…` : sub.name;
  }
  return sub.name.length > 8 ? `${sub.name.slice(0, 7)}…` : sub.name || `S${index + 1}`;
}

export const SubTableSplitWorkspace: React.FC<SubTableSplitWorkspaceProps> = ({
  guests,
  items,
  subAccounts,
  summary,
  alreadyPaidAmount,
  onInitOrSyncSubAccounts,
  onAddSubAccount,
  onRenameSubAccount,
  onRemoveSubAccount,
  onMergeSubAccountsIntoGroup,
  onUngroupSubAccount,
  onToggleItemSubAccount,
  onAssignItemToSubAccount,
  onAssignItemToAllOpen,
  onSplitLineUnits,
  onPreCuentaSubAccount,
  onCheckoutSubAccount,
}) => {
  const [dragMode, setDragMode] = useState<'MOVE' | 'SHARE'>('SHARE');
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [dragOverSubId, setDragOverSubId] = useState<string | null>(null);

  const [groupMode, setGroupMode] = useState<boolean>(false);
  const [groupPickIds, setGroupPickIds] = useState<string[]>([]);
  const [groupNameInput, setGroupNameInput] = useState<string>('');

  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editingSubName, setEditingSubName] = useState<string>('');

  const openSubAccounts = subAccounts.filter((s) => s.status === 'OPEN');
  const paidSubIdSet = new Set(
    subAccounts.filter((s) => s.status === 'PAID').map((s) => s.id)
  );

  const handleDragStart = (e: React.DragEvent, itemId: string) => {
    setDraggingItemId(itemId);
    e.dataTransfer.setData('text/plain', itemId);
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  const handleDropOnSubAccount = (
    e: React.DragEvent,
    sub: TableSubAccount
  ) => {
    e.preventDefault();
    setDragOverSubId(null);
    if (sub.status !== 'OPEN') return;
    const itemId = e.dataTransfer.getData('text/plain') || draggingItemId;
    setDraggingItemId(null);
    if (!itemId) return;
    onAssignItemToSubAccount(itemId, sub.id, dragMode);
  };

  const toggleGroupPick = (subId: string) => {
    setGroupPickIds((prev) =>
      prev.includes(subId) ? prev.filter((id) => id !== subId) : [...prev, subId]
    );
  };

  const handleConfirmGroupMerge = () => {
    if (groupPickIds.length < 2) return;
    onMergeSubAccountsIntoGroup(groupPickIds, groupNameInput.trim() || undefined);
    setGroupMode(false);
    setGroupPickIds([]);
    setGroupNameInput('');
  };

  const startRename = (sub: TableSubAccount) => {
    setEditingSubId(sub.id);
    setEditingSubName(sub.name);
  };

  const commitRename = (subId: string) => {
    const clean = editingSubName.trim();
    if (clean) {
      onRenameSubAccount(subId, clean);
    }
    setEditingSubId(null);
    setEditingSubName('');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[440px_1fr] xl:grid-cols-[480px_1fr] lg:overflow-hidden bg-[#0B0F17] text-slate-100">
      {/* LEFT PANE: PLATOS DE LA MESA (ARRASTRAR O TOGGLES) */}
      <div className="flex flex-col min-h-0 bg-[#0E1420] border-b lg:border-b-0 lg:border-r border-white/[0.08] lg:overflow-hidden">
        <div className="shrink-0 px-3.5 py-2.5 bg-[#111827]/90 border-b border-white/[0.08] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-200 truncate">
                Platos de la Mesa ({items.length})
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums shrink-0 ${
                  summary.unassignedItems.length > 0
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                }`}
              >
                {summary.unassignedItems.length > 0
                  ? `${summary.unassignedItems.length} sin asignar`
                  : '100% asignados'}
              </span>
            </div>

            <div className="flex items-center gap-1 bg-[#0B0F17] p-0.5 rounded-lg border border-white/10 text-[10px] font-bold shrink-0">
              <span className="px-1.5 text-slate-400 hidden sm:inline">
                Arrastrar:
              </span>
              <button
                type="button"
                onClick={() => setDragMode('SHARE')}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  dragMode === 'SHARE'
                    ? 'bg-teal-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Al arrastrar a una persona/grupo, se suma para compartir el plato"
              >
                Compartir
              </button>
              <button
                type="button"
                onClick={() => setDragMode('MOVE')}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  dragMode === 'MOVE'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Al arrastrar a una persona/grupo, asigna el plato solo a ella"
              >
                Mover
              </button>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">
            Arrastra un plato hacia una sub-mesa a la derecha o toca los botones de
            persona abajo de cada plato.
          </p>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
          {items.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-white/10 rounded-2xl">
              Agrega platos desde &ldquo;Menú &amp; Comanda&rdquo; para dividirlos
              por persona o grupo.
            </div>
          ) : (
            items.map((item) => {
              const validIds = new Set(subAccounts.map((s) => s.id));
              const assignedIds = Array.from(
                new Set(
                  (item.assignedSubAccountIds || []).filter((id) =>
                    validIds.has(id)
                  )
                )
              );
              const hasPaidAssignee = assignedIds.some((id) =>
                paidSubIdSet.has(id)
              );
              const extrasSum = item.isCourtesy
                ? 0
                : (item.extras || []).reduce((s, e) => s + e.price, 0);
              const effectiveUnit = item.isCourtesy
                ? 0
                : item.unitPrice + extrasSum;
              const lineTotal = Math.max(
                0,
                roundCurrency(
                  item.quantity * effectiveUnit -
                    (item.isCourtesy ? 0 : item.discount || 0)
                )
              );
              const perShareAmount =
                assignedIds.length > 0
                  ? roundCurrency(lineTotal / assignedIds.length)
                  : lineTotal;
              const allOpenAssigned =
                openSubAccounts.length > 0 &&
                openSubAccounts.every((s) => assignedIds.includes(s.id));

              return (
                <div
                  key={item.id}
                  draggable={!hasPaidAssignee}
                  onDragStart={(e) => handleDragStart(e, item.id)}
                  onDragEnd={() => {
                    setDraggingItemId(null);
                    setDragOverSubId(null);
                  }}
                  className={`rounded-xl border p-3 transition-all space-y-2.5 select-none ${
                    draggingItemId === item.id
                      ? 'opacity-60 border-teal-400 bg-teal-950/30'
                      : assignedIds.length === 0
                        ? 'bg-[#161E2E] border-amber-400/35 hover:border-amber-400/60'
                        : 'bg-[#151D2C] border-white/[0.09] hover:border-white/20'
                  } ${!hasPaidAssignee ? 'cursor-grab active:cursor-grabbing' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <GripVertical
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          hasPaidAssignee ? 'text-slate-700' : 'text-slate-400'
                        }`}
                      />
                      <span className="min-w-[28px] px-1.5 py-0.5 rounded-md bg-white/[0.1] font-mono text-[11px] font-extrabold text-white text-center tabular-nums shrink-0">
                        {item.quantity}×
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-white leading-snug">
                          {item.description}
                        </p>
                        {item.notes && (
                          <p className="text-[11px] text-amber-200/90 mt-0.5 leading-snug">
                            {item.notes}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] tabular-nums">
                          {assignedIds.length === 0 ? (
                            <span className="text-amber-300 font-semibold">
                              Sin asignar
                            </span>
                          ) : (
                            <span className="font-mono font-bold text-teal-300">
                              1/{assignedIds.length} ·{' '}
                              {formatMoney(perShareAmount)} c/u
                            </span>
                          )}
                          {item.isCourtesy && (
                            <span className="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-200 text-[10px] font-bold">
                              Cortesía
                            </span>
                          )}
                          {hasPaidAssignee && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                              Incluye parte pagada
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="font-mono text-xs font-extrabold text-white tabular-nums">
                        {formatMoney(lineTotal)}
                      </span>
                      {item.quantity > 1 && !hasPaidAssignee && (
                        <button
                          type="button"
                          onClick={() => onSplitLineUnits(item.id)}
                          className="min-h-[32px] px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          title="Separar en unidades individuales (1×) para asignar cada una a distinta persona"
                        >
                          <Scissors className="w-3 h-3" />
                          <span>Separar 1×1</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* TOGGLE CHIPS DE PAGADORES */}
                  {subAccounts.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.06]">
                      {openSubAccounts.length > 1 && !hasPaidAssignee && (
                        <button
                          type="button"
                          onClick={() => onAssignItemToAllOpen(item.id)}
                          className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-extrabold transition-all cursor-pointer ${
                            allOpenAssigned
                              ? 'bg-white text-slate-950 border-white'
                              : 'bg-white/[0.06] text-slate-200 border-white/15 hover:bg-white/[0.12]'
                          }`}
                        >
                          Todos ({openSubAccounts.length})
                        </button>
                      )}

                      {subAccounts.map((sub, idx) => {
                        const isAssigned = assignedIds.includes(sub.id);
                        const isLockedPaid = sub.status === 'PAID';
                        const color = getSubAccountColor(sub.colorIndex);
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            disabled={isLockedPaid}
                            onClick={() => onToggleItemSubAccount(item.id, sub.id)}
                            className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                              isAssigned ? color.pillActive : color.pillIdle
                            }`}
                            title={`${sub.name}${isLockedPaid ? ' (Pagada)' : ''}`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                isAssigned ? 'bg-slate-950/70' : color.dot
                              }`}
                            />
                            <span>{getShortPillLabel(sub, idx)}</span>
                            {isLockedPaid && (
                              <Check className="w-3 h-3" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT PANE: SUB-MESAS (DROP ZONES + CUENTAS JUNTAS O SEPARADAS) */}
      <div className="flex flex-col min-h-0 bg-[#111827] lg:overflow-hidden">
        {/* Top Toolbar */}
        <div className="shrink-0 min-h-[56px] px-4 py-2.5 bg-[#0F141F] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onInitOrSyncSubAccounts(guests)}
              className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-4 h-4 text-teal-400" />
              <span>Sync PAX ({Math.max(2, guests || 2)})</span>
            </button>

            <button
              type="button"
              onClick={onAddSubAccount}
              className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-sky-400" />
              <span>+ Persona</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setGroupMode((prev) => !prev);
                setGroupPickIds([]);
                setGroupNameInput('');
              }}
              disabled={openSubAccounts.length < 2}
              className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold border transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                groupMode
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-white/[0.07] hover:bg-white/[0.12] border-white/12 text-slate-100'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>Juntar en Grupo</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            {alreadyPaidAmount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold">
                Abonado: {formatMoney(alreadyPaidAmount)}
              </span>
            )}
            <span className="text-slate-300 font-bold">
              Total Mesa:{' '}
              <strong className="text-white">
                {formatMoney(summary.fullTableTotals.totalAmount)}
              </strong>
            </span>
          </div>
        </div>

        {/* Group Creation Helper Strip */}
        {groupMode && (
          <div className="shrink-0 px-4 py-2.5 bg-amber-950/50 border-b border-amber-400/30 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-amber-200">
                Selecciona 2+ sub-mesas abiertas para unirlas en una cuenta junta:
              </span>
              <input
                type="text"
                value={groupNameInput}
                onChange={(e) => setGroupNameInput(e.target.value)}
                placeholder="Nombre del grupo (opcional)"
                className="min-h-[38px] px-3 rounded-lg bg-[#0B0F17] border border-amber-400/30 text-white text-xs placeholder:text-slate-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setGroupMode(false);
                  setGroupPickIds([]);
                  setGroupNameInput('');
                }}
                className="min-h-[40px] px-3 rounded-lg border border-white/20 text-slate-200 font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={groupPickIds.length < 2}
                onClick={handleConfirmGroupMerge}
                className="min-h-[40px] px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold disabled:opacity-40 cursor-pointer"
              >
                Crear Cuenta Junta ({groupPickIds.length})
              </button>
            </div>
          </div>
        )}

        {/* Sub-Accounts Drop-Zone Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          {subAccounts.length === 0 ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center space-y-3 border border-dashed border-white/15 rounded-2xl p-8">
              <Users className="w-10 h-10 text-teal-400" />
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-extrabold text-white">
                  Divide la cuenta por personas o grupos
                </p>
                <p className="text-xs text-slate-400">
                  Crea sub-mesas para tus {Math.max(2, guests || 2)} comensales
                  y arrastra los platos o usa los toggles para cobrar cuentas
                  juntas o separadas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onInitOrSyncSubAccounts(guests)}
                className="min-h-[48px] px-5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Crear {Math.max(2, guests || 2)} Personas</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5 items-start">
              {summary.breakdowns.map((bd: SubAccountBreakdown) => {
                const { subAccount, lines, totals, exactRemainingTotal } = bd;
                const color = getSubAccountColor(subAccount.colorIndex);
                const isPaid = subAccount.status === 'PAID';
                const isDragOver = dragOverSubId === subAccount.id;
                const isGroupPicked = groupPickIds.includes(subAccount.id);
                const displayTotal =
                  typeof exactRemainingTotal === 'number'
                    ? exactRemainingTotal
                    : totals.totalAmount;

                return (
                  <div
                    key={subAccount.id}
                    data-sub-id={subAccount.id}
                    onClick={() => {
                      if (groupMode && !isPaid) toggleGroupPick(subAccount.id);
                    }}
                    onDragOver={(e) => {
                      if (isPaid) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect =
                        dragMode === 'MOVE' ? 'move' : 'copy';
                      if (dragOverSubId !== subAccount.id) {
                        setDragOverSubId(subAccount.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverSubId === subAccount.id) {
                        setDragOverSubId(null);
                      }
                    }}
                    onDrop={(e) => handleDropOnSubAccount(e, subAccount)}
                    className={`rounded-2xl border p-3.5 flex flex-col gap-3 transition-all ${
                      isPaid
                        ? 'bg-emerald-950/20 border-emerald-500/40'
                        : isDragOver
                          ? 'ring-2 ring-teal-400 bg-teal-950/40 border-teal-400 scale-[1.01]'
                          : isGroupPicked
                            ? 'ring-2 ring-amber-400 bg-amber-950/30 border-amber-400 cursor-pointer'
                            : groupMode
                              ? `${color.cardBg} ${color.cardBorder} cursor-pointer hover:border-amber-300`
                              : `${color.cardBg} ${color.cardBorder}`
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${color.dot}`}
                          />
                          {editingSubId === subAccount.id ? (
                            <input
                              type="text"
                              autoFocus
                              value={editingSubName}
                              onChange={(e) =>
                                setEditingSubName(e.target.value)
                              }
                              onBlur={() => commitRename(subAccount.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRename(subAccount.id);
                                if (e.key === 'Escape') setEditingSubId(null);
                              }}
                              className="w-full px-2 py-1 rounded bg-[#0B0F17] border border-teal-400 text-xs font-bold text-white"
                            />
                          ) : isPaid || groupMode ? (
                            <span className="text-sm font-extrabold text-white truncate inline-flex items-center gap-1.5">
                              <span className="truncate">{subAccount.name}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startRename(subAccount)}
                              className="text-sm font-extrabold text-white truncate inline-flex items-center gap-1.5 hover:text-teal-200 cursor-pointer"
                              title="Cambiar nombre"
                            >
                              <span className="truncate">{subAccount.name}</span>
                              <Pencil className="w-3 h-3 text-slate-400 shrink-0" />
                            </button>
                          )}
                        </div>

                        {subAccount.isGroup &&
                          subAccount.memberLabels &&
                          subAccount.memberLabels.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {subAccount.memberLabels.map((m, idx) => (
                                <span
                                  key={idx}
                                  className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[10px] font-semibold text-slate-300"
                                >
                                  {m}
                                </span>
                              ))}
                            </div>
                          )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {groupMode && !isPaid && (
                          <span
                            className={`w-6 h-6 rounded-full border flex items-center justify-center ${
                              isGroupPicked
                                ? 'bg-amber-400 border-amber-300 text-slate-950'
                                : 'border-white/25 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}

                        {!isPaid && !groupMode && subAccount.isGroup && (
                          <button
                            type="button"
                            onClick={() => onUngroupSubAccount(subAccount.id)}
                            className="w-8 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] text-slate-300 flex items-center justify-center cursor-pointer"
                            title="Desagrupar grupo en personas separadas"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {!isPaid && !groupMode && subAccounts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onRemoveSubAccount(subAccount.id)}
                            className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                            title="Eliminar sub-mesa"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Assigned Lines */}
                    <div className="space-y-1.5 min-h-[72px]">
                      {lines.length === 0 ? (
                        <div className="h-[72px] rounded-xl border border-dashed border-white/10 flex items-center justify-center text-center px-3 text-[11px] text-slate-500">
                          {isDragOver
                            ? 'Suelta el plato aquí'
                            : 'Arrastra un plato aquí o usa los toggles'}
                        </div>
                      ) : (
                        lines.map((line) => (
                          <div
                            key={line.sourceItem.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0B0F17]/75 border border-white/[0.06] text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-slate-100 truncate">
                                {line.shareCount > 1 && (
                                  <span
                                    className={`font-mono font-extrabold mr-1 ${color.textAccent}`}
                                  >
                                    1/{line.shareCount}
                                  </span>
                                )}
                                {line.sourceItem.quantity > 1
                                  ? `${line.sourceItem.quantity}× `
                                  : ''}
                                {line.sourceItem.description}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-slate-200 tabular-nums shrink-0">
                              {formatMoney(line.lineTotal)}
                            </span>
                            {!isPaid && !groupMode && (
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleItemSubAccount(
                                    line.sourceItem.id,
                                    subAccount.id
                                  )
                                }
                                className="w-6 h-6 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-300 flex items-center justify-center shrink-0 cursor-pointer"
                                title="Quitar plato de esta sub-mesa"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    {/* Card Totals & Footer Actions */}
                    <div className="pt-2.5 border-t border-white/[0.08] space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          <span>Sub: {formatMoney(totals.netSubtotal)}</span>
                          {totals.legalTipAmount > 0 && (
                            <span className="ml-1.5">
                              • Prop: {formatMoney(totals.legalTipAmount)}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-base font-extrabold text-white tabular-nums">
                          {formatMoney(displayTotal)}
                        </span>
                      </div>

                      {isPaid ? (
                        <div className="min-h-[44px] px-3 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-extrabold flex items-center justify-between gap-2 tabular-nums">
                          <span className="inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            PAGADA
                          </span>
                          <span className="font-mono text-[11px]">
                            {subAccount.paidDocCode} ·{' '}
                            {formatMoney(subAccount.paidAmount ?? displayTotal)}
                          </span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={lines.length === 0 || groupMode}
                            onClick={() => onPreCuentaSubAccount(subAccount.id)}
                            className="min-h-[44px] px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/12 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Pre-Cuenta</span>
                          </button>

                          <button
                            type="button"
                            disabled={lines.length === 0 || groupMode}
                            onClick={() => onCheckoutSubAccount(subAccount.id)}
                            className="min-h-[44px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 tabular-nums cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Cobrar</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
