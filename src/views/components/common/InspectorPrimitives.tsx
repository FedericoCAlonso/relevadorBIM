/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPONENTES DE VISTA BASE: InspectorPrimitives.tsx
 * Responsabilidad Única (SRP):
 * Primitivos declarativos reutilizables para todos los inspectores y paneles
 * de edición de RelevadorBIM, garantizando jerarquía visual uniforme,
 * divulgación progresiva (pestañas cortas / secciones colapsables) y cero
 * duplicación de estilos o lógica de negocio.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';

export interface InspectorTabItem<T extends string = string> {
  readonly id: T;
  readonly label: string;
  readonly badge?: string | number;
}

interface InspectorShellProps {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  onClose?: () => void;
  tabs?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Contenedor estándar con encabezado neutro compacto, barra de pestañas
 * opcional y cuerpo scrolleable para cualquier inspector contextual.
 */
export const InspectorShell: React.FC<InspectorShellProps> = ({
  icon,
  title,
  subtitle,
  actions,
  onClose,
  tabs,
  children,
  className = ''
}) => (
  <div
    className={`bg-white border border-slate-200 rounded-2xl shadow-xs flex flex-col overflow-hidden text-xs ${className}`}
  >
    <div className="px-3 py-2.5 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        {icon && (
          <div className="p-1.5 bg-white border border-slate-200 rounded-xl text-slate-700 shrink-0 shadow-2xs">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h3 className="font-bold text-slate-900 text-xs truncate">{title}</h3>
          {subtitle && (
            <span className="text-[10px] font-mono text-slate-500 block truncate">{subtitle}</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {actions}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
            title="Cerrar inspector"
            aria-label="Cerrar inspector"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>

    {tabs && (
      <div className="px-2.5 py-2 bg-slate-50/50 border-b border-slate-200 shrink-0">{tabs}</div>
    )}

    <div className="p-3 space-y-3">{children}</div>
  </div>
);

interface InspectorTabsProps<T extends string> {
  items: ReadonlyArray<InspectorTabItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
}

/**
 * Selector segmentado de pestañas internas (2 a 4 pestañas cortas) para evitar
 * formularios de scroll infinito.
 */
export function InspectorTabs<T extends string>({
  items,
  activeId,
  onChange
}: InspectorTabsProps<T>) {
  return (
    <div
      className="grid gap-1 bg-slate-200/70 p-0.5 rounded-xl"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      role="tablist"
    >
      {items.map((tab) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 truncate ${
              isActive
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span className="truncate">{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono ${
                  isActive ? 'bg-blue-100 text-blue-700' : 'bg-slate-300/70 text-slate-700'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface InspectorSectionProps {
  title: string;
  badge?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

/**
 * Bloque lógico de campos con título sobrio y soporte opcional de colapsado.
 */
export const InspectorSection: React.FC<InspectorSectionProps> = ({
  title,
  badge,
  collapsible = false,
  defaultOpen = true,
  children
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 overflow-hidden">
      {collapsible ? (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="w-full px-2.5 py-2 flex items-center justify-between text-left hover:bg-slate-100/80 transition-colors cursor-pointer"
        >
          <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wide">
            {title}
          </span>
          <span className="flex items-center gap-1.5 text-slate-400">
            {badge && <span className="text-[10px] font-mono text-slate-500">{badge}</span>}
            {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </span>
        </button>
      ) : (
        <div className="px-2.5 pt-2 pb-1 flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
            {title}
          </span>
          {badge && <span className="text-[10px] font-mono text-slate-500">{badge}</span>}
        </div>
      )}
      {(!collapsible || open) && <div className="px-2.5 pb-2.5 pt-1 space-y-2">{children}</div>}
    </div>
  );
};

interface NumericPresetFieldProps {
  label: string;
  value: number;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  presets?: ReadonlyArray<number>;
  showSign?: boolean;
  decimals?: number;
  onChange: (nextVal: number) => void;
}

/**
 * Entrada numérica clara con sufijo de unidad y pastillas rápidas de un toque.
 */
export const NumericPresetField: React.FC<NumericPresetFieldProps> = ({
  label,
  value,
  unit = 'm',
  step = 0.05,
  min,
  max,
  presets,
  showSign = false,
  decimals = 2,
  onChange
}) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
        {label}
      </label>
      <div className="flex items-center gap-1">
        <input
          type="number"
          step={step}
          min={min}
          max={max}
          value={Number(value.toFixed(decimals))}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            if (!Number.isNaN(parsed)) {
              const clamped =
                min !== undefined && parsed < min
                  ? min
                  : max !== undefined && parsed > max
                  ? max
                  : parsed;
              onChange(Number(clamped.toFixed(decimals)));
            }
          }}
          className="w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs text-right text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {unit && <span className="font-mono text-[11px] text-slate-500 font-semibold">{unit}</span>}
      </div>
    </div>

    {presets && presets.length > 0 && (
      <div className="flex flex-wrap gap-1 justify-end">
        {presets.map((p) => {
          const isActive = Math.abs(value - p) < 0.005;
          const sign = showSign && p > 0 ? '+' : '';
          return (
            <button
              key={p}
              type="button"
              onClick={() => onChange(p)}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-semibold border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {sign}
              {p.toFixed(decimals)}
              {unit}
            </button>
          );
        })}
      </div>
    )}
  </div>
);

interface SegmentedControlProps<T extends string> {
  label?: string;
  options: ReadonlyArray<{ readonly id: T; readonly label: string }>;
  value: T;
  columns?: number;
  onChange: (id: T) => void;
}

/**
 * Selector de opciones basado en catálogo tipado del Modelo/Config.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  columns,
  onChange
}: SegmentedControlProps<T>) {
  const cols = columns ?? Math.min(options.length, 4);
  return (
    <div className="space-y-1">
      {label && (
        <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wide block">
          {label}
        </label>
      )}
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer truncate ${
                active
                  ? 'bg-blue-600 text-white border-blue-700 shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
