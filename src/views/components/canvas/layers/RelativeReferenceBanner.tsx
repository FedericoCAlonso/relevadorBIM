/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPONENTE DE CAPA: RelativeReferenceBanner.tsx (Patrón Estricto MVVM)
 * Banner contextual para el modo "Ubicar desde Referencia Arbitraria"
 * (`Ancla fija -> Objetivo móvil -> Distancia real`).
 * Solo aparece cuando el modo está activo (Cero Ruido Contextual).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect } from 'react';
import { Crosshair, Check, X } from 'lucide-react';
import {
  useRelativeReferenceStore,
  RELATIVE_AXIS_MODE_OPTIONS
} from '../../../../viewmodels/useRelativeReferenceStore';

export const RelativeReferenceBanner: React.FC = React.memo(() => {
  const {
    isActive,
    targetLabel,
    anchor,
    axisMode,
    distanceInput,
    hasHostWall,
    setAxisMode,
    setDistanceInput,
    confirmApply,
    cancel
  } = useRelativeReferenceStore();

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, cancel]);

  if (!isActive) return null;

  const visibleAxisOptions = hasHostWall
    ? RELATIVE_AXIS_MODE_OPTIONS
    : RELATIVE_AXIS_MODE_OPTIONS.filter((o) => o.id !== 'along_wall');

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-auto bg-slate-900/95 backdrop-blur-md text-white px-3 py-2 rounded-2xl shadow-2xl border border-emerald-500/60 flex flex-col sm:flex-row sm:items-center gap-2 text-xs max-w-[94vw] animate-in fade-in slide-in-from-top-2"
    >
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Crosshair size={14} className="text-emerald-400 shrink-0" />
          {!anchor ? (
            <span className="font-semibold truncate">
              Ubicar <strong className="text-emerald-300">{targetLabel}</strong>: tocá cualquier esquina, jamba, boca o muro como referencia fija
            </span>
          ) : (
            <span className="font-semibold truncate">
              <strong className="text-emerald-300">{targetLabel}</strong> desde{' '}
              <span className="text-sky-300">{anchor.label}</span>
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={cancel}
          className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer shrink-0 sm:hidden"
          title="Cancelar (Esc)"
        >
          <X size={14} />
        </button>
      </div>

      {anchor && (
        <div className="flex flex-wrap items-center gap-1.5 sm:border-l sm:border-slate-700 sm:pl-2">
          <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700">
            {visibleAxisOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAxisMode(opt.id)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                  axisMode === opt.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
                title={opt.label}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <input
              type="text"
              inputMode="decimal"
              value={distanceInput}
              onChange={(e) => setDistanceInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  confirmApply();
                }
              }}
              autoFocus
              className="w-20 px-2 py-1 bg-slate-800 border border-emerald-500/70 rounded-lg font-mono font-bold text-white text-xs text-right focus:outline-none focus:ring-2 focus:ring-emerald-400"
              aria-label="Distancia real desde la referencia en metros"
            />
            <span className="text-[11px] font-mono text-slate-400">m</span>
          </div>

          <button
            type="button"
            onClick={() => confirmApply()}
            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Check size={12} />
            <span>Aplicar</span>
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={cancel}
        className="hidden sm:inline-flex p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
        title="Cancelar (Esc)"
      >
        <X size={14} />
      </button>
    </div>
  );
});

RelativeReferenceBanner.displayName = 'RelativeReferenceBanner';
