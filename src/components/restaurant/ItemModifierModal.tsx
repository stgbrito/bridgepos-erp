import React, { useState } from 'react';
import { Gift, Minus, Plus, PlusCircle, Trash2, X } from 'lucide-react';
import { type InvoiceItem } from '../../db/db';
import { roundCurrency } from '../../services/fiscalService';

export const KITCHEN_PRESETS = [
  'Sin cebolla',
  'Bien cocido',
  'Término medio',
  'Salsa aparte',
  'Sin hielo',
  'Empacar para llevar',
];

export const EXTRA_PRESETS: { name: string; price: number }[] = [
  { name: 'Queso Extra', price: 75 },
  { name: 'Tocineta Crispy', price: 95 },
  { name: 'Carne Smash Extra', price: 180 },
  { name: 'Papas Rústicas Extra', price: 120 },
  { name: 'Aguacate', price: 80 },
  { name: 'Huevo Frito', price: 60 },
];

interface ItemModifierModalProps {
  item: InvoiceItem | null;
  onClose: () => void;
  onUpdateQty: (itemId: string, delta: number) => void;
  onUpdateField: (itemId: string, patch: Partial<InvoiceItem>) => void;
  onAddExtra: (itemId: string, name: string, price: number) => void;
  onRemoveExtra: (itemId: string, extraId: string) => void;
  onRemoveItem: (itemId: string) => void;
}

function formatMoney(value: number): string {
  return `RD$ ${value.toLocaleString('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const ItemModifierModal: React.FC<ItemModifierModalProps> = ({
  item,
  onClose,
  onUpdateQty,
  onUpdateField,
  onAddExtra,
  onRemoveExtra,
  onRemoveItem,
}) => {
  const [customExtraName, setCustomExtraName] = useState('');
  const [customExtraPrice, setCustomExtraPrice] = useState('');

  if (!item) return null;

  const extrasUnitSum = (item.extras || []).reduce(
    (s, e) => s + (Number(e.price) || 0),
    0
  );
  const effectiveUnit = item.isCourtesy
    ? 0
    : roundCurrency(item.unitPrice + extrasUnitSum);
  const lineTotal = item.isCourtesy
    ? 0
    : roundCurrency(item.quantity * effectiveUnit);
  const st = item.station || 'COCINA';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900">
        {/* Cabecera del Modificador */}
        <div className="shrink-0 p-4 bg-[#0F141F] text-white flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                  st === 'BAR'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                }`}
              >
                {st}
              </span>
              <span className="font-mono text-xs text-slate-300 tabular-nums">
                {item.isCourtesy
                  ? 'CORTESÍA (RD$ 0.00)'
                  : `${formatMoney(effectiveUnit)} c/u`}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-extrabold leading-snug text-white">
              {item.description}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cuerpo Scrollable */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Cantidad (48x48px) + Subtotal + Cortesía */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (item.quantity <= 1) {
                    onRemoveItem(item.id);
                    onClose();
                  } else {
                    onUpdateQty(item.id, -1);
                  }
                }}
                className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl bg-white hover:bg-slate-100 active:scale-95 border border-slate-300 border-b-2 flex items-center justify-center text-slate-800 shadow-xs transition-all cursor-pointer"
                title="Disminuir cantidad"
              >
                <Minus className="w-5 h-5" />
              </button>
              <span className="w-10 text-center font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                {item.quantity}
              </span>
              <button
                type="button"
                onClick={() => onUpdateQty(item.id, 1)}
                className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl bg-white hover:bg-slate-100 active:scale-95 border border-slate-300 border-b-2 flex items-center justify-center text-slate-800 shadow-xs transition-all cursor-pointer"
                title="Aumentar cantidad"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onUpdateField(item.id, { isCourtesy: !item.isCourtesy })
                }
                className={`min-h-[48px] px-3.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  item.isCourtesy
                    ? 'bg-teal-600 text-white border-teal-700 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                <Gift className="w-4 h-4" />
                <span>Cortesía</span>
              </button>
              <div className="text-right">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Total Línea
                </span>
                <span className="text-base font-mono font-extrabold text-slate-900 tabular-nums">
                  {formatMoney(lineTotal)}
                </span>
              </div>
            </div>
          </div>

          {/* Tiempos / Cursos */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
              Tiempo de Servicio
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'ENTRADA', label: 'Entrada' },
                  { id: 'FUERTE', label: 'Fuerte' },
                  { id: 'POSTRE', label: 'Postre' },
                  { id: 'BEBIDA', label: 'Bebida' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onUpdateField(item.id, { course: c.id })}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    item.course === c.id
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Extras con Cargo */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-800 block">
              Extras y Adicionales
            </span>
            {item.extras && item.extras.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pb-1">
                {item.extras.map((ex) => (
                  <span
                    key={ex.id}
                    className="inline-flex items-center gap-1.5 pl-3 pr-1 min-h-[44px] rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs font-mono font-bold"
                  >
                    <span>
                      +{ex.name} (RD$ {ex.price})
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveExtra(item.id, ex.id)}
                      className="w-11 h-11 min-w-[44px] min-h-[44px] -mr-1 flex items-center justify-center rounded-lg hover:bg-rose-100 hover:text-rose-700 transition-colors cursor-pointer"
                      title="Quitar extra"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {EXTRA_PRESETS.map((ex) => (
                <button
                  key={ex.name}
                  type="button"
                  onClick={() => onAddExtra(item.id, ex.name, ex.price)}
                  className="min-h-[44px] px-3 rounded-xl bg-teal-50/70 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-semibold font-mono transition-colors cursor-pointer"
                >
                  + {ex.name} (RD$ {ex.price})
                </button>
              ))}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 pt-1">
              <input
                type="text"
                placeholder="Otro extra (ej. Camarones)"
                value={customExtraName}
                onChange={(e) => setCustomExtraName(e.target.value)}
                className="flex-1 min-w-[140px] min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs"
              />
              <input
                type="number"
                min={0}
                placeholder="RD$"
                value={customExtraPrice}
                onChange={(e) => setCustomExtraPrice(e.target.value)}
                className="w-24 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  if (!customExtraName.trim()) return;
                  onAddExtra(
                    item.id,
                    customExtraName,
                    Number(customExtraPrice) || 0
                  );
                  setCustomExtraName('');
                  setCustomExtraPrice('');
                }}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Agregar</span>
              </button>
            </div>
          </div>

          {/* Notas de Cocina / Bar */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
              Notas de Preparación ({st === 'BAR' ? 'Bar' : 'Cocina'})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {KITCHEN_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    const current = item.notes
                      ? `${item.notes}, ${preset}`
                      : preset;
                    onUpdateField(item.id, { notes: current });
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={item.notes || ''}
              onChange={(e) => onUpdateField(item.id, { notes: e.target.value })}
              placeholder="Instrucción especial para cocina o bar..."
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-slate-900"
            />
          </div>
        </div>

        {/* Footer Acciones Primarias >= 48px */}
        <div className="shrink-0 p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              onRemoveItem(item.id);
              onClose();
            }}
            className="min-h-[48px] px-4 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Eliminar</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex-1 sm:flex-initial min-h-[48px] px-6 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition-colors cursor-pointer"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
