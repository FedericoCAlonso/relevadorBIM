/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPONENTE DE VISTA: DesktopInspectorDrawer.tsx
 * Responsabilidad Única (SRP):
 * Panel lateral derecho contextual de inspección y edición de datos en
 * escritorio. Permanece oculto cuando no hay ninguna entidad seleccionada
 * (máximo espacio libre en el lienzo CAD) y se despliega automáticamente
 * al seleccionar un muro, ambiente, boca, cañería, tablero, abertura,
 * elemento estructural, portal vertical o selección múltiple en lote.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useMemo } from 'react';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import type { Wall, WallVertex } from '../../../models/architecture/Wall';
import type { SpaceAnchorPreset } from '../../../models/architecture/SpaceMoveEngine';
import { WallInspectorPanel } from './sidebar/WallInspectorPanel';
import { OpeningInspectorPanel } from './sidebar/OpeningInspectorPanel';
import { StructuralInspectorPanel } from './sidebar/StructuralInspectorPanel';
import { ElectricalElementInspectorPanel } from './sidebar/ElectricalElementInspectorPanel';
import { ConduitInspectorPanel } from './sidebar/ConduitInspectorPanel';
import { PanelInspectorPanel } from './sidebar/PanelInspectorPanel';
import { VerticalPortalInspectorPanel } from '../architecture/VerticalPortalInspectorPanel';
import { SpaceInspectorPanel } from '../architecture/SpaceInspectorPanel';
import { BulkEditPanel } from '../electrical/BulkEditPanel';
import { BulkWallEditPanel } from '../architecture/BulkWallEditPanel';

export interface DesktopInspectorDrawerProps {
  editingConduitRouteId?: string | null;
  onStartEditingConduitRoute?: (conduitId: string) => void;
  onFinishEditingConduitRoute?: () => void;
  onStartRedesigningConduitRoute?: (conduitId: string) => void;
  onUndoEditingConduitWaypoint?: () => void;
  onStartDrawingOverhang?: (spaceId: string) => void;
  onStartMovingSpace?: (spaceId: string, initialAnchorPreset?: SpaceAnchorPreset) => void;
  onOpenCircuits?: () => void;
}

export const DesktopInspectorDrawer: React.FC<DesktopInspectorDrawerProps> = React.memo(
  ({
    editingConduitRouteId,
    onStartEditingConduitRoute,
    onFinishEditingConduitRoute,
    onStartRedesigningConduitRoute,
    onUndoEditingConduitWaypoint,
    onStartDrawingOverhang,
    onStartMovingSpace,
    onOpenCircuits
  }) => {
    const {
      project,
      selectedEntity,
      selectedEntities,
      clearSelection,
      setSelectedEntity,
      setActiveAnchorVertexId,
      toggleVertexPin,
      detachWallEndpoint,
      chamferCornerVertex,
      curveWallBySagitta,
      selectedWallAnchorMode,
      setSelectedWallAnchorMode,
      updateWall,
      updateWallLength,
      batchUpdateWalls,
      batchUpdateWallLengths,
      batchDeleteWalls,
      rotateWall,
      invertWallDirection,
      deleteWall,
      addBranchWallFromOffset,
      addOpeningReferenced,
      updateOpening,
      deleteOpening,
      updateSpace,
      resizeSpaceOrthogonal,
      deleteSpace,
      updateColumn,
      deleteColumn,
      updateBeam,
      deleteBeam,
      updateVerticalPortal,
      deleteVerticalPortal,
      updatePanel,
      deletePanel
    } = useProjectStore();

    const verticesMap = useMemo(
      () => new Map<string, WallVertex>(project.vertices.map((v) => [v.id, v])),
      [project.vertices]
    );
    const wallsMap = useMemo(
      () => new Map<string, Wall>(project.walls.map((w) => [w.id, w])),
      [project.walls]
    );

    const selectedWalls = useMemo(
      () =>
        project.walls.filter((w) =>
          selectedEntities.some((se) => se.type === 'wall' && se.id === w.id)
        ),
      [project.walls, selectedEntities]
    );

    const isMultiSelection = selectedEntities.length > 1;
    const isMultiWallOnly =
      selectedWalls.length > 1 && selectedEntities.every((se) => se.type === 'wall');

    const selectedWall =
      !isMultiSelection && selectedEntity?.type === 'wall'
        ? project.walls.find((w) => w.id === selectedEntity.id) ?? null
        : null;
    const selectedSpace =
      !isMultiSelection && selectedEntity?.type === 'space'
        ? project.spaces.find((s) => s.id === selectedEntity.id) ?? null
        : null;
    const selectedOpening =
      !isMultiSelection && selectedEntity?.type === 'opening'
        ? project.openings.find((o) => o.id === selectedEntity.id) ?? null
        : null;
    const selectedColumn =
      !isMultiSelection && selectedEntity?.type === 'column'
        ? (project.columns || []).find((c) => c.id === selectedEntity.id) ?? null
        : null;
    const selectedBeam =
      !isMultiSelection && selectedEntity?.type === 'beam'
        ? (project.beams || []).find((b) => b.id === selectedEntity.id) ?? null
        : null;
    const selectedVerticalPortal =
      !isMultiSelection && selectedEntity?.type === 'vertical_portal'
        ? (project.verticalPortals || []).find((p) => p.id === selectedEntity.id) ?? null
        : null;
    const selectedElectricalElement =
      !isMultiSelection && selectedEntity?.type === 'electrical_element'
        ? project.electricalElements.find((e) => e.id === selectedEntity.id) ?? null
        : null;
    const selectedConduit =
      !isMultiSelection && selectedEntity?.type === 'conduit'
        ? project.conduits.find((c) => c.id === selectedEntity.id) ?? null
        : null;
    const selectedPanel =
      !isMultiSelection && selectedEntity?.type === 'panel'
        ? (project.panels || []).find((p) => p.id === selectedEntity.id) ?? null
        : null;

    const hasContent = Boolean(
      isMultiSelection ||
        selectedWall ||
        selectedSpace ||
        selectedOpening ||
        selectedColumn ||
        selectedBeam ||
        selectedVerticalPortal ||
        selectedElectricalElement ||
        selectedConduit ||
        selectedPanel
    );

    if (!hasContent) return null;

    const handleClose = () => {
      clearSelection();
      setSelectedEntity(null);
    };

    return (
      <aside
        aria-label="Inspector Contextual de Propiedades"
        className="w-80 xl:w-[340px] h-full bg-slate-50/95 border-l border-slate-200 shadow-sm flex flex-col z-10 select-none shrink-0"
      >
        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
          {isMultiWallOnly ? (
            <BulkWallEditPanel
              selectedWalls={selectedWalls}
              verticesMap={verticesMap}
              onBatchUpdate={(updates) =>
                batchUpdateWalls(
                  selectedWalls.map((w) => w.id),
                  updates
                )
              }
              onBatchUpdateLength={(targetLen, mode) =>
                batchUpdateWallLengths(
                  selectedWalls.map((w) => w.id),
                  targetLen,
                  mode
                )
              }
              onBatchDelete={() => {
                batchDeleteWalls(selectedWalls.map((w) => w.id));
                handleClose();
              }}
              onDeselectAll={handleClose}
            />
          ) : isMultiSelection ? (
            <BulkEditPanel onDeselectAll={handleClose} />
          ) : selectedWall ? (
            <WallInspectorPanel
              selectedWall={selectedWall}
              allWalls={project.walls}
              verticesMap={verticesMap}
              allOpenings={project.openings}
              selectedWallAnchorMode={selectedWallAnchorMode}
              onUpdateWall={updateWall}
              onUpdateWallLength={updateWallLength}
              onRotateWall={rotateWall}
              onInvertWallDirection={invertWallDirection}
              onDeleteWall={deleteWall}
              onSetWallAnchorMode={setSelectedWallAnchorMode}
              onSetActiveAnchorVertexId={setActiveAnchorVertexId}
              onToggleVertexPin={toggleVertexPin}
              onDetachWallEndpoint={detachWallEndpoint}
              onAddOpeningReferenced={addOpeningReferenced}
              onDeleteOpening={deleteOpening}
              onAddBranchWallFromOffset={addBranchWallFromOffset}
              onChamferCornerVertex={chamferCornerVertex}
              onCurveWallBySagitta={curveWallBySagitta}
              onClose={handleClose}
            />
          ) : selectedSpace ? (
            <SpaceInspectorPanel
              space={selectedSpace}
              verticesMap={verticesMap}
              wallsMap={wallsMap}
              onUpdateSpace={updateSpace}
              onResizeSpaceOrthogonal={resizeSpaceOrthogonal}
              onStartDrawingOverhang={onStartDrawingOverhang}
              onStartMovingSpace={onStartMovingSpace}
              onDeleteSpace={deleteSpace}
              onClose={handleClose}
            />
          ) : selectedOpening ? (
            <OpeningInspectorPanel
              selectedOpening={selectedOpening}
              wallsMap={wallsMap}
              verticesMap={verticesMap}
              onUpdateOpening={updateOpening}
              onDeleteOpening={deleteOpening}
            />
          ) : selectedColumn || selectedBeam ? (
            <StructuralInspectorPanel
              selectedColumn={selectedColumn}
              selectedBeam={selectedBeam}
              onUpdateColumn={updateColumn}
              onDeleteColumn={deleteColumn}
              onUpdateBeam={updateBeam}
              onDeleteBeam={deleteBeam}
              onClearSelection={handleClose}
            />
          ) : selectedVerticalPortal ? (
            <VerticalPortalInspectorPanel
              portal={selectedVerticalPortal}
              levels={project.levels}
              onUpdatePortal={updateVerticalPortal}
              onDeletePortal={deleteVerticalPortal}
              onClose={handleClose}
            />
          ) : selectedElectricalElement ? (
            <ElectricalElementInspectorPanel
              selectedElectricalElement={selectedElectricalElement}
              verticesMap={verticesMap}
              onClose={handleClose}
            />
          ) : selectedConduit ? (
            <ConduitInspectorPanel
              selectedConduit={selectedConduit}
              editingConduitRouteId={editingConduitRouteId}
              onStartEditingConduitRoute={onStartEditingConduitRoute}
              onFinishEditingConduitRoute={onFinishEditingConduitRoute}
              onStartRedesigningConduitRoute={onStartRedesigningConduitRoute}
              onUndoEditingConduitWaypoint={onUndoEditingConduitWaypoint}
              onClose={handleClose}
            />
          ) : selectedPanel ? (
            <PanelInspectorPanel
              panel={selectedPanel}
              circuits={project.circuits}
              onUpdatePanel={updatePanel}
              onDeletePanel={deletePanel}
              onOpenCircuitsModal={onOpenCircuits}
              onClose={handleClose}
            />
          ) : null}
        </div>
      </aside>
    );
  }
);
DesktopInspectorDrawer.displayName = 'DesktopInspectorDrawer';
