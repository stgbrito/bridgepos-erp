import React from 'react';
import { Banknote, Calculator, Delete, RotateCcw } from 'lucide-react';
import { roundCurrency } from '../services/fiscalService';

export interface TouchNumpadProps {
  value: string;
  onChange: (nextValue: string) => void;
  exactAmount?: number;
  quickBills?: number[];
  label?: string;
  showQuickBills?: boolean;
  className?: string;
}

export const TouchNumpad: React.FC<TouchNumpadProps> = ({
  value,
  onChange,
  exactAmount,
  quickBills = [100, 200, 500, 1000, 2000],
  label,
  showQuickBills = true,
  className = '',
}) => {
  const handleDigit = (digit: string) => {
    const cleanCurrent = value === '0' ? '' : value;
    if (digit === '.' && cleanCurrent.includes('.')) return;
    const next = `${cleanCurrent}${digit}`;
    // Evitar más de 2 decimales
    const parts = next.split('.');
    if (parts[1] && parts[1].length > 2) return;
    onChange(next);
  };

  const handleBackspace = () => {
    if (!value || value.length <= 1) {
      onChange('');
      return;
    }
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    onChange('');
  };

  const handleAddBill = (bill: number) => {
    const currentNum = Number(value) || 0;
    const nextNum = roundCurrency(currentNum + bill);
    onChange(String(nextNum));
  };

  const handleExact = () => {
    if (typeof exactAmount === 'number' && exactAmount >= 0) {
      onChange(String(roundCurrency(exactAmount)));
    }
  };

  const digitKeyClass =
    'min-h-[52px] rounded-xl bg-white hover:bg-slate-50 active:bg-slate-900 active:text-white active:translate-y-px border border-slate-300/90 border-b-2 font-mono text-lg font-extrabold text-slate-900 shadow-xs transition-all cursor-pointer tabular-nums';

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-slate-100/90 p-3 space-y-2.5 select-none ${className}`}
    >
      {label && (
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-bold tracking-tight text-slate-600 flex items-center gap-1.5">
            <Calculator className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span>{label}</span>
          </span>
          {value && (
            <span className="font-mono text-xs font-extrabold text-slate-900 tabular-nums">
              RD${' '}
              {(Number(value) || 0).toLocaleString('es-DO', {
                minimumFractionDigits: 2,
              })}
            </span>
          )}
        </div>
      )}

      {/* Billetes rápidos (+100, +200, +500, +1000, +2000) y Exacto en 3 columnas */}
      {showQuickBills && (
        <div className="grid grid-cols-3 gap-2">
          {typeof exactAmount === 'number' && (
            <button
              type="button"
              onClick={handleExact}
              className="min-h-[48px] px-2.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 active:bg-teal-700 active:translate-y-px border border-teal-700 border-b-2 text-white font-mono text-xs font-extrabold shadow-xs transition-all flex flex-col items-center justify-center leading-tight whitespace-nowrap cursor-pointer"
            >
              <span className="whitespace-nowrap">Exacto</span>
              <span className="text-[11px] opacity-95 whitespace-nowrap tabular-nums">
                RD$ {Math.round(exactAmount).toLocaleString('es-DO')}
              </span>
            </button>
          )}
          {quickBills.map((bill) => (
            <button
              key={bill}
              type="button"
              onClick={() => handleAddBill(bill)}
              className="min-h-[48px] px-2.5 py-2 rounded-xl bg-white hover:bg-emerald-50 active:bg-emerald-100 active:translate-y-px border border-slate-300/90 border-b-2 hover:border-emerald-400 text-slate-900 font-mono text-xs font-extrabold shadow-xs transition-all flex items-center justify-center gap-1 whitespace-nowrap tabular-nums cursor-pointer"
            >
              <Banknote className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="whitespace-nowrap">
                +{bill.toLocaleString('es-DO')}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Teclado numérico táctil hardware >= 52px */}
      <div className="grid grid-cols-4 gap-2">
        {['7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => handleDigit(d)}
            className={digitKeyClass}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={handleBackspace}
          title="Borrar último dígito"
          className="min-h-[52px] rounded-xl bg-amber-50 hover:bg-amber-100 active:bg-amber-200 active:translate-y-px border border-amber-300 border-b-2 text-amber-900 font-bold text-xs flex items-center justify-center shadow-xs transition-all cursor-pointer"
        >
          <Delete className="w-4 h-4" />
        </button>

        {['4', '5', '6'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => handleDigit(d)}
            className={digitKeyClass}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={handleClear}
          title="Limpiar monto"
          className="min-h-[52px] rounded-xl bg-rose-50 hover:bg-rose-100 active:bg-rose-200 active:translate-y-px border border-rose-300 border-b-2 text-rose-700 font-bold text-xs flex items-center justify-center gap-1 shadow-xs transition-all cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Borrar</span>
        </button>

        {['1', '2', '3'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => handleDigit(d)}
            className={digitKeyClass}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={() => handleDigit('00')}
          className="min-h-[52px] rounded-xl bg-slate-200/90 hover:bg-slate-300/80 active:bg-slate-900 active:text-white active:translate-y-px border border-slate-300 border-b-2 font-mono text-base font-extrabold text-slate-900 shadow-xs transition-all cursor-pointer"
        >
          00
        </button>

        <button
          type="button"
          onClick={() => handleDigit('0')}
          className={`col-span-2 ${digitKeyClass}`}
        >
          0
        </button>
        <button
          type="button"
          onClick={() => handleDigit('.')}
          className={`col-span-2 ${digitKeyClass}`}
        >
          .
        </button>
      </div>
    </div>
  );
};
