import React, { useEffect, useMemo, useState } from 'react';
import { Check, Minus, Plus, SlidersHorizontal, X } from 'lucide-react';
import {
  type CatalogItem,
  type ProductOptionChoice,
  type ProductOptionGroup,
} from '../db/db';
import { roundCurrency } from '../services/fiscalService';

export interface ProductOptionConfirmPayload {
  quantity: number;
  selectedOptions: {
    groupTitle: string;
    choiceLabel: string;
    priceDelta?: number;
  }[];
  paidExtras: { name: string; price: number }[];
  extraNote: string;
}

interface ProductOptionsModalProps {
  product: CatalogItem | null;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (payload: ProductOptionConfirmPayload) => void;
}

function formatMoney(value: number): string {
  return `RD$ ${value.toLocaleString('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const ProductOptionsModal: React.FC<ProductOptionsModalProps> = ({
  product,
  confirmLabel = 'Agregar a la Cuenta',
  onClose,
  onConfirm,
}) => {
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [quantity, setQuantity] = useState<number>(1);
  const [extraNote, setExtraNote] = useState<string>('');

  // Reiniciar selecciones al abrir un producto nuevo
  useEffect(() => {
    if (!product) return;
    const initial: Record<string, string[]> = {};
    for (const grp of product.optionGroups || []) {
      const defaults = grp.choices.filter((c) => c.isDefault).map((c) => c.id);
      if (grp.selectionMode === 'SINGLE') {
        initial[grp.id] = defaults.length > 0 ? [defaults[0]] : [];
      } else {
        const cap =
          typeof grp.maxSelections === 'number' && grp.maxSelections > 0
            ? defaults.slice(0, grp.maxSelections)
            : defaults;
        initial[grp.id] = cap;
      }
    }
    setSelections(initial);
    setQuantity(1);
    setExtraNote('');
  }, [product?.code, product?.id, product]);

  const groups: ProductOptionGroup[] = useMemo(
    () => product?.optionGroups || [],
    [product?.optionGroups]
  );

  const allRequiredSatisfied = useMemo(() => {
    return groups.every((grp) => {
      if (!grp.required) return true;
      const picked = selections[grp.id] || [];
      return picked.length >= 1;
    });
  }, [groups, selections]);

  const chosenEntries = useMemo(() => {
    const out: {
      group: ProductOptionGroup;
      choice: ProductOptionChoice;
    }[] = [];
    for (const grp of groups) {
      const ids = selections[grp.id] || [];
      for (const ch of grp.choices) {
        if (ids.includes(ch.id)) {
          out.push({ group: grp, choice: ch });
        }
      }
    }
    return out;
  }, [groups, selections]);

  const unitDelta = useMemo(() => {
    return chosenEntries.reduce(
      (sum, entry) => roundCurrency(sum + (entry.choice.priceDelta || 0)),
      0
    );
  }, [chosenEntries]);

  if (!product) return null;

  const effectiveUnitPrice = roundCurrency(product.price + unitDelta);
  const lineTotal = roundCurrency(effectiveUnitPrice * quantity);
  const station =
    product.station ||
    (product.category.toLowerCase().includes('bebida') ? 'BAR' : 'COCINA');

  const handleToggleChoice = (
    grp: ProductOptionGroup,
    choice: ProductOptionChoice
  ) => {
    setSelections((prev) => {
      const current = prev[grp.id] || [];
      if (grp.selectionMode === 'SINGLE') {
        const alreadySelected = current[0] === choice.id;
        if (alreadySelected && !grp.required) {
          return { ...prev, [grp.id]: [] };
        }
        return { ...prev, [grp.id]: [choice.id] };
      }

      // MULTIPLE selection mode
      if (current.includes(choice.id)) {
        return { ...prev, [grp.id]: current.filter((id) => id !== choice.id) };
      }
      if (
        typeof grp.maxSelections === 'number' &&
        grp.maxSelections > 0 &&
        current.length >= grp.maxSelections
      ) {
        return prev;
      }
      return { ...prev, [grp.id]: [...current, choice.id] };
    });
  };

  const handleConfirm = () => {
    if (!allRequiredSatisfied) return;
    const selectedOptions = chosenEntries.map((e) => ({
      groupTitle: e.group.title,
      choiceLabel: e.choice.label,
      priceDelta: e.choice.priceDelta,
    }));
    const paidExtras = chosenEntries
      .filter((e) => typeof e.choice.priceDelta === 'number' && e.choice.priceDelta > 0)
      .map((e) => ({
        name: e.choice.label,
        price: roundCurrency(e.choice.priceDelta || 0),
      }));

    onConfirm({
      quantity,
      selectedOptions,
      paidExtras,
      extraNote: extraNote.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Opciones de ${product.name}`}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900">
        {/* Header Oscuro (#0F141F) */}
        <div className="shrink-0 p-4 bg-[#0F141F] text-white flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                  station === 'BAR'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                }`}
              >
                {station}
              </span>
              <span className="font-mono text-[11px] font-bold text-slate-400">
                {product.code}
              </span>
              <span className="font-mono text-xs font-bold text-teal-300 tabular-nums">
                Base: {formatMoney(product.price)}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-extrabold leading-snug text-white">
              {product.name}
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3 text-teal-400 shrink-0" />
              <span>Personaliza las opciones antes de agregar a la cuenta</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar opciones"
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cuerpo Scrollable con Grupos de Opciones */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {groups.map((grp) => {
            const selectedIds = selections[grp.id] || [];
            const isSatisfied = !grp.required || selectedIds.length >= 1;
            const atLimit =
              grp.selectionMode === 'MULTIPLE' &&
              typeof grp.maxSelections === 'number' &&
              grp.maxSelections > 0 &&
              selectedIds.length >= grp.maxSelections;

            return (
              <div
                key={grp.id}
                className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/75 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      {grp.title}
                    </h4>
                    {grp.selectionMode === 'MULTIPLE' && (
                      <p className="text-[10px] font-medium text-slate-500 mt-0.5">
                        {grp.maxSelections
                          ? `Selección múltiple (${selectedIds.length}/${grp.maxSelections})`
                          : `Selección múltiple (${selectedIds.length} selec.)`}
                      </p>
                    )}
                  </div>

                  {grp.required ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                        isSatisfied
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-amber-100 text-amber-900 border-amber-300'
                      }`}
                    >
                      {isSatisfied ? '✓ Listo' : 'Obligatorio'}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-200/70 text-slate-600 border border-slate-300/60">
                      Opcional
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {grp.choices.map((choice) => {
                    const isSelected = selectedIds.includes(choice.id);
                    const disabledByMax = !isSelected && atLimit;
                    const delta = choice.priceDelta || 0;

                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={disabledByMax}
                        onClick={() => handleToggleChoice(grp, choice)}
                        className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          isSelected
                            ? 'bg-slate-900 text-white border-slate-900 ring-2 ring-teal-500/40 shadow-sm'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 ${
                              grp.selectionMode === 'SINGLE'
                                ? 'rounded-full'
                                : 'rounded-md'
                            } border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-teal-400 border-teal-300 text-slate-950'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span className="text-xs font-bold leading-snug">
                            {choice.label}
                          </span>
                        </div>

                        {delta > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-extrabold tabular-nums shrink-0 ${
                              isSelected
                                ? 'bg-teal-400/20 text-teal-200'
                                : 'bg-teal-50 text-teal-800 border border-teal-200'
                            }`}
                          >
                            +RD$ {delta.toLocaleString('es-DO')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Nota especial adicional */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
              Nota especial para {station === 'BAR' ? 'Bar' : 'Cocina'} (Opcional)
            </label>
            <input
              type="text"
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              placeholder="Ej: Sin cebolla, poco hielo, alergia al maní..."
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
            />
          </div>
        </div>

        {/* Footer Fijo con Stepper de Cantidad + Botón Confirmar */}
        <div className="shrink-0 p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={quantity <= 1}
              aria-label="Disminuir cantidad"
              className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl bg-white hover:bg-slate-100 active:scale-95 disabled:opacity-40 border border-slate-300 border-b-2 flex items-center justify-center text-slate-800 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-8 text-center font-mono text-lg font-extrabold text-slate-900 tabular-nums">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => q + 1)}
              aria-label="Aumentar cantidad"
              className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl bg-white hover:bg-slate-100 active:scale-95 border border-slate-300 border-b-2 flex items-center justify-center text-slate-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 flex flex-col items-end gap-1 min-w-[210px]">
            {!allRequiredSatisfied && (
              <span className="text-[11px] font-bold text-amber-700">
                Faltan opciones obligatorias por elegir
              </span>
            )}
            <button
              type="button"
              disabled={!allRequiredSatisfied}
              onClick={handleConfirm}
              className="w-full min-h-[52px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition-all tabular-nums cursor-pointer"
            >
              <span>
                {confirmLabel} · {formatMoney(lineTotal)}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
