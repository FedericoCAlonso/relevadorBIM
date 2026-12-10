/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPONENTE DE VISTA: CanvasLayersPopover.tsx (Patrón Estricto MVVM)
 * Responsabilidad Única (SRP):
 * Botón flotante de "Capas" sobre el lienzo CAD (escritorio y móvil) con panel
 * desplegable compacto de divulgación progresiva para encender/apagar capas
 * (arquitectura, ambientes, instalación eléctrica, cañerías, cotas, textos,
 * grilla y plano de fondo) y aplicar presets rápidos en 1 toque.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState, useRef, useEffect } from 'react';
import { Layers, Eye, EyeOff, RotateCcw } from 'lucide-react';
import {
  CANVAS_LAYER_DEFINITIONS,
  CANVAS_LAYER_PRESETS,
  countHiddenCanvasLayers,
  detectMatchingCanvasLayerPreset,
  type CanvasLayerKey,
  type CanvasLayerPresetId,
  type CanvasLayerVisibility
} from '../../../../models/cad/CanvasLayerVisibility';

interface CanvasLayersPopoverProps {
  isDesktop: boolean;
  layerVisibility: CanvasLayerVisibility;
  hasUnderlay: boolean;
  isUnderlayVisible: boolean;
  onToggleCanvasLayer: (layerId: CanvasLayerKey) => void;
  onApplyCanvasLayerPreset: (presetId: CanvasLayerPresetId) => void;
  onResetCanvasLayers: () => void;
  onToggleUnderlayVisibility?: () => void;
}

export const CanvasLayersPopover: React.FC<CanvasLayersPopoverProps> = React.memo(
  ({
    isDesktop,
    layerVisibility,
    hasUnderlay,
    isUnderlayVisible,
    onToggleCanvasLayer,
    onApplyCanvasLayerPreset,
    onResetCanvasLayers,
    onToggleUnderlayVisibility
  }) => {
    const [isOpen, setIsOpen] = useState(false);
    const wrapperRef = useRef<HTMLDivElement | null>(null);

    const hiddenCount = countHiddenCanvasLayers(layerVisibility, {
      hasUnderlay,
      isUnderlayVisible
    });
    const activePreset = detectMatchingCanvasLayerPreset(layerVisibility);

    useEffect(() => {
      if (!isOpen) return;

      const handleOutsidePointerDown = (e: PointerEvent) => {
        if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
          setIsOpen(false);
        }
      };

      const handleEscapeKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setIsOpen(false);
        }
      };

      document.addEventListener('pointerdown', handleOutsidePointerDown);
      window.addEventListener('keydown', handleEscapeKey);
      return () => {
        document.removeEventListener('pointerdown', handleOutsidePointerDown);
        window.removeEventListener('keydown', handleEscapeKey);
      };
    }, [isOpen]);

    const handleResetAll = () => {
      onResetCanvasLayers();
      if (hasUnderlay && !isUnderlayVisible) {
        onToggleUnderlayVisibility?.();
      }
    };

    const buttonSizeClass = isDesktop ? 'w-9 h-9' : 'w-11 h-11';
    const iconSize = isDesktop ? 16 : 18;

    return (
      <div
        ref={wrapperRef}
        className="relative"
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label="Mostrar u ocultar capas del plano"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className={`relative ${buttonSizeClass} backdrop-blur-md shadow-md rounded-xl border flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
            isOpen
              ? 'bg-slate-900 text-white border-slate-900 ring-2 ring-blue-400'
              : hiddenCount > 0
              ? 'bg-indigo-600 text-white border-indigo-700'
              : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-white'
          }`}
          title={
            hiddenCount > 0
              ? `Capas del plano (${hiddenCount} oculta${hiddenCount === 1 ? '' : 's'})`
              : 'Mostrar u ocultar capas del plano'
          }
        >
          <Layers size={iconSize} />
          {hiddenCount > 0 && (
            <span className="absolute -top-1 -left-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-extrabold flex items-center justify-center shadow-xs pointer-events-none">
              {hiddenCount}
            </span>
          )}
        </button>

        {isOpen && (
          <div
            role="dialog"
            aria-label="Control de capas del plano"
            className="absolute top-0 right-full mr-2 w-64 sm:w-72 bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200 p-3 z-30 text-xs space-y-2.5 animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Cabecera */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-1.5">
                <Layers size={14} className="text-blue-600" />
                <span className="font-bold text-slate-900 text-xs">Capas del Plano</span>
              </div>
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold transition-colors cursor-pointer"
                >
                  <RotateCcw size={10} />
                  <span>Mostrar todo</span>
                </button>
              )}
            </div>

            {/* Presets rápidos de 1 toque */}
            <div className="grid grid-cols-4 gap-1">
              {CANVAS_LAYER_PRESETS.map((preset) => {
                const isSelected = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onApplyCanvasLayerPreset(preset.id)}
                    title={preset.description}
                    className={`py-1 px-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer truncate ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Lista de interruptores por capa */}
            <div className="space-y-1 max-h-[55vh] overflow-y-auto pr-0.5">
              {CANVAS_LAYER_DEFINITIONS.map((layer) => {
                const visible = layerVisibility[layer.id];
                return (
                  <button
                    key={layer.id}
                    type="button"
                    role="switch"
                    aria-checked={visible}
                    onClick={() => onToggleCanvasLayer(layer.id)}
                    title={layer.description}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      visible
                        ? 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                        : 'bg-slate-100/80 border-slate-200/70 text-slate-400 hover:bg-slate-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className={`text-[11px] font-bold leading-tight truncate ${visible ? 'text-slate-800' : 'text-slate-400 line-through'}`}>
                        {layer.label}
                      </div>
                      <div className="text-[9.5px] text-slate-400 truncate leading-tight">
                        {layer.description}
                      </div>
                    </div>
                    <span
                      className={`p-1 rounded-lg shrink-0 ${
                        visible ? 'bg-blue-50 text-blue-600' : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </span>
                  </button>
                );
              })}

              {hasUnderlay && onToggleUnderlayVisibility && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={isUnderlayVisible}
                  onClick={onToggleUnderlayVisibility}
                  title="Lámina de fondo o croquis de calco cargado en este nivel"
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    isUnderlayVisible
                      ? 'bg-sky-50/70 border-sky-200 text-sky-900 hover:bg-sky-50'
                      : 'bg-slate-100/80 border-slate-200/70 text-slate-400 hover:bg-slate-100'
                  }`}
                >
                  <div className="min-w-0">
                    <div className={`text-[11px] font-bold leading-tight truncate ${isUnderlayVisible ? 'text-sky-900' : 'text-slate-400 line-through'}`}>
                      Plano de Fondo (Calco)
                    </div>
                    <div className="text-[9.5px] text-slate-400 truncate leading-tight">
                      Imagen o PDF de referencia del nivel
                    </div>
                  </div>
                  <span
                    className={`p-1 rounded-lg shrink-0 ${
                      isUnderlayVisible ? 'bg-sky-100 text-sky-700' : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {isUnderlayVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);
CanvasLayersPopover.displayName = 'CanvasLayersPopover';
