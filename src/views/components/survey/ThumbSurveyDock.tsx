/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: ThumbSurveyDock.tsx
 * Controlador Móvil Unificado y Ergonómico (Zona Natural del Pulgar).
 * Resuelve desbordes y encimamiento en pantallas pequeñas mediante:
 * 1. Pestañas de modo limpias: [ 📐 Muros ] vs [ ⚡ Eléctrico ]
 * 2. Inspector Contextual cuando hay un elemento seleccionado (Pared, Abertura, Boca, Cañería)
 * 3. Diseño flex adaptable sin desbordes horizontales para anchos desde 320px
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState, useCallback } from 'react';
import {
  CAD_SNAP_CONFIG,
  CONDUIT_ROUTING_PLANE_OPTIONS,
  CONDUIT_ROUTING_MODE_OPTIONS,
  WALL_JUSTIFICATION_OPTIONS
} from '../../../config';
import { useLaserViewModel } from '../../../viewmodels/useLaserViewModel';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import { confirmAction } from '../../../viewmodels/useDialogStore';
import type { RelativeTurnType } from '../../../viewmodels/useSurveyViewModel';
import type { OpeningSwing } from '../../../models/architecture/Opening';
import { type DimensionLine, calculateDimensionDistance } from '../../../models/architecture/DimensionLine';
import type { ConduitRoutingMode, ConduitRoutingPlane, ConduitVerificationStatus } from '../../../models/electrical/ElectricalModel';
import { getWallLength, flipWallMountedNodeSide, type WallJustification } from '../../../models/architecture/Wall';
import {
  createDefaultVerticalPortal,
  getPortalLevelsBadge,
  type VerticalPortalType
} from '../../../models/architecture/VerticalPortal';
import { useElectricalViewModel } from '../../../viewmodels/useElectricalViewModel';
import { useRelativeReferenceStore } from '../../../viewmodels/useRelativeReferenceStore';
import { getPlantaSymbolCategories, getSymbolsByCategory, getSymbolById } from '../../../models/electrical/symbolsLib';
import { AeaSymbolIcon } from '../electrical/AeaSymbolIcon';
import {
  Bluetooth,
  RotateCw,
  RotateCcw,
  MoveUp,
  Plus,
  CornerDownLeft,
  SlidersHorizontal,
  Undo2,
  Redo2,
  Zap,
  Ruler,
  DoorOpen,
  Split,
  Trash2,
  X,
  Cable,
  ArrowLeftRight,
  ArrowUpDown,
  Layers,
  Building2,
  Eye,
  AlertTriangle
} from 'lucide-react';
import { useWallElevationStore } from '../../../viewmodels/useWallElevationViewModel';

interface ThumbSurveyDockProps {
  relativeTurn: RelativeTurnType;
  onSelectTurn: (turn: RelativeTurnType) => void;
  customAngle: number;
  onChangeCustomAngle: (deg: number) => void;
  currentDistance: string;
  onChangeDistance: (val: string) => void;
  wallJustification?: WallJustification;
  onChangeJustification?: (j: WallJustification) => void;
  onCommitWall: () => void;
  selectedSymbolId?: string | null;
  onSelectSymbol?: (symbolId: string | null) => void;
  isConnectingConduit?: boolean;
  onToggleConnectConduit?: () => void;
  onOpenCircuits?: () => void;
  onOpenSchematicBuilder?: () => void;
  // Control móvil unificado sin menús flotantes
  pendingConduitStartId?: string | null;
  pendingConduitWaypoints?: Array<{ x: number; y: number }>;
  onUndoConduitWaypoint?: () => void;
  onClearConduitWaypoints?: () => void;
  onBreakConduitChain?: () => void;
  onCancelConnectingConduit?: () => void;
  sequenceRoutingMode?: ConduitRoutingMode;
  onChangeSequenceRoutingMode?: (mode: ConduitRoutingMode) => void;
  sequenceRoutingPlane?: ConduitRoutingPlane;
  onChangeSequenceRoutingPlane?: (plane: ConduitRoutingPlane) => void;
  chainConnectConduits?: boolean;
  onChangeChainConnectConduits?: (chainConnect: boolean) => void;
  sequenceVerificationStatus?: ConduitVerificationStatus;
  onChangeSequenceVerificationStatus?: (status: ConduitVerificationStatus) => void;
  sequencePrefix?: string;
  onChangeSequencePrefix?: (prefix: string) => void;
  sequenceCircuitId?: string | null;
  onChangeSequenceCircuitId?: (id: string | null) => void;
  autoConnectConduits?: boolean;
  onToggleAutoConnectConduits?: (val: boolean) => void;
  nextSuggestedLabel?: string;
  onClosePlacingSymbol?: () => void;
  editingConduitRouteId?: string | null;
  onStartEditingConduitRoute?: (conduitId: string) => void;
  onFinishEditingConduitRoute?: () => void;
  onStartRedesigningConduitRoute?: (conduitId: string) => void;
  onUndoEditingConduitWaypoint?: () => void;
  onCommitConduitWithTerminalReference?: () => void;
}

export const ThumbSurveyDock: React.FC<ThumbSurveyDockProps> = ({
  relativeTurn,
  onSelectTurn,
  customAngle,
  onChangeCustomAngle,
  currentDistance,
  onChangeDistance,
  wallJustification = 'interior',
  onChangeJustification,
  onCommitWall,
  selectedSymbolId,
  onSelectSymbol,
  isConnectingConduit,
  onToggleConnectConduit,
  onOpenCircuits,
  onOpenSchematicBuilder,
  pendingConduitStartId,
  pendingConduitWaypoints = [],
  onUndoConduitWaypoint,
  onClearConduitWaypoints,
  onBreakConduitChain,
  onCancelConnectingConduit,
  sequenceRoutingMode = 'schematic_arc',
  onChangeSequenceRoutingMode,
  sequenceRoutingPlane = 'ceiling_slab',
  onChangeSequenceRoutingPlane,
  chainConnectConduits = true,
  onChangeChainConnectConduits,
  sequenceVerificationStatus = 'verified',
  onChangeSequenceVerificationStatus,
  sequencePrefix = 'B',
  onChangeSequencePrefix,
  sequenceCircuitId = null,
  onChangeSequenceCircuitId,
  autoConnectConduits = true,
  onToggleAutoConnectConduits,
  nextSuggestedLabel = 'B1',
  onClosePlacingSymbol,
  editingConduitRouteId = null,
  onStartEditingConduitRoute,
  onFinishEditingConduitRoute,
  onStartRedesigningConduitRoute,
  onUndoEditingConduitWaypoint,
  onCommitConduitWithTerminalReference
}) => {
  const {
    activeAnchorVertexId,
    project,
    selectedEntity,
    selectedEntities,
    isMultiSelectMode,
    toggleMultiSelectMode,
    setSelectedEntity,
    clearSelection,
    undo,
    redo,
    canUndo,
    canRedo,
    deleteWall,
    updateOpening,
    deleteOpening,
    updateElectricalElement,
    deleteElectricalElement,
    updateConduit,
    deleteConduit,
    deleteDimensionLine,
    deleteColumn,
    deleteBeam,
    updateColumn,
    addColumn,
    addBeam,
    addExteriorZone,
    addVerticalPortal,
    updateVerticalPortal,
    deleteVerticalPortal
  } = useProjectStore();

  const {
    conduitOccupancy,
    presumedConduitsCountInActiveLevel,
    generateOrRecalculatePresumedConduits,
    confirmAllPresumedConduits,
    setConduitVerificationStatus
  } = useElectricalViewModel();

  const [dockMode, setDockMode] = useState<'survey' | 'electrical'>('survey');
  const [activeCategory, setActiveCategory] = useState<string>('iluminacion');
  const [showCustomAngleInput, setShowCustomAngleInput] = useState(false);

  // Distanciómetro Bluetooth
  const handleLaserMeasurement = useCallback((distM: number) => {
    onChangeDistance(distM.toFixed(3));
  }, [onChangeDistance]);

  const { status, connect, disconnect, clearError } = useLaserViewModel(handleLaserMeasurement);

  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));

  // Entidades seleccionadas
  const selectedWall = selectedEntity?.type === 'wall' ? project.walls.find((w) => w.id === selectedEntity.id) : null;
  const selectedOpening =
    selectedEntity?.type === 'opening' ? project.openings.find((o) => o.id === selectedEntity.id) : null;
  const selectedElectricalElement =
    selectedEntity?.type === 'electrical_element'
      ? project.electricalElements.find((e) => e.id === selectedEntity.id)
      : null;
  const selectedConduit =
    selectedEntity?.type === 'conduit' ? project.conduits.find((c) => c.id === selectedEntity.id) : null;
  const selectedColumn =
    selectedEntity?.type === 'column' ? (project.columns || []).find((c) => c.id === selectedEntity.id) : null;
  const selectedBeam =
    selectedEntity?.type === 'beam' ? (project.beams || []).find((b) => b.id === selectedEntity.id) : null;
  const selectedVerticalPortal =
    selectedEntity?.type === 'vertical_portal'
      ? (project.verticalPortals || []).find((p) => p.id === selectedEntity.id)
      : null;
  const selectedDimension =
    selectedEntity?.type === 'dimension'
      ? (project.dimensions || []).find((d: DimensionLine) => d.id === selectedEntity.id)
      : null;

  const anchorVertex = activeAnchorVertexId ? verticesMap.get(activeAnchorVertexId) : null;
  const anchorLabel = anchorVertex
    ? `(${anchorVertex.x.toFixed(2)}, ${anchorVertex.y.toFixed(2)})`
    : project.vertices.length === 0
    ? '(0, 0)'
    : 'Tocá esquina';

  const anchorX = anchorVertex?.x ?? 0;
  const anchorY = anchorVertex?.y ?? 0;

  const handleQuickAddColumn = () => {
    const id = addColumn({
      levelId: project.activeLevelId,
      x: anchorX,
      y: anchorY,
      width: 0.20,
      depth: 0.20,
      rotationDeg: 0,
      shape: 'rectangular',
      material: 'concrete'
    });
    setSelectedEntity({ type: 'column', id });
  };

  const handleQuickAddVerticalPortal = (type: VerticalPortalType) => {
    const activeIdx = project.levels.findIndex((l) => l.id === project.activeLevelId);
    const nextLevel = project.levels[activeIdx + 1] ?? project.levels[activeIdx - 1];
    const sameTypeCount = (project.verticalPortals || []).filter((p) => p.type === type).length;
    const draft = createDefaultVerticalPortal({
      type,
      baseLevelId: project.activeLevelId,
      targetLevelId: nextLevel?.id ?? project.activeLevelId,
      x: anchorVertex ? anchorX : 1.5,
      y: anchorVertex ? anchorY : 1.5,
      existingCount: sameTypeCount
    });
    const id = addVerticalPortal(draft);
    setSelectedEntity({ type: 'vertical_portal', id });
  };

  const handleQuickAddBeam = () => {
    const id = addBeam({
      levelId: project.activeLevelId,
      startX: anchorX,
      startY: anchorY,
      endX: anchorX + 2.0,
      endY: anchorY,
      width: 0.20,
      dropHeightM: 0.40
    });
    setSelectedEntity({ type: 'beam', id });
  };

  const renderLaserErrorToast = () => {
    if (!status.error) return null;
    return (
      <div className="fixed bottom-24 left-3 right-3 sm:left-auto sm:right-6 sm:max-w-md bg-slate-900/95 text-white p-3 rounded-2xl border border-amber-500/80 shadow-2xl z-50 flex items-start gap-2.5 text-xs animate-in slide-in-from-bottom duration-200">
        <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-amber-200">Distanciómetro Láser</p>
          <p className="text-slate-300 text-[11px] mt-0.5 leading-relaxed">{status.error}</p>
        </div>
        <button
          type="button"
          onClick={clearError}
          className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 shrink-0 cursor-pointer"
          title="Cerrar aviso"
        >
          <X size={15} />
        </button>
      </div>
    );
  };

  // ═════════════════════════════════════════════════════════════════════════
  // CASO 0A: EDICIÓN ACTIVA DE QUIEBRES DE CAÑERÍA (MODO EDICIÓN AVANZADA)
  // ═════════════════════════════════════════════════════════════════════════
  if (editingConduitRouteId && selectedConduit) {
    return (
      <footer
        className="fixed bottom-0 left-0 right-0 bg-slate-900/95 backdrop-blur-xl border-t border-amber-500/60 shadow-2xl p-2 sm:p-2.5 flex flex-col gap-2 z-30 touch-manipulation text-white animate-in slide-in-from-bottom duration-150 w-full max-w-full overflow-hidden"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="flex items-center justify-between text-xs border-b border-slate-800 pb-1.5 w-full min-w-0">
          <div className="flex items-center gap-1.5 truncate min-w-0">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
            <span className="font-bold text-amber-300 truncate">✏️ Quiebres en Canalización</span>
            <span className="text-[11px] font-mono text-slate-400 shrink-0">
              ({selectedConduit.waypoints?.length || 0} pts)
            </span>
          </div>
          {onFinishEditingConduitRoute && (
            <button
              type="button"
              onClick={onFinishEditingConduitRoute}
              className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition-colors cursor-pointer shrink-0 ml-2"
            >
              ✓ Listo
            </button>
          )}
        </div>
        <p className="text-[11px] text-slate-300 truncate w-full">
          Tocá el plano para sumar quiebres o arrastrá los círculos P1, P2...
        </p>
        <div className="flex items-center gap-2 pt-0.5 w-full min-w-0">
          {(selectedConduit.waypoints?.length || 0) > 0 && onUndoEditingConduitWaypoint && (
            <button
              type="button"
              onClick={onUndoEditingConduitWaypoint}
              className="flex-1 py-1.5 px-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer truncate"
            >
              <Undo2 size={13} className="shrink-0" />
              <span className="truncate">Deshacer quiebre</span>
            </button>
          )}
          {onStartRedesigningConduitRoute && (
            <button
              type="button"
              onClick={() => onStartRedesigningConduitRoute(selectedConduit.id)}
              className="py-1.5 px-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RotateCw size={13} className="shrink-0" />
              <span>Rediseñar</span>
            </button>
          )}
        </div>
      </footer>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // CASO 0B: TRAZADO ACTIVO DE CAÑERÍA (ZONA DEL PULGAR EN MÓVIL)
  // ═════════════════════════════════════════════════════════════════════════
  if (isConnectingConduit) {
    const isArc = sequenceRoutingMode === 'schematic_arc';
    return (
      <footer
        className="fixed bottom-0 left-0 right-0 bg-slate-900/95 backdrop-blur-xl border-t border-amber-500/60 shadow-2xl p-2 sm:p-2.5 flex flex-col gap-2 z-30 touch-manipulation text-white animate-in slide-in-from-bottom duration-150 w-full max-w-full overflow-hidden"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="flex items-center justify-between text-xs border-b border-slate-800 pb-1.5 w-full min-w-0">
          <div className="flex items-center gap-1.5 truncate min-w-0">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
            <span className="font-bold text-amber-300 truncate">
              {!pendingConduitStartId
                ? 'Paso 1: Tocá 1° boca en plano'
                : isArc
                ? 'Paso 2: Tocá boca final (Arco)'
                : (pendingConduitWaypoints?.length || 0) === 0
                ? 'Paso 2: Quiebres o boca final'
                : `Recorrido (${pendingConduitWaypoints?.length} pts) · Boca final`}
            </span>
          </div>
          {onCancelConnectingConduit && (
            <button
              type="button"
              onClick={onCancelConnectingConduit}
              className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer shrink-0 ml-1"
              title="Cancelar trazado (Esc)"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Fila de Controles Ergonómicos en el Pulgar */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
          {/* Conmutador Geometría */}
          <div className="flex items-center bg-slate-800 p-0.5 rounded-xl border border-slate-700 shrink-0">
            <button
              type="button"
              onClick={() => {
                onChangeSequenceRoutingMode?.('schematic_arc');
                onClearConduitWaypoints?.();
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                isArc ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              ⌒ Arco AEA
            </button>
            <button
              type="button"
              onClick={() => onChangeSequenceRoutingMode?.('orthogonal')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                !isArc ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              📐 90° Ortogonal
            </button>
          </div>

          {/* Selector de Vía de tendido */}
          <select
            value={sequenceRoutingPlane}
            onChange={(e) => onChangeSequenceRoutingPlane?.(e.target.value as ConduitRoutingPlane)}
            className="bg-slate-800 border border-slate-700 rounded-xl px-2 py-1 text-slate-200 text-xs focus:border-amber-500 focus:outline-none shrink-0"
          >
            {CONDUIT_ROUTING_PLANE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.iconSymbol} {opt.label}
              </option>
            ))}
          </select>

          {/* Deshacer último quiebre en modo ortogonal */}
          {!isArc && (pendingConduitWaypoints?.length || 0) > 0 && onUndoConduitWaypoint && (
            <button
              type="button"
              onClick={onUndoConduitWaypoint}
              className="px-2.5 py-1 bg-amber-950/90 border border-amber-600 text-amber-300 rounded-xl text-xs font-mono font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              title="Deshacer último quiebre"
            >
              <Undo2 size={12} />
              <span>{pendingConduitWaypoints.length}</span>
            </button>
          )}

          {/* Modo Cadena Continua */}
          {onChangeChainConnectConduits && (
            <button
              type="button"
              onClick={() => onChangeChainConnectConduits(!chainConnectConduits)}
              className={`px-2.5 py-1 rounded-xl text-xs font-bold border shrink-0 cursor-pointer transition-colors ${
                chainConnectConduits
                  ? 'bg-emerald-950/90 border-emerald-500 text-emerald-300'
                  : 'bg-slate-800 border-slate-700 text-slate-300'
              }`}
              title="Cadena continua: la boca tocada sigue como inicio del siguiente tramo"
            >
              {chainConnectConduits ? '🔗 Cadena' : '⇄ Pares'}
            </button>
          )}

          {/* Soltar rama actual en modo cadena */}
          {chainConnectConduits && pendingConduitStartId && onBreakConduitChain && (
            <button
              type="button"
              onClick={onBreakConduitChain}
              className="px-2.5 py-1 bg-slate-800 border border-slate-600 text-slate-200 rounded-xl text-xs font-bold shrink-0 cursor-pointer"
              title="Soltar boca actual para iniciar otra rama"
            >
              ✂ Rama
            </button>
          )}

          {/* Estado Real / Presunto */}
          {onChangeSequenceVerificationStatus && (
            <button
              type="button"
              onClick={() =>
                onChangeSequenceVerificationStatus(
                  sequenceVerificationStatus === 'presumed' ? 'verified' : 'presumed'
                )
              }
              className={`px-2.5 py-1 rounded-xl text-xs font-bold border shrink-0 cursor-pointer transition-colors ${
                sequenceVerificationStatus === 'presumed'
                  ? 'bg-violet-950/90 border-violet-500 text-violet-200'
                  : 'bg-slate-800 border-slate-700 text-slate-200'
              }`}
              title="Alternar entre tramo Real (verificado) y Presunto (estimado)"
            >
              {sequenceVerificationStatus === 'presumed' ? '⋯ Presunto' : '— Real'}
            </button>
          )}

          {/* Remate en etiqueta de referencia */}
          {pendingConduitStartId && onCommitConduitWithTerminalReference && (
            <button
              type="button"
              onClick={onCommitConduitWithTerminalReference}
              className="px-2.5 py-1 bg-sky-950/90 border border-sky-600 text-sky-300 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer hover:bg-sky-900 transition-colors"
              title="Rematar cañería en una etiqueta de referencia / pase"
            >
              <span>➔ Rematar Etiqueta</span>
            </button>
          )}
        </div>
      </footer>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // CASO 0C: EMPLAZAMIENTO DE SÍMBOLO (SUSTITUYE MENÚ FLOTANTE EN MÓVIL)
  // ═════════════════════════════════════════════════════════════════════════
  if (selectedSymbolId) {
    const sym = getSymbolById(selectedSymbolId);
    return (
      <footer
        className="fixed bottom-0 left-0 right-0 bg-slate-900/95 backdrop-blur-xl border-t border-sky-500/60 shadow-2xl p-2 sm:p-2.5 flex flex-col gap-2 z-30 touch-manipulation text-white animate-in slide-in-from-bottom duration-150 w-full max-w-full overflow-hidden"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="flex items-center justify-between text-xs border-b border-slate-800 pb-1.5 w-full min-w-0">
          <div className="flex items-center gap-1.5 truncate min-w-0">
            <span className="text-sky-400 font-bold shrink-0">⚡</span>
            <span className="font-bold text-sky-200 truncate max-w-[140px] sm:max-w-[180px]">
              {sym?.label || 'Boca Eléctrica'}
            </span>
            <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/80 border border-emerald-700 px-1.5 py-0.5 rounded font-bold shrink-0">
              {nextSuggestedLabel}
            </span>
          </div>
          {onClosePlacingSymbol && (
            <button
              type="button"
              onClick={onClosePlacingSymbol}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-300 hover:text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 ml-1 transition-transform"
              title="Finalizar colocación (Esc)"
            >
              <X size={13} />
              <span>Finalizar</span>
            </button>
          )}
        </div>

        {/* Fila de Configuración en el Pulgar */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
          <div className="flex items-center gap-1 bg-slate-800 px-2 py-1 rounded-xl border border-slate-700 shrink-0">
            <span className="text-[10px] text-slate-400">Pref:</span>
            <input
              type="text"
              value={sequencePrefix}
              onChange={(e) => onChangeSequencePrefix?.(e.target.value)}
              className="w-10 bg-transparent text-center font-mono font-bold text-white text-xs focus:outline-none"
            />
          </div>

          <select
            value={sequenceCircuitId || ''}
            onChange={(e) => onChangeSequenceCircuitId?.(e.target.value || null)}
            className="bg-slate-800 border border-slate-700 rounded-xl px-2 py-1 text-slate-200 text-xs focus:border-sky-500 focus:outline-none max-w-[130px] truncate shrink-0"
          >
            <option value="">(Sin circuito)</option>
            {project.circuits.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <label className="flex items-center gap-1 bg-slate-800 px-2 py-1 rounded-xl border border-slate-700 shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={autoConnectConduits}
              onChange={(e) => onToggleAutoConnectConduits?.(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-sky-600 focus:ring-0 bg-slate-700 border-slate-600"
            />
            <span className="text-[11px] text-slate-300">Enlazar</span>
          </label>

          {autoConnectConduits && (
            <>
              <select
                value={sequenceRoutingPlane}
                onChange={(e) => onChangeSequenceRoutingPlane?.(e.target.value as ConduitRoutingPlane)}
                className="bg-slate-800 border border-slate-700 rounded-xl px-2 py-1 text-slate-200 text-xs focus:border-sky-500 focus:outline-none shrink-0"
              >
                {CONDUIT_ROUTING_PLANE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.iconSymbol} {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={sequenceRoutingMode}
                onChange={(e) => onChangeSequenceRoutingMode?.(e.target.value as ConduitRoutingMode)}
                className="bg-slate-800 border border-slate-700 rounded-xl px-2 py-1 text-slate-200 text-xs focus:border-sky-500 focus:outline-none shrink-0"
              >
                {CONDUIT_ROUTING_MODE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.iconSymbol} {opt.label}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </footer>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // CASO 1A: INSPECTOR DE SELECCIÓN POR LOTE (Múltiples elementos)
  // ═════════════════════════════════════════════════════════════════════════
  if (selectedEntities.length > 1) {
    const selectedWalls = project.walls.filter((w) =>
      selectedEntities.some((se) => se.type === 'wall' && se.id === w.id)
    );
    const areOnlyWalls = selectedWalls.length === selectedEntities.length;
    const totalWallLen = selectedWalls.reduce(
      (acc, w) => acc + getWallLength(w, verticesMap),
      0
    );

    return (
      <footer
        className="fixed bottom-0 left-0 right-0 bg-slate-900/95 backdrop-blur-xl border-t border-indigo-500/60 shadow-2xl p-2.5 flex flex-col gap-2 z-20 touch-manipulation text-white animate-in slide-in-from-bottom duration-150 w-full max-w-full overflow-hidden"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="flex items-center justify-between text-xs px-1 w-full min-w-0">
          <div className="flex items-center gap-1.5 font-bold text-indigo-300 truncate min-w-0">
            <span className="w-2 h-2 rounded-full bg-indigo-400 animate-ping shrink-0" />
            <span className="truncate">
              {areOnlyWalls
                ? `🧱 ${selectedWalls.length} paredes seleccionadas (${totalWallLen.toFixed(1)} m)`
                : `📦 Lote: ${selectedEntities.length} elementos seleccionados`}
            </span>
          </div>
          <button
            type="button"
            onClick={clearSelection}
            className="p-1 text-slate-400 hover:text-white rounded-lg shrink-0 ml-1 cursor-pointer"
            title="Deseleccionar todos"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex items-center gap-2 py-0.5 w-full min-w-0">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('open-bulk-edit-modal'))}
            className="flex-1 py-2 px-3 bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer truncate"
          >
            <SlidersHorizontal size={14} className="shrink-0" />
            <span className="truncate">Editar en Lote</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const ok = await confirmAction({
                title: `Eliminar ${selectedEntities.length} elementos`,
                message: 'Se eliminarán todos los elementos seleccionados del relevamiento.',
                confirmLabel: 'Eliminar'
              });
              if (ok) {
                selectedEntities.forEach((entity) => {
                  if (entity.type === 'wall') deleteWall(entity.id);
                  else if (entity.type === 'opening') deleteOpening(entity.id);
                  else if (entity.type === 'electrical_element') deleteElectricalElement(entity.id);
                  else if (entity.type === 'conduit') deleteConduit(entity.id);
                  else if (entity.type === 'dimension') deleteDimensionLine(entity.id);
                  else if (entity.type === 'column') deleteColumn(entity.id);
                  else if (entity.type === 'beam') deleteBeam(entity.id);
                  else if (entity.type === 'vertical_portal') deleteVerticalPortal(entity.id);
                });
                clearSelection();
              }
            }}
            className="py-2 px-3 bg-red-600/20 hover:bg-red-600 active:scale-95 text-red-300 hover:text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border border-red-500/40 transition-all cursor-pointer shrink-0"
            title="Eliminar todos los elementos seleccionados"
          >
            <Trash2 size={14} className="shrink-0" />
            <span>Eliminar Lote</span>
          </button>
        </div>
      </footer>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // CASO 1B: INSPECTOR CONTEXTUAL (Elemento Único Seleccionado en el Plano)
  // ═════════════════════════════════════════════════════════════════════════
  if (selectedWall || selectedOpening || selectedElectricalElement || selectedConduit || selectedColumn || selectedBeam || selectedDimension || selectedVerticalPortal) {
    return (
      <footer
        className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-2xl p-2 sm:p-2.5 flex flex-col gap-2 z-20 touch-manipulation animate-in slide-in-from-bottom duration-150 w-full max-w-full overflow-hidden"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {/* ── Inspector de Muro ── */}
        {selectedWall && (() => {
          const wallLen = getWallLength(selectedWall, verticesMap);
          return (
            <>
              <div className="flex items-center justify-between text-xs px-1 w-full min-w-0">
                <div className="flex items-center gap-1.5 font-medium text-slate-800 truncate min-w-0">
                  <Ruler size={14} className="text-blue-600 shrink-0" />
                  <span className="font-bold shrink-0">Muro:</span>
                  <span className="font-mono font-bold text-blue-950 shrink-0">{wallLen.toFixed(2)}m</span>
                  <span className="text-slate-400 text-[11px] truncate">({Math.round(selectedWall.thickness * 100)}cm)</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={toggleMultiSelectMode}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                      isMultiSelectMode
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                    }`}
                    title="Activar selección múltiple de paredes en el plano"
                  >
                    <Layers size={11} />
                    <span>+ Lote</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedEntity(null)}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded-lg shrink-0 ml-1"
                    title="Cerrar selección"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
                <button
                  type="button"
                  onClick={() => useWallElevationStore.getState().openElevation(selectedWall.id)}
                  className="flex items-center gap-1 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap"
                  title="Ver alzado y elevación 2D del muro"
                >
                  <Eye size={13} />
                  <span>Alzado</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    useRelativeReferenceStore.getState().startForTarget({
                      type: 'wall',
                      id: selectedWall.id
                    })
                  }
                  className="flex items-center gap-1 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer"
                  title="Ubicar este muro a una distancia exacta desde cualquier referencia"
                >
                  <span>⌖ Desde ref.</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-wall-edit-modal'))}
                  className="flex items-center gap-1 px-3 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap"
                >
                  <SlidersHorizontal size={13} />
                  <span>Modificar</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent('open-wall-edit-modal', { detail: { tab: 'geometria' } })
                    )
                  }
                  className="flex items-center gap-1 px-3 py-2 bg-violet-600 hover:bg-violet-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer"
                  title="Achaflanar esquina (ochava) o curvar este muro"
                >
                  <span>Ochava / Curva</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const event = new CustomEvent('open-opening-modal', { detail: { type: 'door' } });
                    window.dispatchEvent(event);
                  }}
                  className="flex items-center gap-1 px-3 py-2 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap"
                >
                  <DoorOpen size={13} />
                  <span>+ Puerta</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const event = new CustomEvent('open-opening-modal', { detail: { type: 'window' } });
                    window.dispatchEvent(event);
                  }}
                  className="flex items-center gap-1 px-3 py-2 bg-sky-600 hover:bg-sky-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap"
                >
                  <span>+ Ventana</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-tee-modal'))}
                  className="flex items-center gap-1 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap"
                >
                  <Split size={13} />
                  <span>Empalme T</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    deleteWall(selectedWall.id);
                    setSelectedEntity(null);
                  }}
                  className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-colors ml-auto flex-shrink-0"
                  title="Eliminar muro"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </>
          );
        })()}

        {/* ── Inspector de Abertura (Puerta / Ventana) ── */}
        {selectedOpening && (
          <>
            <div className="flex items-center justify-between text-xs px-1 w-full min-w-0">
              <div className="flex items-center gap-1.5 font-medium text-slate-800 truncate min-w-0">
                <DoorOpen size={14} className="text-blue-600 shrink-0" />
                <span className="font-bold shrink-0">{selectedOpening.type === 'door' ? 'Puerta' : 'Ventana'}:</span>
                <span className="font-mono font-bold text-blue-950 truncate">{selectedOpening.width.toFixed(2)}m</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg shrink-0 ml-1"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
              {selectedOpening.type === 'door' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = selectedOpening.swing || 'left_in';
                      const nextSwing: OpeningSwing =
                        cur === 'left_in'
                          ? 'right_in'
                          : cur === 'right_in'
                          ? 'left_in'
                          : cur === 'left_out'
                          ? 'right_out'
                          : 'left_out';
                      updateOpening(selectedOpening.id, { swing: nextSwing });
                    }}
                    className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 rounded-xl text-xs font-semibold whitespace-nowrap border border-slate-300"
                  >
                    <ArrowLeftRight size={13} />
                    <span>Invertir Mano</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const cur = selectedOpening.swing || 'left_in';
                      const nextSwing: OpeningSwing =
                        cur === 'left_in'
                          ? 'left_out'
                          : cur === 'left_out'
                          ? 'left_in'
                          : cur === 'right_in'
                          ? 'right_out'
                          : 'right_in';
                      updateOpening(selectedOpening.id, { swing: nextSwing });
                    }}
                    className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 rounded-xl text-xs font-semibold whitespace-nowrap border border-slate-300"
                  >
                    <ArrowUpDown size={13} />
                    <span>Invertir Sentido</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-opening-edit-modal'))}
                className="flex items-center gap-1 px-3 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap"
              >
                <SlidersHorizontal size={13} />
                <span>Editar Medidas</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  deleteOpening(selectedOpening.id);
                  setSelectedEntity(null);
                }}
                className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-colors ml-auto flex-shrink-0"
                title="Eliminar abertura"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </>
        )}

        {/* ── Inspector de Boca Eléctrica ── */}
        {selectedElectricalElement && (() => {
          const circ = selectedElectricalElement.circuitId
            ? project.circuits.find((c) => c.id === selectedElectricalElement.circuitId)
            : null;

          return (
            <>
              <div className="flex items-center justify-between text-xs px-1 w-full min-w-0">
                <div className="flex items-center gap-1.5 font-medium text-slate-800 truncate min-w-0">
                  <Zap size={14} className="text-amber-500 shrink-0" />
                  <span className="font-bold truncate">{selectedElectricalElement.label || 'Boca'}</span>
                  <span className="text-slate-400 text-[11px] shrink-0">({selectedElectricalElement.heightZ.toFixed(2)}m)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEntity(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg shrink-0 ml-1"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
                {/* Modal Propiedades Completas */}
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-element-edit-modal'))}
                  className="flex items-center gap-1 px-3 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap"
                  title="Propiedades completas de la boca"
                >
                  <SlidersHorizontal size={13} />
                  <span>Propiedades</span>
                </button>
                {/* Ciclar Circuito */}
                {project.circuits.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const curIdx = project.circuits.findIndex((c) => c.id === selectedElectricalElement.circuitId);
                      const nextIdx = (curIdx + 1) % (project.circuits.length + 1);
                      const nextCircuitId = nextIdx === project.circuits.length ? null : project.circuits[nextIdx].id;
                      updateElectricalElement(selectedElectricalElement.id, { circuitId: nextCircuitId });
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 rounded-xl text-xs font-semibold whitespace-nowrap border border-slate-300"
                    title="Ciclar circuito"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: circ?.color || '#94a3b8' }}
                    />
                    <span>{circ ? circ.name.split(' ')[0] : 'Sin Circuito'}</span>
                  </button>
                )}

                {/* Ubicar boca desde referencia arbitraria */}
                <button
                  type="button"
                  onClick={() =>
                    useRelativeReferenceStore.getState().startForTarget({
                      type: 'electrical_element',
                      id: selectedElectricalElement.id
                    })
                  }
                  className="flex items-center gap-1 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer"
                  title="Ubicar boca a una distancia exacta desde cualquier referencia del plano"
                >
                  <span>⌖ Desde ref.</span>
                </button>

                {/* Girar 45° */}
                <button
                  type="button"
                  onClick={() => {
                    const cur = selectedElectricalElement.rotation || 0;
                    updateElectricalElement(selectedElectricalElement.id, { rotation: (cur + 45) % 360 });
                  }}
                  className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 rounded-xl text-xs font-semibold whitespace-nowrap border border-slate-300"
                >
                  <RotateCw size={13} />
                  <span>{Math.round(selectedElectricalElement.rotation || 0)}°</span>
                </button>

                {/* Si está en pared: Invertir Cara */}
                {selectedElectricalElement.wallId && (
                  <button
                    type="button"
                    onClick={() => {
                      const wall = project.walls.find((w) => w.id === selectedElectricalElement.wallId);
                      if (!wall) return;
                      const flipped = flipWallMountedNodeSide(selectedElectricalElement, wall, verticesMap);
                      if (flipped) {
                        updateElectricalElement(selectedElectricalElement.id, flipped);
                      }
                    }}
                    className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 rounded-xl text-xs font-semibold whitespace-nowrap border border-slate-300"
                    title="Invertir cara del muro"
                  >
                    <ArrowLeftRight size={13} />
                    <span>Cara</span>
                  </button>
                )}

                {/* Orientación de caja en pared (Vertical ↔ Horizontal) */}
                {selectedElectricalElement.wallId && (
                  <button
                    type="button"
                    onClick={() => {
                      const curOri = selectedElectricalElement.boxOrientation || 'vertical';
                      const nextOri = curOri === 'vertical' ? 'horizontal' : 'vertical';
                      updateElectricalElement(selectedElectricalElement.id, {
                        boxOrientation: nextOri,
                        boxRotationDeg: nextOri === 'horizontal' ? 90 : 0
                      });
                    }}
                    className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 rounded-xl text-xs font-semibold whitespace-nowrap border border-slate-300"
                    title="Alternar orientación de caja (Vertical ↔ Horizontal)"
                  >
                    <span>{selectedElectricalElement.boxOrientation === 'horizontal' ? '↔ Horiz' : '↕ Vert'}</span>
                  </button>
                )}

                {/* Estado (Proyectado / Existente / Reemplazar) */}
                <button
                  type="button"
                  onClick={() => {
                    const cur = selectedElectricalElement.status || 'proyectado';
                    const next =
                      cur === 'proyectado' ? 'existente' : cur === 'existente' ? 'a_reemplazar' : 'proyectado';
                    updateElectricalElement(selectedElectricalElement.id, { status: next });
                  }}
                  className={`px-2.5 py-2 rounded-xl text-[11px] font-bold whitespace-nowrap border transition-all ${
                    (selectedElectricalElement.status || 'proyectado') === 'existente'
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : (selectedElectricalElement.status || 'proyectado') === 'a_reemplazar'
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-blue-100 text-blue-800 border-blue-300'
                  }`}
                >
                  {(selectedElectricalElement.status || 'proyectado') === 'a_reemplazar'
                    ? 'A REEMPLAZAR'
                    : (selectedElectricalElement.status || 'proyectado').toUpperCase()}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    deleteElectricalElement(selectedElectricalElement.id);
                    setSelectedEntity(null);
                  }}
                  className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-colors ml-auto flex-shrink-0"
                  title="Eliminar boca"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </>
          );
        })()}

        {/* ── Inspector de Cañería ── */}
        {selectedConduit && (() => {
          const occupancy = conduitOccupancy;

          return (
            <>
              <div className="flex items-center justify-between text-xs px-1 w-full min-w-0">
                <div className="flex items-center gap-1.5 font-medium text-slate-800 truncate min-w-0">
                  <Cable size={14} className="text-amber-500 shrink-0" />
                  <span className="font-bold shrink-0">Canalización:</span>
                  <span className="font-mono font-bold text-amber-700 shrink-0">Ø{selectedConduit.diameterMM}mm</span>
                  {selectedConduit.verificationStatus === 'presumed' && (
                    <span className="bg-violet-100 text-violet-900 border border-violet-200 px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0">
                      Presunto
                    </span>
                  )}
                  {selectedConduit.routingMode === 'orthogonal' && (
                    <span className="bg-amber-100 text-amber-900 border border-amber-200 px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0">
                      90° {selectedConduit.waypoints?.length ? `· ${selectedConduit.waypoints.length} pts` : ''}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEntity(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0 ml-1"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
                {/* Confirmar o alternar Presunto/Real */}
                <button
                  type="button"
                  onClick={() =>
                    setConduitVerificationStatus(
                      selectedConduit.id,
                      selectedConduit.verificationStatus === 'presumed' ? 'verified' : 'presumed'
                    )
                  }
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1 shrink-0 cursor-pointer ${
                    selectedConduit.verificationStatus === 'presumed'
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  {selectedConduit.verificationStatus === 'presumed' ? '✓ Confirmar Real' : '⋯ Marcar Presunto'}
                </button>

                {/* Conmutador Geometría */}
                <button
                  type="button"
                  onClick={() => {
                    const nextMode = selectedConduit.routingMode === 'orthogonal' ? 'schematic_arc' : 'orthogonal';
                    updateConduit(selectedConduit.id, {
                      routingMode: nextMode,
                      ...(nextMode === 'schematic_arc' ? { waypoints: undefined } : {})
                    });
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1 shrink-0 cursor-pointer ${
                    selectedConduit.routingMode === 'orthogonal'
                      ? 'bg-amber-600 text-white border-amber-700'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {selectedConduit.routingMode === 'orthogonal' ? '📐 90° Ortogonal' : '⌒ Arco AEA'}
                </button>

                {/* Si es ortogonal: botones de edición de quiebres y rediseño */}
                {selectedConduit.routingMode !== 'schematic_arc' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartEditingConduitRoute?.(selectedConduit.id)}
                      className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1 cursor-pointer shadow-xs"
                      title="Editar o mover quiebres en pantalla"
                    >
                      <span>✏️</span>
                      <span>Quiebres</span>
                      {selectedConduit.waypoints?.length ? (
                        <span className="bg-amber-200 px-1 rounded text-[10px] font-mono">{selectedConduit.waypoints.length}</span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartRedesigningConduitRoute?.(selectedConduit.id)}
                      className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1 cursor-pointer"
                      title="Rediseñar recorrido de canalización"
                    >
                      <RotateCw size={12} />
                      <span>Rediseñar</span>
                    </button>
                    {selectedConduit.waypoints && selectedConduit.waypoints.length > 0 && (
                      <button
                        type="button"
                        onClick={() => updateConduit(selectedConduit.id, { waypoints: undefined })}
                        className="px-2 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-bold shrink-0 cursor-pointer"
                        title="Restablecer a trazado directo"
                      >
                        Restablecer
                      </button>
                    )}
                  </>
                )}

                {/* Modal Configuración Completa */}
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-conduit-edit-modal'))}
                  className="flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  title="Configuración completa de canalización y conductores"
                >
                  <SlidersHorizontal size={12} />
                  <span>Configurar</span>
                </button>

                {/* Ciclar Diámetro */}
                <button
                  type="button"
                  onClick={() => {
                    const diams = [19, 22, 25, 32];
                    const curIdx = diams.indexOf(selectedConduit.diameterMM);
                    const nextDiam = diams[(curIdx + 1) % diams.length];
                    updateConduit(selectedConduit.id, { diameterMM: nextDiam });
                  }}
                  className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-mono font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  title="Cambiar diámetro"
                >
                  Ø {selectedConduit.diameterMM}
                </button>

                {/* Ocupación Técnica Informativa (Sin semáforos punitivos) */}
                <span className="px-2 py-1 rounded-xl text-[11px] font-mono font-bold whitespace-nowrap border shrink-0 bg-slate-100 text-slate-700 border-slate-300">
                  Ocup: {occupancy?.occupancyPercent ?? 0}%
                </span>

                <button
                  type="button"
                  onClick={() => {
                    deleteConduit(selectedConduit.id);
                    setSelectedEntity(null);
                  }}
                  className="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-colors ml-auto shrink-0 cursor-pointer"
                  title="Eliminar canalización"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </>
          );
        })()}

        {/* ── Inspector de Columna Estructural (Móvil) ── */}
        {selectedColumn && (
          <>
            <div className="flex items-center justify-between text-xs px-1 w-full min-w-0">
              <div className="flex items-center gap-1.5 font-medium text-slate-800 truncate min-w-0">
                <Building2 size={14} className="text-slate-600 shrink-0" />
                <span className="font-bold shrink-0">
                  Columna {selectedColumn.shape === 'circular' ? 'Ø' : ''}:
                </span>
                <span className="font-mono font-bold text-slate-900 shrink-0">
                  {selectedColumn.shape === 'circular'
                    ? `${(selectedColumn.width * 100).toFixed(0)}cm`
                    : `${(selectedColumn.width * 100).toFixed(0)}x${(selectedColumn.depth * 100).toFixed(0)}cm`}
                </span>
                <span className="text-slate-400 text-[11px] truncate">(H°A° - Sin corte)</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg shrink-0 ml-1"
                title="Cerrar selección"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
              {/* Girar 90° si es rectangular */}
              {selectedColumn.shape !== 'circular' && (
                <button
                  type="button"
                  onClick={() =>
                    updateColumn(selectedColumn.id, {
                      rotationDeg: ((selectedColumn.rotationDeg || 0) + 90) % 360
                    })
                  }
                  className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 rounded-xl text-xs font-semibold whitespace-nowrap border border-slate-300"
                >
                  <RotateCw size={13} />
                  <span>Girar 90°</span>
                </button>
              )}

              {/* Conmutar forma */}
              <button
                type="button"
                onClick={() =>
                  updateColumn(selectedColumn.id, {
                    shape: selectedColumn.shape === 'circular' ? 'rectangular' : 'circular'
                  })
                }
                className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 rounded-xl text-xs font-semibold whitespace-nowrap border border-slate-300"
              >
                <span>{selectedColumn.shape === 'circular' ? 'Hacer Rectangular' : 'Hacer Circular'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  deleteColumn(selectedColumn.id);
                  setSelectedEntity(null);
                }}
                className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-colors ml-auto flex-shrink-0"
                title="Eliminar columna"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </>
        )}

        {/* ── Inspector de Viga Saliente (Móvil) ── */}
        {selectedBeam && (
          <>
            <div className="flex items-center justify-between text-xs px-1 w-full min-w-0">
              <div className="flex items-center gap-1.5 font-medium text-slate-800 truncate min-w-0">
                <Layers size={14} className="text-indigo-600 shrink-0" />
                <span className="font-bold shrink-0">Viga Bajo Losa:</span>
                <span className="font-mono font-bold text-indigo-950 shrink-0">
                  {(selectedBeam.width * 100).toFixed(0)}x{(selectedBeam.dropHeightM * 100).toFixed(0)}cm
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg shrink-0 ml-1"
                title="Cerrar selección"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
              <span className="text-[11px] text-slate-500 font-mono px-2 py-1 bg-slate-100 rounded-lg">
                Cuelgue {(selectedBeam.dropHeightM * 100).toFixed(0)}cm
              </span>

              <button
                type="button"
                onClick={() => {
                  deleteBeam(selectedBeam.id);
                  setSelectedEntity(null);
                }}
                className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-colors ml-auto flex-shrink-0"
                title="Eliminar viga"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </>
        )}

        {/* ── Inspector de Línea de Cota Métrica ── */}
        {selectedDimension && (() => {
          const dimDistance = calculateDimensionDistance(selectedDimension.p1, selectedDimension.p2);
          return (
            <>
              <div className="flex items-center justify-between text-xs px-1 w-full min-w-0">
                <div className="flex items-center gap-1.5 font-medium text-slate-800 truncate min-w-0">
                  <Ruler size={14} className="text-blue-600 shrink-0" />
                  <span className="font-bold shrink-0">Cota Métrica:</span>
                  <span className="font-mono font-bold text-blue-950 truncate">
                    {dimDistance.toFixed(2)}m
                  </span>
                  <span className="text-slate-400 text-[11px] truncate">
                    (Nivel: {project.levels.find((l) => l.id === selectedDimension.levelId)?.name || 'Activo'})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEntity(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg shrink-0 ml-1 cursor-pointer"
                  title="Cerrar selección"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
                <span className="text-[11px] text-slate-500 font-mono px-2 py-1 bg-slate-100 rounded-lg truncate">
                  ({selectedDimension.p1.x.toFixed(2)}, {selectedDimension.p1.y.toFixed(2)}) ➔ ({selectedDimension.p2.x.toFixed(2)}, {selectedDimension.p2.y.toFixed(2)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    deleteDimensionLine(selectedDimension.id);
                    setSelectedEntity(null);
                  }}
                  className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-colors ml-auto flex-shrink-0 cursor-pointer"
                  title="Eliminar cota métrica"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </>
          );
        })()}

        {/* ── Inspector de Portal Vertical (Escalera / Ascensor / Pleno) en Móvil ── */}
        {selectedVerticalPortal && (
          <>
            <div className="flex items-center justify-between text-xs px-1 w-full min-w-0">
              <div className="flex items-center gap-1.5 font-medium text-slate-800 truncate min-w-0">
                <ArrowUpDown size={14} className="text-sky-600 shrink-0" />
                <span className="font-bold truncate">{selectedVerticalPortal.name}</span>
                <span className="font-mono text-[11px] text-slate-500 shrink-0">
                  {selectedVerticalPortal.width.toFixed(2)}×{selectedVerticalPortal.length.toFixed(2)}m
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] shrink-0">
                  {getPortalLevelsBadge(selectedVerticalPortal, project.levels)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg shrink-0 ml-1 cursor-pointer"
                title="Cerrar selección"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 w-full min-w-0">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-vertical-portal-modal'))}
                className="flex items-center gap-1 px-3 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 text-white rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal size={13} />
                <span>Propiedades</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateVerticalPortal(selectedVerticalPortal.id, {
                    rotationDeg: ((selectedVerticalPortal.rotationDeg || 0) + 90) % 360
                  })
                }
                className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 rounded-xl text-xs font-semibold whitespace-nowrap border border-slate-300 cursor-pointer"
              >
                <RotateCw size={13} />
                <span>Girar 90°</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: `Eliminar "${selectedVerticalPortal.name}"`,
                    message: 'Se quitará este portal vertical de todos los niveles donde se proyecta.',
                    confirmLabel: 'Eliminar'
                  });
                  if (ok) {
                    deleteVerticalPortal(selectedVerticalPortal.id);
                    setSelectedEntity(null);
                  }
                }}
                className="p-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl transition-colors ml-auto flex-shrink-0 cursor-pointer"
                title="Eliminar portal vertical"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </>
        )}
      </footer>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // CASO 2: BOTONERA OPERATIVA (Muros vs Eléctrico sin superposiciones)
  // ═════════════════════════════════════════════════════════════════════════
  const symbols = getSymbolsByCategory(activeCategory);

  return (
    <>
      {renderLaserErrorToast()}
      <footer
        className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-2xl p-2 sm:p-2.5 flex flex-col gap-2 z-20 touch-manipulation w-full max-w-full overflow-hidden"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
      >
      {/* ─── PESTAÑAS DE MODO PRINCIPAL + BLUETOOTH / ACCIONES ─── */}
      <div className="flex items-center justify-between gap-1 pb-1 border-b border-slate-100 w-full min-w-0">
        <div className="flex items-center gap-0.5 sm:gap-1 bg-slate-100 p-0.5 rounded-xl border border-slate-200 shrink-0">
          <button
            type="button"
            onClick={() => {
              setDockMode('survey');
              if (selectedSymbolId) onSelectSymbol?.(null);
            }}
            className={`flex items-center gap-1 px-2 sm:px-3 py-1 rounded-lg text-xs font-bold transition-all ${
              dockMode === 'survey' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Building2 size={13} />
            <span>Arquitectura</span>
          </button>
          <button
            type="button"
            onClick={() => setDockMode('electrical')}
            className={`flex items-center gap-1 px-2 sm:px-3 py-1 rounded-lg text-xs font-bold transition-all ${
              dockMode === 'electrical' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Zap size={13} />
            <span>Instalaciones</span>
          </button>
        </div>

        {dockMode === 'survey' ? (
          <button
            type="button"
            onClick={status.isConnected ? disconnect : connect}
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors shrink-0 ${
              status.isConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
            title={status.isConnected ? 'Desconectar distanciómetro' : 'Conectar distanciómetro Bluetooth'}
          >
            <Bluetooth size={12} className={status.isConnected ? 'text-emerald-600' : 'text-slate-400'} />
            <span className="max-w-[110px] truncate">
              {status.isConnected ? status.deviceName || 'Conectado' : 'Láser'}
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-1 shrink-0">
            {onOpenCircuits && (
              <button
                type="button"
                onClick={onOpenCircuits}
                className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-xl text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-all cursor-pointer shadow-2xs shrink-0"
                title="Gestionar circuitos y tableros"
              >
                <Layers size={12} className="text-blue-600" />
                <span className="hidden sm:inline">Tableros & Circ</span>
                <span className="sm:hidden">Circs</span>
                <span>({project.circuits?.length ?? 0})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => generateOrRecalculatePresumedConduits()}
              className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-xl text-[11px] font-bold bg-violet-50 text-violet-800 hover:bg-violet-100 border border-violet-200 transition-all cursor-pointer shrink-0"
              title="Generar o recalcular tendido presunto (estimado)"
            >
              <span>⋯ {presumedConduitsCountInActiveLevel > 0 ? `Pres.(${presumedConduitsCountInActiveLevel})` : 'Estimar'}</span>
            </button>
            {presumedConduitsCountInActiveLevel > 0 && (
              <button
                type="button"
                onClick={() => confirmAllPresumedConduits()}
                className="flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-all cursor-pointer shrink-0"
                title="Confirmar todos los tramos presuntos del nivel como reales"
              >
                <span>✓ Real</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleConnectConduit}
              className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer shrink-0 ${
                isConnectingConduit
                  ? 'bg-amber-600 text-white animate-pulse shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Zap size={12} className={isConnectingConduit ? 'text-white' : 'text-amber-600'} />
              <span className="hidden sm:inline">{isConnectingConduit ? 'Unir 2 bocas' : 'Trazar Caño'}</span>
              <span className="sm:hidden">{isConnectingConduit ? 'Unir' : 'Caño'}</span>
            </button>
          </div>
        )}
      </div>

      {/* ════════════ MODO 1: LEVANTAMIENTO DE MUROS ════════════ */}
      {dockMode === 'survey' && (
        <>
          {/* Anclaje y Estructura Rápida */}
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 px-0.5 truncate">
            <div className="flex items-center gap-1 truncate">
              <span className="text-blue-600 font-bold">📍 Anclaje:</span>
              <span className="font-mono text-slate-800 font-semibold truncate">{anchorLabel}</span>
            </div>
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-none shrink-0 ml-1">
              {onOpenSchematicBuilder && (
                <button
                  type="button"
                  onClick={onOpenSchematicBuilder}
                  className="px-2 py-0.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-lg text-[10px] font-bold flex items-center gap-0.5 transition-all cursor-pointer shrink-0"
                  title="Armar esquema rápido de ambientes conectados desde planilla"
                >
                  <span>+ Esquema</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleQuickAddColumn}
                className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 border border-slate-300 rounded-lg text-[10px] font-bold flex items-center gap-0.5 transition-all cursor-pointer shrink-0"
                title="Insertar columna de H°A° en el punto de anclaje"
              >
                <Building2 size={11} className="text-slate-600" />
                <span>+ Col</span>
              </button>
              <button
                type="button"
                onClick={handleQuickAddBeam}
                className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 border border-slate-300 rounded-lg text-[10px] font-bold flex items-center gap-0.5 transition-all cursor-pointer shrink-0"
                title="Insertar viga saliente bajo losa en el punto de anclaje"
              >
                <Layers size={11} className="text-slate-600" />
                <span>+ Viga</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickAddVerticalPortal('stairs')}
                className="px-2 py-0.5 bg-sky-50 hover:bg-sky-100 active:scale-95 text-sky-800 border border-sky-200 rounded-lg text-[10px] font-bold transition-all cursor-pointer shrink-0"
                title="Insertar escalera multinivel"
              >
                + Esc
              </button>
              <button
                type="button"
                onClick={() => handleQuickAddVerticalPortal('elevator')}
                className="px-2 py-0.5 bg-indigo-50 hover:bg-indigo-100 active:scale-95 text-indigo-800 border border-indigo-200 rounded-lg text-[10px] font-bold transition-all cursor-pointer shrink-0"
                title="Insertar ascensor multinivel"
              >
                + Asc
              </button>
              <button
                type="button"
                onClick={() => handleQuickAddVerticalPortal('shaft')}
                className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-800 border border-amber-200 rounded-lg text-[10px] font-bold transition-all cursor-pointer shrink-0"
                title="Insertar pleno / montante técnica"
              >
                + Pleno
              </button>
              <button
                type="button"
                onClick={() => addExteriorZone()}
                className="px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 active:scale-95 text-emerald-800 border border-emerald-200 rounded-lg text-[10px] font-bold transition-all cursor-pointer shrink-0"
                title="Insertar patio / jardín exterior común con límites virtuales"
              >
                + Patio
              </button>
            </div>
          </div>

          {/* Fila Métrica y Giros Relativos (Sin desborde) */}
          <div className="flex items-center gap-1.5">
            {/* Campo Largo */}
            <div className="flex-1 min-w-[90px] flex items-center bg-slate-100 border border-slate-300 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100 rounded-xl px-2.5 py-1">
              <span className="text-[10px] font-bold text-slate-400 mr-1.5 flex-shrink-0">L</span>
              <input
                type="number"
                step="0.05"
                value={currentDistance}
                onChange={(e) => onChangeDistance(e.target.value)}
                className="w-full bg-transparent font-mono font-bold text-lg text-slate-900 focus:outline-none min-w-0"
                placeholder="3.50"
              />
              <span className="font-mono text-xs font-semibold text-slate-400 flex-shrink-0">m</span>
            </div>

            {/* Segmented Control de Giros (Compacto y responsivo) */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-300 flex-shrink-0">
              <button
                type="button"
                onClick={() => onSelectTurn('right')}
                className={`flex items-center gap-0.5 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                  relativeTurn === 'right' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Giro a la derecha (+90°)"
              >
                <RotateCw size={13} />
                <span>Der</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTurn('left')}
                className={`flex items-center gap-0.5 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                  relativeTurn === 'left' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Giro a la izquierda (-90°)"
              >
                <RotateCcw size={13} />
                <span>Izq</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTurn('straight')}
                className={`flex items-center gap-0.5 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                  relativeTurn === 'straight' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Continuar recto (0°)"
              >
                <MoveUp size={13} />
                <span>0°</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCustomAngleInput(!showCustomAngleInput)}
                className={`p-1.5 rounded-lg text-[11px] font-bold transition-all ${
                  relativeTurn === 'custom' || showCustomAngleInput
                    ? 'bg-blue-100 text-blue-800'
                    : 'text-slate-400 hover:text-slate-700'
                }`}
                title="Ángulo personalizado"
              >
                <SlidersHorizontal size={13} />
              </button>
            </div>
          </div>

          {/* Fila de Referencia de Medida (Cara Interior / Eje Medio / Cara Exterior) */}
          <div className="flex items-center gap-1.5 w-full">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tight shrink-0">
              Ref:
            </span>
            <div className="flex-1 grid grid-cols-3 gap-0.5 bg-slate-100 p-0.5 rounded-xl border border-slate-300">
              {WALL_JUSTIFICATION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeJustification?.(opt.id)}
                  className={`py-1 rounded-lg text-[11px] transition-all text-center truncate ${
                    wallJustification === opt.id
                      ? 'bg-blue-600 text-white shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900 font-medium'
                  }`}
                  title={opt.title}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sub-fila de ángulo libre */}
          {showCustomAngleInput && (
            <div className="flex items-center justify-between gap-1 p-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
              <span className="text-[11px] font-semibold text-slate-600">Ángulo:</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  value={customAngle}
                  onChange={(e) => {
                    const deg = parseFloat(e.target.value) || 0;
                    onChangeCustomAngle(deg);
                    onSelectTurn('custom');
                  }}
                  className="w-14 px-1.5 py-0.5 bg-white border border-slate-300 rounded-lg text-center font-mono font-bold text-xs"
                />
                <span className="font-mono text-slate-400 text-xs">°</span>
              </div>
              <div className="flex gap-1">
                {CAD_SNAP_CONFIG.MOBILE_QUICK_ANGLES_DEG.map((quickDeg) => (
                  <button
                    key={quickDeg}
                    type="button"
                    onClick={() => {
                      onChangeCustomAngle(quickDeg);
                      onSelectTurn('custom');
                    }}
                    className="px-1.5 py-0.5 bg-white border border-slate-200 rounded-lg text-[10px] font-mono hover:bg-slate-100"
                  >
                    {quickDeg}°
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Botón Gigante y Deshacer / Rehacer */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              className="h-12 px-3.5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:scale-95 disabled:opacity-30 disabled:hover:bg-slate-100 text-slate-700 font-bold rounded-2xl border border-slate-300 transition-all flex-shrink-0"
              title="Deshacer última acción (Ctrl+Z)"
            >
              <Undo2 size={18} />
            </button>
            {canRedo && (
              <button
                type="button"
                onClick={redo}
                className="h-12 px-3 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 font-bold rounded-2xl border border-slate-300 transition-all flex-shrink-0"
                title="Rehacer acción (Ctrl+Y)"
              >
                <Redo2 size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={onCommitWall}
              className="flex-1 h-12 flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-bold text-sm sm:text-base rounded-2xl shadow-lg transition-all"
            >
              <Plus size={18} strokeWidth={2.5} />
              <span>AGREGAR PARED</span>
              <CornerDownLeft size={15} className="text-blue-200 ml-0.5" />
            </button>
          </div>
        </>
      )}

      {/* ════════════ MODO 2: CATÁLOGO Y SÍMBOLOS ELÉCTRICOS AEA ════════════ */}
      {dockMode === 'electrical' && (
        <>
          {/* Categorías AEA + Deshacer/Rehacer rápido */}
          <div className="flex items-center gap-1.5 w-full min-w-0">
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-none py-0.5 flex-1 min-w-0">
              {getPlantaSymbolCategories().map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
                    activeCategory === cat.id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={undo}
                disabled={!canUndo}
                aria-label="Deshacer última acción"
                className="w-9 h-9 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:scale-95 disabled:opacity-30 text-slate-700 rounded-xl border border-slate-300 transition-all"
                title="Deshacer (Ctrl+Z)"
              >
                <Undo2 size={15} />
              </button>
              {canRedo && (
                <button
                  type="button"
                  onClick={redo}
                  aria-label="Rehacer acción"
                  className="w-9 h-9 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 rounded-xl border border-slate-300 transition-all"
                  title="Rehacer (Ctrl+Y)"
                >
                  <Redo2 size={15} />
                </button>
              )}
            </div>
          </div>

          {/* Tira horizontal de símbolos */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1 px-0.5 w-full min-w-0">
            {symbols.map((sym) => {
              const isSelected = selectedSymbolId === sym.id;
              return (
                <button
                  key={sym.id}
                  type="button"
                  onClick={() => onSelectSymbol?.(isSelected ? null : sym.id)}
                  className={`flex flex-col items-center justify-center p-1.5 min-w-[58px] max-w-[66px] rounded-xl border transition-all shrink-0 ${
                    isSelected
                      ? 'bg-blue-50 border-blue-500 shadow-sm ring-2 ring-blue-200'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                  title={sym.label}
                >
                  <AeaSymbolIcon
                    symbolId={sym.id}
                    size={22}
                    color={isSelected ? '#2563eb' : '#334155'}
                    isSelected={isSelected}
                  />
                  <span className="text-[9px] font-medium text-slate-600 mt-0.5 truncate w-full text-center">
                    {sym.label.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </footer>
    </>
  );
};
