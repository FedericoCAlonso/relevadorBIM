/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SUBCOMPONENTE DE VISTA: SpacesTabPanel.tsx
 * Responsabilidad Única (SRP):
 * Listado compacto de ambientes del nivel activo + resumen de Superficie
 * Límite AEA 771 + accesos rápidos (Esquema, Actualizar, Zona Exterior).
 * Al seleccionar un ambiente, su edición completa se abre automáticamente en
 * el inspector contextual derecho (`SpaceInspectorPanel`).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React from 'react';
import {
  Building2,
  Home,
  Umbrella,
  Sun,
  LayoutGrid,
  ChevronRight,
  RefreshCw,
  Plus
} from 'lucide-react';
import type { Space } from '../../../../models/architecture/Space';
import {
  isSpaceOpenAir,
  isSpaceSemiCovered,
  isSpaceCommon,
  calculateSpaceMetrics,
  formatFloorElevationTag,
  EXTERIOR_ZONE_PRESETS,
  getSpaceCoverOption
} from '../../../../models/architecture/Space';
import type { Wall, WallVertex } from '../../../../models/architecture/Wall';
import { calculateProjectLimitSurface } from '../../../../models/electrical/electricalStandards';

export interface SpacesTabPanelProps {
  activeLevelSpaces: ReadonlyArray<Space>;
  verticesMap: Map<string, WallVertex>;
  wallsMap: Map<string, Wall>;
  selectedSpaceId: string | null;
  onSelectSpace?: (spaceId: string) => void;
  onAutoDetectSpaces: () => void;
  onAddExteriorZone?: (presetId?: string) => void;
  onOpenSchematicBuilder?: () => void;
}

export const SpacesTabPanel: React.FC<SpacesTabPanelProps> = React.memo(
  ({
    activeLevelSpaces,
    verticesMap,
    wallsMap,
    selectedSpaceId,
    onSelectSpace,
    onAutoDetectSpaces,
    onAddExteriorZone,
    onOpenSchematicBuilder
  }) => {
    const limitSurfaceBreakdown = calculateProjectLimitSurface(
      activeLevelSpaces as Space[],
      verticesMap,
      wallsMap
    );

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-1">
          <div>
            <span className="font-bold text-slate-800 block">Ambientes del Nivel</span>
            <span className="text-[10px] text-slate-500">
              Tocá uno para editar en el inspector
            </span>
          </div>
          <div className="flex items-center gap-1">
            {onOpenSchematicBuilder && (
              <button
                type="button"
                onClick={onOpenSchematicBuilder}
                className="px-2 py-1 bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer flex items-center gap-1"
                title="Armar esquema rápido de ambientes conectados desde planilla"
              >
                <LayoutGrid size={12} />
                <span>Esquema</span>
              </button>
            )}
            <button
              type="button"
              onClick={onAutoDetectSpaces}
              className="p-1.5 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              title="Re-detectar ambientes cerrados del nivel"
            >
              <RefreshCw size={12} />
            </button>
          </div>
        </div>

        {activeLevelSpaces.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
                Superficie Límite AEA
              </span>
              <span className="text-xs font-bold font-mono text-blue-700">
                {limitSurfaceBreakdown.totalLimitAreaM2.toFixed(2)} m²
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              <span>Grado: {limitSurfaceBreakdown.electrificationDegree.label}</span>
              <span className="font-mono">
                mín. {limitSurfaceBreakdown.electrificationDegree.minCircuits} ctos
              </span>
            </div>
          </div>
        )}

        {/* Listado compacto de recintos */}
        {activeLevelSpaces.length === 0 ? (
          <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-center text-slate-500 space-y-1">
            <Building2 size={18} className="mx-auto text-slate-400" />
            <p className="text-[11px] font-medium">Sin ambientes cerrados en este nivel.</p>
            <p className="text-[10px] text-slate-400">
              Cerrá un perímetro de muros o usá Esquema rápido.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {activeLevelSpaces.map((space) => {
              const isSelected = selectedSpaceId === space.id;
              const metrics = calculateSpaceMetrics(space, verticesMap, wallsMap);
              const isOpenAir = isSpaceOpenAir(space);
              const isSemi = isSpaceSemiCovered(space);
              const isCommon = isSpaceCommon(space);
              const coverOpt = getSpaceCoverOption(space.coverType || 'cubierto');
              const nptTag = formatFloorElevationTag(space.floorElevation);

              return (
                <button
                  key={space.id}
                  type="button"
                  onClick={() => onSelectSpace?.(space.id)}
                  className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-blue-50/90 border-blue-500 ring-1 ring-blue-300 shadow-2xs'
                      : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500 shrink-0">
                        {isOpenAir ? (
                          <Sun size={12} className="text-amber-500" />
                        ) : isSemi ? (
                          <Umbrella size={12} className="text-sky-600" />
                        ) : (
                          <Home size={12} className="text-blue-600" />
                        )}
                      </span>
                      <span className="font-bold text-slate-900 truncate text-xs">
                        {space.name}
                      </span>
                      {isCommon && (
                        <span className="px-1 py-0.2 rounded bg-slate-200 text-slate-700 text-[9px] font-bold shrink-0">
                          COMÚN
                        </span>
                      )}
                    </div>

                    <div className="flex items-center flex-wrap gap-1.5 text-[10px] font-mono text-slate-500">
                      <span className="font-bold text-slate-700">{metrics.areaM2.toFixed(1)} m²</span>
                      <span>· {coverOpt.shortLabel}</span>
                      {!isOpenAir && space.coverType !== 'vacio' && (
                        <span>· h:{space.ceilingHeight.toFixed(2)}m</span>
                      )}
                      {nptTag && (
                        <span className="px-1 rounded bg-indigo-50 text-indigo-700 font-bold">
                          {nptTag}
                        </span>
                      )}
                    </div>
                  </div>
                  <ChevronRight
                    size={14}
                    className={isSelected ? 'text-blue-600 shrink-0' : 'text-slate-300 shrink-0'}
                  />
                </button>
              );
            })}
          </div>
        )}

        {/* Zonas Exteriores Rápidas */}
        {onAddExteriorZone && (
          <div className="pt-2 border-t border-slate-200 space-y-1.5">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1">
              <Plus size={11} />
              <span>Agregar Zona Exterior / Común</span>
            </span>
            <div className="grid grid-cols-2 gap-1">
              {EXTERIOR_ZONE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onAddExteriorZone(preset.id)}
                  className="py-1.5 px-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-[10px] font-semibold text-slate-700 text-left truncate cursor-pointer transition-colors"
                  title={`Insertar ${preset.label} (${preset.widthM}×${preset.lengthM}m)`}
                >
                  + {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
);
SpacesTabPanel.displayName = 'SpacesTabPanel';
