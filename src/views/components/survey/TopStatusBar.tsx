/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: TopStatusBar.tsx
 * Barra Superior Minimalista (Directiva AGENTS.md / Cero Ruido Contextual).
 * Estructura: [ ☰ Menú ]  RelevadorBIM · Nivel               [ ⛶ ]
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState, useEffect } from 'react';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import { Menu, Maximize, Minimize, Filter, Mic, Ruler } from 'lucide-react';

interface TopStatusBarProps {
  onOpenMenu: () => void;
  onOpenBatchSelect?: () => void;
  onOpenVoiceAssistant?: () => void;
  isOnline?: boolean;
}

export const TopStatusBar: React.FC<TopStatusBarProps> = ({
  onOpenMenu,
  onOpenBatchSelect,
  onOpenVoiceAssistant,
  isOnline = true
}) => {
  const {
    project,
    showDimensions,
    toggleDimensions,
    labelDisplayMode,
    setLabelDisplayMode,
    selectedEntities,
    isMultiSelectMode
  } = useProjectStore();
  const [isFullscreen, setIsFullscreen] = useState(false);

  const cycleLabelMode = () => {
    if (labelDisplayMode === 'full') setLabelDisplayMode('circuit_element');
    else if (labelDisplayMode === 'circuit_element') setLabelDisplayMode('element_only');
    else setLabelDisplayMode('full');
  };

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      try {
        const el = document.documentElement as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void>;
        };
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        }
      } catch (err) {
        console.warn('No se pudo activar pantalla completa:', err);
      }
    } else {
      try {
        const doc = document as Document & {
          webkitExitFullscreen?: () => Promise<void>;
        };
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } catch (err) {
        console.warn('No se pudo salir de pantalla completa:', err);
      }
    }
  };

  return (
    <header className="absolute top-3 left-3 right-3 flex items-center justify-between p-1.5 sm:p-2 bg-white/90 backdrop-blur-md rounded-2xl shadow-sm border border-slate-200 z-10 text-xs">
      {/* Extremo Izquierdo: Botón Menú Principal + Identificación */}
      <div className="flex items-center gap-1.5 sm:gap-2 pl-0.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Abrir menú principal"
          className="flex items-center justify-center gap-1.5 min-h-[38px] min-w-[38px] px-2.5 sm:px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold shadow-xs transition-all active:scale-95 shrink-0 cursor-pointer"
          title="Menú principal (Archivo, Exportar, Configuración)"
        >
          <Menu size={17} />
          <span className="hidden sm:inline">Menú</span>
        </button>

        <div className="flex items-center gap-1 sm:gap-1.5 ml-0.5 min-w-0 truncate">
          <span className="font-bold text-slate-800 tracking-tight shrink-0">
            <span className="hidden sm:inline">RelevadorBIM</span>
            <span className="sm:hidden">BIM</span>
          </span>
          <span className="text-slate-400 shrink-0">·</span>
          <span className="text-slate-600 font-medium truncate text-[11px] sm:text-xs">
            {project.levels.find((l) => l.id === project.activeLevelId)?.name || 'Planta'}
          </span>
          {!isOnline && (
            <span
              className="flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full border border-amber-200 shrink-0"
              title="Modo sin conexión. Los cambios se guardan localmente en el dispositivo."
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              Offline
            </span>
          )}
        </div>
      </div>

      {/* Extremo Derecho: Controles minimalistas de visualización ([ Cotas ] [ ⛶ ]) y accesos compactos */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {/* Toggle de Cotas en Plano (Directiva AGENTS.md §2.2) */}
        <button
          type="button"
          onClick={toggleDimensions}
          aria-label={showDimensions ? 'Ocultar cotas en plano' : 'Mostrar cotas en plano'}
          aria-pressed={showDimensions}
          className={`flex items-center justify-center gap-1 min-h-[38px] min-w-[38px] px-2 sm:px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
            showDimensions
              ? 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-300'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-500 border-slate-200'
          }`}
          title={showDimensions ? 'Ocultar cotas en el plano' : 'Mostrar cotas en el plano'}
        >
          <Ruler size={15} />
          <span className="hidden sm:inline">Cotas</span>
        </button>

        {/* Selector de Rótulo de Bocas (1 Toque) */}
        <button
          type="button"
          onClick={cycleLabelMode}
          aria-label="Cambiar formato de etiquetas en plano"
          className="flex items-center justify-center gap-1 min-h-[38px] px-2 py-1.5 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-mono font-bold transition-colors cursor-pointer"
          title={`Formato de etiquetas en plano: ${
            labelDisplayMode === 'full'
              ? 'Completo (Tablero_Circuito_Boca)'
              : labelDisplayMode === 'circuit_element'
              ? 'Circuito y Boca (C1_B1)'
              : 'Solo Boca (B1)'
          }. Toca para cambiar.`}
        >
          <span className="text-[11px]" aria-hidden="true">🏷️</span>
          <span className="hidden sm:inline">
            {labelDisplayMode === 'full' ? 'TP_C1_B1' : labelDisplayMode === 'circuit_element' ? 'C1_B1' : 'B1'}
          </span>
          <span className="sm:hidden text-[10px]">
            {labelDisplayMode === 'full' ? 'TP·C1' : labelDisplayMode === 'circuit_element' ? 'C1·B1' : 'B1'}
          </span>
        </button>

        {/* Botón de Filtro / Selección por Lote */}
        {onOpenBatchSelect && (
          <button
            type="button"
            onClick={onOpenBatchSelect}
            aria-label="Filtrar o seleccionar elementos por lote"
            className={`flex items-center justify-center gap-1 min-h-[38px] min-w-[38px] px-2 sm:px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              selectedEntities.length > 0
                ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-300 shadow-2xs'
                : isMultiSelectMode
                ? 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-400 ring-2 ring-blue-300'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
            }`}
            title="Seleccionar por Filtro o Criterio (Paredes, Circuito, Caño, Boca, Estado)"
          >
            <Filter size={14} className={selectedEntities.length > 0 ? 'text-indigo-600' : isMultiSelectMode ? 'text-blue-600' : 'text-slate-500'} />
            {selectedEntities.length > 0 && (
              <span className="font-bold text-[10px] sm:text-[11px] text-indigo-700">
                {selectedEntities.length}
              </span>
            )}
            <span className="hidden sm:inline">
              {selectedEntities.length > 0 ? `Lote` : 'Filtro'}
            </span>
          </button>
        )}

        {/* Botón Asistente de Voz / Dictado (1 Toque) */}
        {onOpenVoiceAssistant && (
          <button
            type="button"
            onClick={onOpenVoiceAssistant}
            className="flex items-center justify-center min-h-[38px] min-w-[38px] px-2 py-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-700 transition-colors cursor-pointer shrink-0"
            title="Asistente de Voz / Comandos (Ctrl+K)"
            aria-label="Abrir Asistente de Voz"
          >
            <Mic size={15} />
            <span className="hidden sm:inline font-bold text-[11px] ml-1">Voz</span>
          </button>
        )}

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Activar pantalla completa'}
          className={`flex items-center justify-center min-h-[38px] min-w-[38px] p-1.5 rounded-xl transition-colors cursor-pointer ${
            isFullscreen ? 'text-blue-600 bg-blue-50' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
          }`}
          title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa (ocultar barras del navegador)'}
        >
          {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
        </button>
      </div>
    </header>
  );
};
