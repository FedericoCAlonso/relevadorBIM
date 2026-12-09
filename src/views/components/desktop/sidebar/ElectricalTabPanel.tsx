/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SUBCOMPONENTE DE VISTA: ElectricalTabPanel.tsx
 * Herramientas eléctricas del panel izquierdo: paleta de símbolos AEA,
 * trazado de cañerías, generación de presuntas y gestión de circuitos/tableros.
 * Los inspectores de boca, cañería y lote se presentan en el panel derecho
 * contextual (`DesktopInspectorDrawer`).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState, memo } from 'react';
import { Network, Server, GitFork, Zap, Sparkles, Check, Trash2 } from 'lucide-react';
import { useProjectStore } from '../../../../viewmodels/useProjectStore';
import { useElectricalViewModel } from '../../../../viewmodels/useElectricalViewModel';
import type { Panel } from '../../../../models/electrical/ElectricalModel';
import { getPlantaSymbolCategories, getSymbolsByCategory } from '../../../../models/electrical/symbolsLib';
import { AeaSymbolIcon } from '../../electrical/AeaSymbolIcon';
import { CircuitsSubTabPanel } from './CircuitsSubTabPanel';
import { PanelsSubTabPanel } from './PanelsSubTabPanel';

interface ElectricalTabPanelProps {
  electricalSubTab: 'network' | 'circuits' | 'panels';
  onChangeElectricalSubTab: (tab: 'network' | 'circuits' | 'panels') => void;
  onOpenCircuits?: () => void;
  onOpenElectricalReport?: () => void;
  selectedSymbolId: string | null;
  onSelectSymbol: (symbolId: string | null) => void;
  isConnectingConduit: boolean;
  onToggleConnectConduit: () => void;
}

export const ElectricalTabPanel: React.FC<ElectricalTabPanelProps> = memo(({
  electricalSubTab,
  onChangeElectricalSubTab,
  onOpenCircuits,
  onOpenElectricalReport,
  selectedSymbolId,
  onSelectSymbol,
  isConnectingConduit,
  onToggleConnectConduit
}) => {
  const { project } = useProjectStore();
  const {
    presumedConduitsCountInActiveLevel,
    generateOrRecalculatePresumedConduits,
    confirmAllPresumedConduits,
    clearPresumedConduitsInActiveLevel
  } = useElectricalViewModel();
  const [activeCategory, setActiveCategory] = useState<string>('iluminacion');
  const [editingPanelId, setEditingPanelId] = useState<string | null>(null);

  const symbols = getSymbolsByCategory(activeCategory);

  const handleEditPanelFromCircuits = (panel: Panel) => {
    setEditingPanelId(panel.id);
    onChangeElectricalSubTab('panels');
  };

  return (
    <div className="space-y-3">
      {/* Sub-selector de instalaciones */}
      <div className="grid grid-cols-3 gap-1 bg-slate-200/80 p-1 rounded-xl text-xs">
        <button
          type="button"
          onClick={() => onChangeElectricalSubTab('network')}
          className={`py-1.5 rounded-lg text-[10px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
            electricalSubTab === 'network'
              ? 'bg-white text-blue-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Network size={12} className="text-blue-600" />
          <span>Red</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeElectricalSubTab('circuits')}
          className={`py-1.5 rounded-lg text-[10px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
            electricalSubTab === 'circuits'
              ? 'bg-white text-blue-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <GitFork size={12} className="text-blue-600" />
          <span>Ctos ({project.circuits.length})</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeElectricalSubTab('panels')}
          className={`py-1.5 rounded-lg text-[10px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
            electricalSubTab === 'panels'
              ? 'bg-white text-blue-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Server size={12} className="text-blue-600" />
          <span>Tabl. ({project.panels.length})</span>
        </button>
      </div>

      {electricalSubTab === 'circuits' && (
        <CircuitsSubTabPanel
          onOpenCircuits={onOpenCircuits}
          onOpenElectricalReport={onOpenElectricalReport}
          onEditPanel={handleEditPanelFromCircuits}
        />
      )}

      {electricalSubTab === 'panels' && (
        <PanelsSubTabPanel
          onOpenCircuits={onOpenCircuits}
          editingPanelId={editingPanelId}
          onSetEditingPanelId={setEditingPanelId}
          onAddCircuitForPanel={() => onChangeElectricalSubTab('circuits')}
        />
      )}

      {electricalSubTab === 'network' && (
        <div className="space-y-3">
          {/* Trazar Cañería */}
          <button
            type="button"
            onClick={onToggleConnectConduit}
            className={`w-full py-2.5 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-2 cursor-pointer ${
              isConnectingConduit
                ? 'bg-amber-600 border-amber-700 text-white animate-pulse shadow-md'
                : 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100 shadow-xs'
            }`}
          >
            <Zap size={15} className={isConnectingConduit ? 'text-white' : 'text-amber-600'} />
            <span>{isConnectingConduit ? 'Tocá bocas para unirlas' : 'Trazar Cañería entre Bocas'}</span>
          </button>

          {/* Categorías de Símbolos */}
          <div className="flex gap-1 overflow-x-auto pb-1 border-b border-slate-200 scrollbar-none">
            {getPlantaSymbolCategories().map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  activeCategory === cat.id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Grilla de Símbolos AEA */}
          <div className="grid grid-cols-3 gap-1.5">
            {symbols.map((sym) => {
              const isSelected = selectedSymbolId === sym.id;
              return (
                <button
                  key={sym.id}
                  type="button"
                  onClick={() => onSelectSymbol(isSelected ? null : sym.id)}
                  className={`flex flex-col items-center justify-center p-2 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-300 shadow-xs'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <AeaSymbolIcon symbolId={sym.id} size={28} />
                  <span className="text-[9px] font-medium text-slate-700 mt-1.5 truncate w-full text-center">
                    {sym.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Canalizaciones Presuntas */}
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                <Sparkles size={12} className="text-violet-600" />
                <span>Tendido Presunto</span>
              </span>
              {presumedConduitsCountInActiveLevel > 0 && (
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-800">
                  {presumedConduitsCountInActiveLevel} tramos
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => generateOrRecalculatePresumedConduits()}
                className="flex-1 py-1.5 px-2 bg-white hover:bg-violet-50 border border-violet-300 text-violet-900 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
              >
                {presumedConduitsCountInActiveLevel > 0 ? 'Recalcular' : 'Estimar Tendido'}
              </button>
              {presumedConduitsCountInActiveLevel > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => confirmAllPresumedConduits()}
                    className="py-1.5 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    title="Confirmar todos los tramos presuntos del nivel como reales"
                  >
                    <Check size={12} />
                    <span>OK</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => clearPresumedConduitsInActiveLevel()}
                    className="p-1.5 bg-white hover:bg-red-50 border border-slate-200 text-slate-500 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                    title="Descartar tramos presuntos de este nivel"
                  >
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
ElectricalTabPanel.displayName = 'ElectricalTabPanel';
