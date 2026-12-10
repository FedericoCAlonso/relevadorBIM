/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPONENTE DE VISTA: SpaceInspectorPanel.tsx
 * Responsabilidad Única (SRP):
 * Inspector contextual con 2 pestañas cortas (`Datos` y `Medidas`) para el
 * ambiente (`Space`) seleccionado en el lienzo o en la lista de ambientes.
 * Consume exclusivamente constantes y cálculos puros del Modelo.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState } from 'react';
import {
  Building2,
  Layers,
  Move,
  PenTool,
  Repeat,
  Eye,
  Trash2,
  Crosshair
} from 'lucide-react';
import { ARCHITECTURAL_SPACE_CONFIG } from '../../../config';
import type { Space } from '../../../models/architecture/Space';
import {
  isSpaceOpenAir,
  isSpaceSemiCovered,
  isSpaceCommon,
  calculateSpaceMetrics,
  SPACE_COVER_TYPE_OPTIONS,
  SPACE_SCOPE_OPTIONS,
  ROOM_NAME_SUGGESTIONS,
  STANDARD_CEILING_HEIGHT_PRESETS,
  STANDARD_FLOOR_ELEVATION_PRESETS,
  STANDARD_OVERHANG_DEPTH_PRESETS
} from '../../../models/architecture/Space';
import type { Wall, WallVertex } from '../../../models/architecture/Wall';
import { getWallLength } from '../../../models/architecture/Wall';
import { calculateSpaceWallReferences } from '../../../models/architecture/spaceWallReference';
import {
  SPACE_ANCHOR_OPTIONS,
  type SpaceAnchorPreset
} from '../../../models/architecture/SpaceMoveEngine';
import {
  getSpaceOrthogonalDimensions,
  type SpaceResizePropagation
} from '../../../models/architecture/SpaceOrthogonalResize';
import { SpaceOrthogonalDimensionEditor } from './SpaceOrthogonalDimensionEditor';
import { useWallElevationStore } from '../../../viewmodels/useWallElevationViewModel';
import { useCeilingPlanStore } from '../../../viewmodels/useCeilingPlanViewModel';
import { useRelativeReferenceStore } from '../../../viewmodels/useRelativeReferenceStore';
import { confirmAction } from '../../../viewmodels/useDialogStore';
import {
  InspectorShell,
  InspectorTabs,
  InspectorSection,
  NumericPresetField,
  SegmentedControl,
  type InspectorTabItem
} from '../common/InspectorPrimitives';
import { FieldPhotoGallery } from '../common/FieldPhotoGallery';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import { getFieldPhotosForTarget } from '../../../models/surveying/FieldPhoto';

type SpaceInspectorTab = 'datos' | 'medidas';

const SPACE_INSPECTOR_TABS: readonly InspectorTabItem<SpaceInspectorTab>[] = [
  { id: 'datos', label: 'Datos y Cotas' },
  { id: 'medidas', label: 'Medidas y Muros' }
] as const;

export interface SpaceInspectorPanelProps {
  space: Space;
  verticesMap: Map<string, WallVertex>;
  wallsMap: Map<string, Wall>;
  onUpdateSpace: (spaceId: string, updates: Partial<Space>) => void;
  onResizeSpaceOrthogonal?: (params: {
    spaceId: string;
    axis: 'width' | 'length';
    newDimensionM: number;
    direction?: 'positive' | 'negative' | 'center';
    propagation?: SpaceResizePropagation;
  }) => void;
  onStartDrawingOverhang?: (spaceId: string) => void;
  onStartMovingSpace?: (spaceId: string, initialAnchorPreset?: SpaceAnchorPreset) => void;
  onDeleteSpace?: (spaceId: string) => void;
  onClose?: () => void;
}

export const SpaceInspectorPanel: React.FC<SpaceInspectorPanelProps> = React.memo(
  ({
    space,
    verticesMap,
    wallsMap,
    onUpdateSpace,
    onResizeSpaceOrthogonal,
    onStartDrawingOverhang,
    onStartMovingSpace,
    onDeleteSpace,
    onClose
  }) => {
    const [activeTab, setActiveTab] = useState<SpaceInspectorTab>('datos');
    const fieldPhotos = useProjectStore((s) => s.project.fieldPhotos);
    const photoCount = getFieldPhotosForTarget(fieldPhotos, 'space', space.id).length;

    const metrics = calculateSpaceMetrics(space, verticesMap, wallsMap);
    const isOpenAir = isSpaceOpenAir(space);
    const isSemi = isSpaceSemiCovered(space);
    const isVoid = space.coverType === 'vacio';
    const orthoDims = getSpaceOrthogonalDimensions(space, verticesMap);
    const wallRefs = calculateSpaceWallReferences(space, verticesMap, Array.from(wallsMap.values()));

    const handleDelete = async () => {
      if (!onDeleteSpace) return;
      const ok = await confirmAction({
        title: `Eliminar ambiente "${space.name}"`,
        message: 'Los muros compartidos con otros ambientes se preservarán intactos.',
        confirmLabel: 'Eliminar'
      });
      if (ok) {
        onDeleteSpace(space.id);
        onClose?.();
      }
    };

    return (
      <InspectorShell
        icon={<Building2 size={15} className="text-blue-600" />}
        title={space.name || 'Ambiente'}
        subtitle={`${metrics.areaM2.toFixed(2)} m² · Perím. ${metrics.perimeterM.toFixed(2)} m`}
        onClose={onClose}
        actions={
          onDeleteSpace && (
            <button
              type="button"
              onClick={handleDelete}
              className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
              title="Eliminar ambiente"
            >
              <Trash2 size={14} />
            </button>
          )
        }
        tabs={
          <InspectorTabs
            items={SPACE_INSPECTOR_TABS}
            activeId={activeTab}
            onChange={setActiveTab}
          />
        }
      >
        {activeTab === 'datos' && (
          <>
            <InspectorSection title="Identificación">
              <input
                type="text"
                value={space.name}
                onChange={(e) => onUpdateSpace(space.id, { name: e.target.value })}
                placeholder="Ej: Living, Cocina, Balcón..."
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="flex flex-wrap gap-1">
                {ROOM_NAME_SUGGESTIONS.slice(0, 12).map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => onUpdateSpace(space.id, { name: sug })}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                      space.name === sug
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </InspectorSection>

            <InspectorSection title="Clasificación y Cubierta">
              <SegmentedControl
                label="Ámbito"
                options={SPACE_SCOPE_OPTIONS.map((o) => ({ id: o.id, label: o.shortLabel }))}
                value={isSpaceCommon(space) ? 'comun' : 'privado'}
                onChange={(scope) => onUpdateSpace(space.id, { scope })}
              />
              <SegmentedControl
                label="Tipo de Cubierta"
                columns={2}
                options={SPACE_COVER_TYPE_OPTIONS.map((o) => ({ id: o.id, label: o.shortLabel }))}
                value={space.coverType || 'cubierto'}
                onChange={(coverType) => {
                  const opt = SPACE_COVER_TYPE_OPTIONS.find((o) => o.id === coverType);
                  onUpdateSpace(space.id, {
                    coverType,
                    category: opt?.defaultCategory ?? space.category,
                    ceilingProjection:
                      coverType === 'semicubierto'
                        ? space.ceilingProjection || {
                            mode: 'total',
                            overhangDepth: ARCHITECTURAL_SPACE_CONFIG.DEFAULT_OVERHANG_DEPTH_M
                          }
                        : space.ceilingProjection
                  });
                }}
              />
            </InspectorSection>

            {!isVoid && (
              <InspectorSection title="Cotas Verticales">
                {!isOpenAir && (
                  <NumericPresetField
                    label={isSemi ? 'Altura Alero / Techo (h)' : 'Altura de Techo (h)'}
                    value={space.ceilingHeight}
                    min={1.8}
                    max={8.0}
                    presets={STANDARD_CEILING_HEIGHT_PRESETS}
                    onChange={(ceilingHeight) => onUpdateSpace(space.id, { ceilingHeight })}
                  />
                )}
                <NumericPresetField
                  label="Nivel de Piso (NPT)"
                  value={space.floorElevation ?? 0}
                  min={-2.0}
                  max={2.0}
                  showSign
                  presets={STANDARD_FLOOR_ELEVATION_PRESETS}
                  onChange={(floorElevation) => onUpdateSpace(space.id, { floorElevation })}
                />
              </InspectorSection>
            )}

            <InspectorSection
              title="Evidencia Fotográfica"
              badge={photoCount > 0 ? `${photoCount}` : undefined}
            >
              <FieldPhotoGallery
                targetType="space"
                targetId={space.id}
                levelId={space.levelId}
              />
            </InspectorSection>

            {!isOpenAir && !isVoid && (
              <button
                type="button"
                onClick={() => useCeilingPlanStore.getState().openCeilingPlan(space.id)}
                className="w-full py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
              >
                <Layers size={14} />
                <span>Planta de Techos / Cielorraso (RCP)</span>
              </button>
            )}
          </>
        )}

        {activeTab === 'medidas' && (
          <>
            {orthoDims && onResizeSpaceOrthogonal && (
              <InspectorSection title="Dimensiones Ortogonales">
                <SpaceOrthogonalDimensionEditor
                  spaceId={space.id}
                  dims={orthoDims}
                  onResizeSpaceOrthogonal={onResizeSpaceOrthogonal}
                />
              </InspectorSection>
            )}

            {isSemi && (
              <InspectorSection title="Proyección de Alero">
                <SegmentedControl
                  options={[
                    { id: 'total', label: 'Cubierta Total' },
                    { id: 'alero', label: 'Alero Parcial' }
                  ]}
                  value={space.ceilingProjection?.mode || 'total'}
                  onChange={(mode) =>
                    onUpdateSpace(space.id, {
                      ceilingProjection: {
                        ...(space.ceilingProjection || {
                          overhangDepth: ARCHITECTURAL_SPACE_CONFIG.DEFAULT_OVERHANG_DEPTH_M
                        }),
                        mode
                      }
                    })
                  }
                />

                {space.ceilingProjection?.mode === 'alero' && (
                  <div className="space-y-2 pt-1">
                    {onStartDrawingOverhang && (
                      <button
                        type="button"
                        onClick={() => onStartDrawingOverhang(space.id)}
                        className="w-full py-1.5 px-2.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <PenTool size={12} />
                        <span>
                          {space.ceilingProjection?.projectionLine
                            ? 'Re-trazar Alero (2 clics)'
                            : 'Trazar Alero en Plano (2 clics)'}
                        </span>
                      </button>
                    )}

                    {space.wallIds.length > 0 && (
                      <select
                        value={space.ceilingProjection?.referenceWallId || ''}
                        onChange={(e) =>
                          onUpdateSpace(space.id, {
                            ceilingProjection: {
                              ...(space.ceilingProjection || { mode: 'alero' }),
                              referenceWallId: e.target.value || undefined,
                              projectionLine: undefined
                            }
                          })
                        }
                        className="w-full text-[11px] py-1.5 px-2 bg-white border border-slate-300 rounded-lg font-medium text-slate-700"
                      >
                        <option value="">Muro de apoyo: Automático</option>
                        {space.wallIds.map((wId, idx) => {
                          const w = wallsMap.get(wId);
                          const len = w ? getWallLength(w, verticesMap) : 0;
                          return (
                            <option key={wId} value={wId}>
                              Muro #{idx + 1} ({len.toFixed(2)} m)
                            </option>
                          );
                        })}
                      </select>
                    )}

                    <NumericPresetField
                      label="Profundidad Alero"
                      value={
                        space.ceilingProjection.overhangDepth ??
                        ARCHITECTURAL_SPACE_CONFIG.DEFAULT_OVERHANG_DEPTH_M
                      }
                      min={0.2}
                      max={10.0}
                      presets={STANDARD_OVERHANG_DEPTH_PRESETS}
                      onChange={(overhangDepth) =>
                        onUpdateSpace(space.id, {
                          ceilingProjection: {
                            ...space.ceilingProjection,
                            mode: 'alero',
                            overhangDepth,
                            projectionLine: undefined
                          }
                        })
                      }
                    />

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSpace(space.id, {
                          ceilingProjection: {
                            ...(space.ceilingProjection || { mode: 'alero' }),
                            invertSide: !space.ceilingProjection?.invertSide
                          }
                        })
                      }
                      className="w-full py-1.5 px-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Repeat size={11} className="text-blue-600" />
                      <span>
                        Invertir lado techado ({space.ceilingProjection?.invertSide ? 'Invertido' : 'Normal'})
                      </span>
                    </button>
                  </div>
                )}
              </InspectorSection>
            )}

            {onStartMovingSpace && (
              <InspectorSection title="Posición y Referencia" collapsible defaultOpen={false}>
                <div className="flex flex-wrap gap-1">
                  {SPACE_ANCHOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onStartMovingSpace(space.id, opt.id)}
                      className="px-2 py-1 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 rounded-lg text-[10px] font-semibold cursor-pointer flex items-center gap-1"
                    >
                      <Move size={10} />
                      <span>{opt.shortLabel}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    useRelativeReferenceStore.getState().startForTarget({
                      type: 'space',
                      id: space.id
                    })
                  }
                  className="w-full py-1.5 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Crosshair size={12} />
                  <span>Ubicar desde referencia del plano</span>
                </button>
              </InspectorSection>
            )}

            {wallRefs.length > 0 && (
              <InspectorSection
                title="Paredes del Ambiente"
                badge={`${wallRefs.length} muros`}
                collapsible
                defaultOpen
              >
                <div className="space-y-1">
                  {wallRefs.map((wRef) => (
                    <button
                      key={wRef.letter}
                      type="button"
                      disabled={!wRef.wallId}
                      onClick={() => {
                        if (wRef.wallId) {
                          useWallElevationStore.getState().openElevation(wRef.wallId);
                        }
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 bg-white hover:bg-indigo-50 border border-slate-200 rounded-lg text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span className="font-bold text-slate-800">
                        {wRef.fullName}{' '}
                        <span className="text-slate-400 font-normal">({wRef.compassOrientation})</span>
                      </span>
                      <span className="flex items-center gap-1.5 font-mono text-indigo-700 font-bold">
                        <span>{wRef.lengthM.toFixed(2)}m</span>
                        <Eye size={12} />
                      </span>
                    </button>
                  ))}
                </div>
              </InspectorSection>
            )}
          </>
        )}
      </InspectorShell>
    );
  }
);
SpaceInspectorPanel.displayName = 'SpaceInspectorPanel';
