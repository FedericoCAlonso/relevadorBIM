/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: DesktopSidebar.tsx (Panel Izquierdo de Herramientas y Navegación)
 * Responsabilidad Única (SRP):
 * Concentra exclusivamente herramientas de creación y navegación en escritorio:
 *   - Pestaña 1 (`Arquitectura`): trazado de muros + inserción de elementos
 *   - Pestaña 2 (`Ambientes`): listado compacto de recintos y resumen AEA 771
 *   - Pestaña 3 (`Instalaciones`): paleta de símbolos, cañerías, circuitos y tableros
 *
 * La inspección y edición de la entidad seleccionada vive separada en el
 * panel contextual derecho (`DesktopInspectorDrawer`), evitando mezclar
 * creación con edición y eliminando saltos forzados de pestaña.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState, useMemo } from 'react';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import type { Wall, WallVertex, WallJustification } from '../../../models/architecture/Wall';
import { EXTERIOR_ZONE_PRESETS } from '../../../models/architecture/Space';
import { createDefaultVerticalPortal, type VerticalPortalType } from '../../../models/architecture/VerticalPortal';
import type { RelativeTurnType } from '../../../viewmodels/useSurveyViewModel';
import { WallSurveyPanel } from './sidebar/WallSurveyPanel';
import { SpacesTabPanel } from './sidebar/SpacesTabPanel';
import { ElectricalTabPanel } from './sidebar/ElectricalTabPanel';
import { Building2, Compass, Zap, Table2 } from 'lucide-react';

interface DesktopSidebarProps {
  relativeTurn: RelativeTurnType;
  onSelectTurn: (turn: RelativeTurnType) => void;
  customAngle: number;
  onChangeCustomAngle: (deg: number) => void;
  currentDistance: string;
  onChangeDistance: (val: string) => void;
  onCommitWall: () => void;
  selectedSymbolId: string | null;
  onSelectSymbol: (symbolId: string | null) => void;
  isConnectingConduit: boolean;
  onToggleConnectConduit: () => void;
  onOpenCircuits?: () => void;
  onOpenElectricalReport?: () => void;
  onOpenSchematicBuilder?: () => void;
  onOpenDataGrid?: () => void;
  wallJustification: WallJustification;
  onChangeJustification: (j: WallJustification) => void;
}

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  relativeTurn,
  onSelectTurn,
  customAngle,
  onChangeCustomAngle,
  currentDistance,
  onChangeDistance,
  onCommitWall,
  selectedSymbolId,
  onSelectSymbol,
  isConnectingConduit,
  onToggleConnectConduit,
  onOpenCircuits,
  onOpenElectricalReport,
  onOpenSchematicBuilder,
  onOpenDataGrid,
  wallJustification,
  onChangeJustification
}) => {
  const {
    project,
    selectedEntity,
    activeAnchorVertexId,
    undo,
    redo,
    canUndo,
    canRedo,
    autoDetectSpaces,
    addExteriorZone,
    addColumn,
    addBeam,
    addVerticalPortal,
    setSelectedEntity
  } = useProjectStore();

  const [activeTab, setActiveTab] = useState<'survey' | 'spaces' | 'electrical'>('survey');
  const [electricalSubTab, setElectricalSubTab] = useState<'network' | 'circuits' | 'panels'>('network');

  const verticesMap = useMemo(
    () => new Map<string, WallVertex>(project.vertices.map((v) => [v.id, v])),
    [project.vertices]
  );
  const wallsMap = useMemo(
    () => new Map<string, Wall>(project.walls.map((w) => [w.id, w])),
    [project.walls]
  );

  const anchorVertex = activeAnchorVertexId
    ? project.vertices.find((v) => v.id === activeAnchorVertexId) ?? null
    : null;

  const activeLevelSpaces = useMemo(
    () => project.spaces.filter((s) => s.levelId === project.activeLevelId),
    [project.spaces, project.activeLevelId]
  );

  return (
    <aside
      aria-label="Herramientas de Creación y Navegación"
      className="w-72 h-full bg-white border-r border-slate-200 shadow-sm flex flex-col z-10 select-none shrink-0"
    >
      {/* Selector de Pestañas Principales */}
      <div className="flex border-b border-slate-200 bg-slate-50 p-1.5 gap-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab('survey')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl transition-all cursor-pointer ${
            activeTab === 'survey' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
          title="Trazado de muros y elementos arquitectónicos"
        >
          <Building2 size={14} />
          <span>Obra</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('spaces')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl transition-all cursor-pointer ${
            activeTab === 'spaces' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
          title="Listado de ambientes, recintos y superficies"
        >
          <Compass size={14} />
          <span>Amb. ({activeLevelSpaces.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('electrical')}
          className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl transition-all cursor-pointer ${
            activeTab === 'electrical' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:bg-slate-100'
          }`}
          title="Paleta de bocas, cañerías, circuitos y tableros eléctricos"
        >
          <Zap size={14} />
          <span>Eléctrica</span>
        </button>
      </div>

      {/* Contenido de Herramientas según Pestaña Activa */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
        {activeTab === 'survey' && (
          <WallSurveyPanel
            anchorVertex={anchorVertex}
            verticesCount={project.vertices.length}
            currentDistance={currentDistance}
            onChangeDistance={onChangeDistance}
            wallJustification={wallJustification}
            onChangeJustification={onChangeJustification}
            relativeTurn={relativeTurn}
            onSelectTurn={onSelectTurn}
            customAngle={customAngle}
            onChangeCustomAngle={onChangeCustomAngle}
            onCommitWall={onCommitWall}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={undo}
            onRedo={redo}
            onQuickAddColumn={() => {
              const anchor = anchorVertex || { x: 0, y: 0 };
              const id = addColumn({
                levelId: project.activeLevelId,
                x: anchor.x,
                y: anchor.y,
                width: 0.2,
                depth: 0.2,
                rotationDeg: 0,
                shape: 'rectangular',
                material: 'concrete'
              });
              setSelectedEntity({ type: 'column', id });
            }}
            onQuickAddBeam={() => {
              const anchor = anchorVertex || { x: 0, y: 0 };
              const id = addBeam({
                levelId: project.activeLevelId,
                startX: anchor.x,
                startY: anchor.y,
                endX: anchor.x + 2.0,
                endY: anchor.y,
                width: 0.2,
                dropHeightM: 0.4
              });
              setSelectedEntity({ type: 'beam', id });
            }}
            onQuickAddVerticalPortal={(type: VerticalPortalType) => {
              const anchor = anchorVertex || { x: 1.5, y: 1.5 };
              const activeIdx = project.levels.findIndex((l) => l.id === project.activeLevelId);
              const nextLevel = project.levels[activeIdx + 1] ?? project.levels[activeIdx - 1];
              const sameTypeCount = (project.verticalPortals || []).filter((p) => p.type === type).length;
              const draft = createDefaultVerticalPortal({
                type,
                baseLevelId: project.activeLevelId,
                targetLevelId: nextLevel?.id ?? project.activeLevelId,
                x: anchor.x,
                y: anchor.y,
                existingCount: sameTypeCount
              });
              const id = addVerticalPortal(draft);
              setSelectedEntity({ type: 'vertical_portal', id });
            }}
          />
        )}

        {activeTab === 'spaces' && (
          <SpacesTabPanel
            activeLevelSpaces={activeLevelSpaces}
            verticesMap={verticesMap}
            wallsMap={wallsMap}
            selectedSpaceId={selectedEntity?.type === 'space' ? selectedEntity.id : null}
            onSelectSpace={(id) => setSelectedEntity({ type: 'space', id })}
            onAutoDetectSpaces={autoDetectSpaces}
            onAddExteriorZone={(presetId) => {
              const preset = EXTERIOR_ZONE_PRESETS.find((p) => p.id === presetId);
              if (preset) {
                const id = addExteriorZone({
                  name: preset.defaultName,
                  category: preset.category,
                  scope: preset.scope,
                  boundaryWallType: preset.boundaryWallType,
                  widthM: preset.widthM,
                  lengthM: preset.lengthM
                });
                setSelectedEntity({ type: 'space', id });
              } else {
                const id = addExteriorZone();
                setSelectedEntity({ type: 'space', id });
              }
            }}
            onOpenSchematicBuilder={onOpenSchematicBuilder}
          />
        )}

        {activeTab === 'electrical' && (
          <ElectricalTabPanel
            electricalSubTab={electricalSubTab}
            onChangeElectricalSubTab={setElectricalSubTab}
            onOpenCircuits={onOpenCircuits}
            onOpenElectricalReport={onOpenElectricalReport}
            selectedSymbolId={selectedSymbolId}
            onSelectSymbol={onSelectSymbol}
            isConnectingConduit={isConnectingConduit}
            onToggleConnectConduit={onToggleConnectConduit}
          />
        )}
      </div>

      {/* Acceso discreto a la Planilla Rápida de Relevamiento */}
      {onOpenDataGrid && (
        <div className="p-2.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
          <button
            type="button"
            onClick={onOpenDataGrid}
            className="w-full py-2 px-3 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            title="Abrir vista tabular editable de ambientes, bocas, cañerías y circuitos"
          >
            <Table2 size={14} className="text-blue-600" />
            <span>Planilla Rápida de Datos</span>
          </button>
        </div>
      )}
    </aside>
  );
};
