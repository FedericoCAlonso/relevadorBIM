/**
 * ═══════════════════════════════════════════════════════════════════════════
 * COMPONENTE DE VISTA: VerticalPortalInspectorPanel.tsx
 * Responsabilidad Única (SRP):
 * Inspector contextual con divulgación progresiva para Escaleras, Ascensores
 * y Plenos de Montante (`VerticalPortal`). Reutilizable tanto en barra lateral
 * de escritorio como dentro de un modal táctil móvil.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React from 'react';
import {
  ArrowUpDown,
  Building2,
  Layers,
  RotateCcw,
  RotateCw,
  Trash2,
  X
} from 'lucide-react';
import type { Level } from '../../../models/architecture/Level';
import {
  type VerticalPortal,
  type ElevatorParameters,
  VERTICAL_PORTAL_PRESETS,
  VERTICAL_PORTAL_TYPE_OPTIONS,
  STAIRS_SHAPE_OPTIONS,
  STAIRS_DIRECTION_OPTIONS,
  ELEVATOR_DOOR_TYPE_OPTIONS,
  ELEVATOR_DOOR_WIDTH_PRESETS,
  DEFAULT_ELEVATOR_DOOR_WIDTH_M,
  ELEVATOR_DOOR_MIN_WIDTH_M,
  PORTAL_SIDE_OPTIONS
} from '../../../models/architecture/VerticalPortal';
import { confirmAction } from '../../../viewmodels/useDialogStore';

export interface VerticalPortalInspectorPanelProps {
  portal: VerticalPortal;
  levels: readonly Level[];
  onUpdatePortal: (portalId: string, updates: Partial<VerticalPortal>) => void;
  onDeletePortal: (portalId: string) => void;
  onClose?: () => void;
}

export const VerticalPortalInspectorPanel: React.FC<VerticalPortalInspectorPanelProps> = React.memo(
  ({ portal, levels, onUpdatePortal, onDeletePortal, onClose }) => {
    const typeOpt =
      VERTICAL_PORTAL_TYPE_OPTIONS.find((o) => o.id === portal.type) ?? VERTICAL_PORTAL_TYPE_OPTIONS[0];
    const presets = VERTICAL_PORTAL_PRESETS[portal.type] || [];

    const handleDelete = async () => {
      const ok = await confirmAction({
        title: `Eliminar "${portal.name}"`,
        message: 'Se quitará este portal vertical de todos los niveles donde se proyecta.',
        confirmLabel: 'Eliminar'
      });
      if (ok) {
        onDeletePortal(portal.id);
        onClose?.();
      }
    };

    const toggleServedLevel = (levelId: string) => {
      const current =
        portal.servedLevelIds && portal.servedLevelIds.length > 0
          ? [...portal.servedLevelIds]
          : Array.from(new Set([portal.baseLevelId, portal.targetLevelId]));

      const exists = current.includes(levelId);
      let next: string[];
      if (exists) {
        if (current.length <= 1) return; // Siempre debe quedar al menos 1 nivel visible
        next = current.filter((id) => id !== levelId);
      } else {
        next = [...current, levelId];
      }

      const sorted = levels
        .filter((l) => next.includes(l.id))
        .sort((a, b) => a.elevationZ - b.elevationZ);

      onUpdatePortal(portal.id, {
        servedLevelIds: next,
        baseLevelId: sorted[0]?.id ?? portal.baseLevelId,
        targetLevelId: sorted[sorted.length - 1]?.id ?? portal.targetLevelId
      });
    };

    return (
      <div className="bg-slate-50 border-2 border-sky-500 rounded-2xl p-3.5 space-y-3 shadow-sm">
        {/* Cabecera */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 bg-sky-100 text-sky-700 rounded-lg shrink-0">
              {portal.type === 'elevator' ? (
                <ArrowUpDown size={16} />
              ) : portal.type === 'shaft' ? (
                <Layers size={16} />
              ) : (
                <Building2 size={16} />
              )}
            </div>
            <div className="min-w-0">
              <span className="font-bold text-slate-900 block text-xs truncate">{typeOpt.label}</span>
              <span className="text-[10px] text-slate-500 font-mono">
                {portal.width.toFixed(2)} × {portal.length.toFixed(2)} m
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleDelete}
              aria-label={`Eliminar ${portal.name}`}
              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
              title="Eliminar portal vertical"
            >
              <Trash2 size={15} />
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar inspector de portal vertical"
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        {/* Nombre */}
        <div>
          <label className="text-[10px] font-bold text-slate-600 block mb-1">NOMBRE / IDENTIFICACIÓN</label>
          <input
            type="text"
            value={portal.name}
            onChange={(e) => onUpdatePortal(portal.id, { name: e.target.value })}
            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            placeholder={typeOpt.defaultName}
          />
        </div>

        {/* Presets de dimensiones */}
        {presets.length > 0 && (
          <div>
            <label className="text-[10px] font-bold text-slate-600 block mb-1">PRESETS DE HUELLA</label>
            <div className="grid grid-cols-2 gap-1">
              {presets.map((preset) => {
                const isSelected =
                  Math.abs(portal.width - preset.width) < 0.01 &&
                  Math.abs(portal.length - preset.length) < 0.01 &&
                  (!preset.stairsShape || portal.stairsConfig?.shape === preset.stairsShape);
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      onUpdatePortal(portal.id, {
                        width: preset.width,
                        length: preset.length,
                        ...(preset.stairsShape
                          ? {
                              stairsConfig: {
                                shape: preset.stairsShape,
                                direction: portal.stairsConfig?.direction ?? 'up',
                                treadsCount: portal.stairsConfig?.treadsCount ?? 16,
                                riserHeight: portal.stairsConfig?.riserHeight ?? 0.175,
                                treadDepth: portal.stairsConfig?.treadDepth ?? 0.26,
                                hasHandrail: portal.stairsConfig?.hasHandrail ?? true
                              }
                            }
                          : {})
                      })
                    }
                    className={`py-1 px-1.5 rounded-lg text-[10px] font-mono font-semibold border transition-all text-center cursor-pointer ${
                      isSelected
                        ? 'bg-sky-600 text-white border-sky-700 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Ancho / Largo */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] font-bold text-slate-600 block mb-1">ANCHO (m)</label>
            <input
              type="number"
              step="0.05"
              min="0.25"
              value={portal.width}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (val > 0.2) onUpdatePortal(portal.id, { width: Number(val.toFixed(2)) });
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-600 block mb-1">LARGO (m)</label>
            <input
              type="number"
              step="0.05"
              min="0.25"
              value={portal.length}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (val > 0.2) onUpdatePortal(portal.id, { length: Number(val.toFixed(2)) });
              }}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900"
            />
          </div>
        </div>

        {/* Posición y Rotación */}
        <div className="grid grid-cols-2 gap-2">
          <div className="flex items-center bg-white border border-slate-300 rounded-xl px-2 py-1">
            <span className="text-[10px] font-mono text-slate-400 mr-1">X:</span>
            <input
              type="number"
              step="0.05"
              value={Number(portal.x.toFixed(2))}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (!isNaN(val)) onUpdatePortal(portal.id, { x: Number(val.toFixed(3)) });
              }}
              className="w-full font-mono font-bold text-xs outline-none"
            />
            <span className="text-[10px] text-slate-400 font-mono">m</span>
          </div>
          <div className="flex items-center bg-white border border-slate-300 rounded-xl px-2 py-1">
            <span className="text-[10px] font-mono text-slate-400 mr-1">Y:</span>
            <input
              type="number"
              step="0.05"
              value={Number(portal.y.toFixed(2))}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (!isNaN(val)) onUpdatePortal(portal.id, { y: Number(val.toFixed(3)) });
              }}
              className="w-full font-mono font-bold text-xs outline-none"
            />
            <span className="text-[10px] text-slate-400 font-mono">m</span>
          </div>
        </div>

        <div>
          <label className="text-[10px] font-bold text-slate-600 block mb-1">ROTACIÓN</label>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() =>
                onUpdatePortal(portal.id, {
                  rotationDeg: (((portal.rotationDeg || 0) - 90) % 360 + 360) % 360
                })
              }
              className="py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>-90°</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdatePortal(portal.id, {
                  rotationDeg: ((portal.rotationDeg || 0) + 90) % 360
                })
              }
              className="py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCw size={12} />
              <span>+90°</span>
            </button>
            <div className="flex items-center bg-white border border-slate-300 rounded-lg px-1.5 py-1 text-center">
              <input
                type="number"
                value={portal.rotationDeg || 0}
                onChange={(e) =>
                  onUpdatePortal(portal.id, {
                    rotationDeg: ((parseFloat(e.target.value) || 0) % 360 + 360) % 360
                  })
                }
                className="w-full text-center font-mono font-bold text-xs outline-none"
              />
              <span className="text-[10px] text-slate-400">°</span>
            </div>
          </div>
        </div>

        {/* Niveles conectados (proyección automática multinivel) */}
        {levels.length > 1 && (
          <div className="pt-2 border-t border-slate-200 space-y-1.5">
            <label className="text-[10px] font-bold text-slate-600 block">
              PROYECCIÓN EN NIVELES
            </label>
            <div className="flex flex-wrap gap-1.5">
              {levels.map((lvl) => {
                const activeIds =
                  portal.servedLevelIds && portal.servedLevelIds.length > 0
                    ? portal.servedLevelIds
                    : [portal.baseLevelId, portal.targetLevelId];
                const isChecked = activeIds.includes(lvl.id);
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => toggleServedLevel(lvl.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      isChecked
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {lvl.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── DIVULGACIÓN PROGRESIVA SEGÚN TIPO DE PORTAL ── */}

        {portal.type === 'stairs' && (
          <div className="pt-2 border-t border-slate-200 space-y-2.5">
            <div>
              <label className="text-[10px] font-bold text-slate-600 block mb-1">FORMA DE ESCALERA</label>
              <div className="grid grid-cols-3 gap-1">
                {STAIRS_SHAPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdatePortal(portal.id, {
                        stairsConfig: {
                          shape: opt.id,
                          direction: portal.stairsConfig?.direction ?? 'up',
                          treadsCount: portal.stairsConfig?.treadsCount ?? 16,
                          riserHeight: portal.stairsConfig?.riserHeight ?? 0.175,
                          treadDepth: portal.stairsConfig?.treadDepth ?? 0.26,
                          hasHandrail: portal.stairsConfig?.hasHandrail ?? true
                        }
                      })
                    }
                    className={`py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      (portal.stairsConfig?.shape ?? 'straight') === opt.id
                        ? 'bg-sky-600 text-white border-sky-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold text-slate-600 block mb-1">SENTIDO</label>
                <div className="grid grid-cols-2 gap-1">
                  {STAIRS_DIRECTION_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdatePortal(portal.id, {
                          stairsConfig: {
                            shape: portal.stairsConfig?.shape ?? 'straight',
                            direction: opt.id,
                            treadsCount: portal.stairsConfig?.treadsCount ?? 16,
                            riserHeight: portal.stairsConfig?.riserHeight ?? 0.175,
                            treadDepth: portal.stairsConfig?.treadDepth ?? 0.26,
                            hasHandrail: portal.stairsConfig?.hasHandrail ?? true
                          }
                        })
                      }
                      className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        (portal.stairsConfig?.direction ?? 'up') === opt.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-600 block mb-1">ESCALONES</label>
                <input
                  type="number"
                  min="4"
                  max="36"
                  step="1"
                  value={portal.stairsConfig?.treadsCount ?? 16}
                  onChange={(e) => {
                    const count = parseInt(e.target.value, 10);
                    if (!isNaN(count) && count >= 4 && count <= 36) {
                      onUpdatePortal(portal.id, {
                        stairsConfig: {
                          shape: portal.stairsConfig?.shape ?? 'straight',
                          direction: portal.stairsConfig?.direction ?? 'up',
                          treadsCount: count,
                          riserHeight: portal.stairsConfig?.riserHeight ?? 0.175,
                          treadDepth: portal.stairsConfig?.treadDepth ?? 0.26,
                          hasHandrail: portal.stairsConfig?.hasHandrail ?? true
                        }
                      });
                    }
                  }}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900"
                />
              </div>
            </div>
          </div>
        )}

        {portal.type === 'elevator' && (() => {
          const updateElevatorConfig = (patch: Partial<ElevatorParameters>) => {
            onUpdatePortal(portal.id, {
              elevatorConfig: {
                capacityKg: portal.elevatorConfig?.capacityKg ?? 450,
                motorPowerKW: portal.elevatorConfig?.motorPowerKW ?? 5.5,
                hasMachineRoomAbove: portal.elevatorConfig?.hasMachineRoomAbove ?? true,
                doorType: portal.elevatorConfig?.doorType ?? 'telescopic',
                doorSide: portal.elevatorConfig?.doorSide ?? 'south',
                doorWidthM: portal.elevatorConfig?.doorWidthM ?? DEFAULT_ELEVATOR_DOOR_WIDTH_M,
                ...patch
              }
            });
          };
          const currentDoorWidth = portal.elevatorConfig?.doorWidthM ?? DEFAULT_ELEVATOR_DOOR_WIDTH_M;

          return (
          <div className="pt-2 border-t border-slate-200 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold text-slate-600 block mb-1">POTENCIA MOTOR (kW)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={portal.elevatorConfig?.motorPowerKW ?? 5.5}
                  onChange={(e) => {
                    const kw = parseFloat(e.target.value);
                    if (!isNaN(kw) && kw >= 0) {
                      updateElevatorConfig({ motorPowerKW: kw });
                    }
                  }}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-600 block mb-1">CAPACIDAD (kg)</label>
                <input
                  type="number"
                  step="50"
                  min="100"
                  value={portal.elevatorConfig?.capacityKg ?? 450}
                  onChange={(e) => {
                    const kg = parseInt(e.target.value, 10);
                    if (!isNaN(kg) && kg >= 100) {
                      updateElevatorConfig({ capacityKg: kg });
                    }
                  }}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-600 block mb-1">PUERTA DE PALIER</label>
              <div className="grid grid-cols-3 gap-1">
                {ELEVATOR_DOOR_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateElevatorConfig({ doorType: opt.id })}
                    className={`py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      (portal.elevatorConfig?.doorType ?? 'telescopic') === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold text-slate-600">ANCHO PUERTA (m)</label>
                <input
                  type="number"
                  step="0.05"
                  min={ELEVATOR_DOOR_MIN_WIDTH_M}
                  max={2.0}
                  value={currentDoorWidth}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!isNaN(val) && val >= ELEVATOR_DOOR_MIN_WIDTH_M) {
                      updateElevatorConfig({ doorWidthM: Number(val.toFixed(2)) });
                    }
                  }}
                  className="w-20 px-2 py-0.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs text-right text-slate-900"
                />
              </div>
              <div className="grid grid-cols-4 gap-1">
                {ELEVATOR_DOOR_WIDTH_PRESETS.map((wVal) => (
                  <button
                    key={wVal}
                    type="button"
                    onClick={() => updateElevatorConfig({ doorWidthM: wVal })}
                    className={`py-1 rounded-lg text-[11px] font-mono font-semibold border cursor-pointer ${
                      Math.abs(currentDoorWidth - wVal) < 0.01
                        ? 'bg-sky-600 text-white border-sky-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {wVal.toFixed(2)}m
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-600 block mb-1">LADO DE ACCESO</label>
              <div className="grid grid-cols-4 gap-1">
                {PORTAL_SIDE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateElevatorConfig({ doorSide: opt.id })}
                    className={`py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      (portal.elevatorConfig?.doorSide ?? 'south') === opt.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={portal.elevatorConfig?.hasMachineRoomAbove ?? true}
                onChange={(e) => updateElevatorConfig({ hasMachineRoomAbove: e.target.checked })}
                className="w-3.5 h-3.5 rounded text-indigo-600"
              />
              <span>Sala de máquinas superior</span>
            </label>
          </div>
          );
        })()}

        {portal.type === 'shaft' && (
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <label className="text-[10px] font-bold text-slate-600 block">
              DETALLE DE MONTANTES / CANALIZACIONES
            </label>
            <input
              type="text"
              value={portal.shaftConfig?.conduitNotes ?? ''}
              onChange={(e) =>
                onUpdatePortal(portal.id, {
                  shaftConfig: {
                    ...portal.shaftConfig,
                    conduitNotes: e.target.value
                  }
                })
              }
              placeholder="Ej: Montante 2×Ø32mm + PAT 16mm²"
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        )}
      </div>
    );
  }
);

VerticalPortalInspectorPanel.displayName = 'VerticalPortalInspectorPanel';
