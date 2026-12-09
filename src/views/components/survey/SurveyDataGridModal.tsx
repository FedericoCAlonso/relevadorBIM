/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: SurveyDataGridModal.tsx (Planilla Rápida de Relevamiento)
 * Responsabilidad Única (SRP):
 * Vista tabular editable inline sincronizada en vivo con `useProjectStore`
 * para carga y revisión masiva de datos en gabinete o post-relevamiento:
 *   - Ambientes (Nombre, Cubierta, Ámbito, Altura h, NPT, Superficie)
 *   - Bocas (Rótulo, Tipo, Ambiente, Circuito, Efecto, Montaje, Z, Caja)
 *   - Cañerías (Tramo, Circuito, Certeza, Vía, Material, Ø, Largo)
 *   - Circuitos (Nombre, Tablero, Tipo, Sección, Térmica A, Bocas)
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useMemo, useState } from 'react';
import { X, Search, Table2, Crosshair } from 'lucide-react';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import {
  SPACE_COVER_TYPE_OPTIONS,
  SPACE_SCOPE_OPTIONS,
  type SpaceCoverType,
  type SpaceScope
} from '../../../models/architecture/Space';
import {
  CONDUIT_MATERIALS_CATALOG,
  CONDUIT_QUICK_DIAMETERS,
  CONDUIT_ROUTING_PLANE_OPTIONS,
  ELEMENT_PLACEMENT_OPTIONS,
  CABLE_QUICK_SECTIONS
} from '../../../config';
import { CONDUIT_VERIFICATION_OPTIONS } from '../../../models/electrical/electricalStandards';
import type {
  ConduitMaterial,
  ConduitRoutingPlane,
  ConduitVerificationStatus,
  ElementPlacement
} from '../../../models/electrical/ElectricalModel';
import {
  buildSpaceGridRows,
  buildElementGridRows,
  buildConduitGridRows,
  buildCircuitGridRows,
  type SurveyDataGridScope,
  type SurveyDataGridTab
} from '../../../models/surveying/surveyDataGridModel';
import { InspectorTabs, type InspectorTabItem } from '../common/InspectorPrimitives';

const BREAKER_AMPS_OPTIONS: readonly number[] = [6, 10, 16, 20, 25, 32, 40, 50, 63] as const;

interface SurveyDataGridModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SurveyDataGridModal: React.FC<SurveyDataGridModalProps> = ({ isOpen, onClose }) => {
  const {
    project,
    setActiveLevel,
    setSelectedEntity,
    updateSpace,
    updateElectricalElement,
    updateConduit,
    updateCircuit
  } = useProjectStore();

  const [activeTab, setActiveTab] = useState<SurveyDataGridTab>('elements');
  const [scope, setScope] = useState<SurveyDataGridScope>('active');
  const [query, setQuery] = useState('');

  const spaceRows = useMemo(
    () => buildSpaceGridRows(project, scope, query),
    [project, scope, query]
  );
  const elementRows = useMemo(
    () => buildElementGridRows(project, scope, query),
    [project, scope, query]
  );
  const conduitRows = useMemo(
    () => buildConduitGridRows(project, scope, query),
    [project, scope, query]
  );
  const circuitRows = useMemo(() => buildCircuitGridRows(project, query), [project, query]);

  if (!isOpen) return null;

  const boxTypes = project.materialCatalog?.boxTypes || [];

  const tabs: readonly InspectorTabItem<SurveyDataGridTab>[] = [
    { id: 'spaces', label: 'Ambientes', badge: spaceRows.length },
    { id: 'elements', label: 'Bocas', badge: elementRows.length },
    { id: 'conduits', label: 'Cañerías', badge: conduitRows.length },
    { id: 'circuits', label: 'Circuitos', badge: circuitRows.length }
  ];

  const focusEntity = (type: 'space' | 'electrical_element' | 'conduit', id: string, levelId?: string) => {
    if (levelId && levelId !== project.activeLevelId) {
      setActiveLevel(levelId);
    }
    setSelectedEntity({ type, id });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Planilla Rápida de Relevamiento"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 z-[70] animate-in fade-in duration-150"
    >
      <div className="bg-white w-full sm:max-w-5xl h-[90vh] sm:h-[85vh] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden text-xs">
        {/* Encabezado */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-600 text-white rounded-xl shadow-xs">
              <Table2 size={16} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900 text-sm">Planilla Rápida de Relevamiento</h2>
              <p className="text-[11px] text-slate-500">
                Edición directa sincronizada en vivo con el plano (usá Tab para avanzar rápido)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar..."
                className="pl-7 pr-2.5 py-1.5 w-40 sm:w-52 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {activeTab !== 'circuits' && (
              <div className="flex bg-slate-200/80 p-0.5 rounded-xl text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setScope('active')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                    scope === 'active' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Nivel activo
                </button>
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                    scope === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Toda la obra
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-xl cursor-pointer"
              aria-label="Cerrar planilla"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Pestañas */}
        <div className="px-4 py-2 bg-slate-50/50 border-b border-slate-200 shrink-0">
          <InspectorTabs items={tabs} activeId={activeTab} onChange={setActiveTab} />
        </div>

        {/* Tabla Scrolleable */}
        <div className="flex-1 overflow-auto p-3">
          {/* 1. AMBIENTES */}
          {activeTab === 'spaces' && (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase bg-slate-50 sticky top-0">
                  {scope === 'all' && <th className="py-2 px-2">Nivel</th>}
                  <th className="py-2 px-2">Nombre</th>
                  <th className="py-2 px-2">Cubierta</th>
                  <th className="py-2 px-2">Ámbito</th>
                  <th className="py-2 px-2 text-right">Altura h (m)</th>
                  <th className="py-2 px-2 text-right">NPT (m)</th>
                  <th className="py-2 px-2 text-right">Área (m²)</th>
                  <th className="py-2 px-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {spaceRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Sin ambientes para mostrar.
                    </td>
                  </tr>
                ) : (
                  spaceRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      {scope === 'all' && (
                        <td className="py-1.5 px-2 text-[11px] text-slate-500 whitespace-nowrap">
                          {row.levelName}
                        </td>
                      )}
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => updateSpace(row.id, { name: e.target.value })}
                          className="w-full min-w-[130px] px-2 py-1 bg-white border border-slate-200 focus:border-blue-500 rounded-lg font-semibold text-slate-900 outline-none"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.coverType}
                          onChange={(e) =>
                            updateSpace(row.id, { coverType: e.target.value as SpaceCoverType })
                          }
                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800"
                        >
                          {SPACE_COVER_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.scope}
                          onChange={(e) =>
                            updateSpace(row.id, { scope: e.target.value as SpaceScope })
                          }
                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800"
                        >
                          {SPACE_SCOPE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          step="0.05"
                          value={row.ceilingHeight}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (!Number.isNaN(v) && v > 0) updateSpace(row.id, { ceilingHeight: v });
                          }}
                          className="w-18 px-2 py-1 bg-white border border-slate-200 rounded-lg font-mono font-bold text-right"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          step="0.05"
                          value={Number(row.floorElevation.toFixed(2))}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (!Number.isNaN(v)) {
                              updateSpace(row.id, { floorElevation: Number(v.toFixed(2)) });
                            }
                          }}
                          className="w-18 px-2 py-1 bg-white border border-slate-200 rounded-lg font-mono font-bold text-right"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-700">
                        {row.areaM2.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => focusEntity('space', row.id, row.levelId)}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                          title="Seleccionar en el plano"
                        >
                          <Crosshair size={13} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {/* 2. BOCAS ELÉCTRICAS */}
          {activeTab === 'elements' && (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase bg-slate-50 sticky top-0">
                  {scope === 'all' && <th className="py-2 px-2">Nivel</th>}
                  <th className="py-2 px-2">Rótulo</th>
                  <th className="py-2 px-2">Tipo</th>
                  <th className="py-2 px-2">Circuito</th>
                  <th className="py-2 px-2">Efecto</th>
                  <th className="py-2 px-2">Montaje</th>
                  <th className="py-2 px-2 text-right">Z (m)</th>
                  {boxTypes.length > 0 && <th className="py-2 px-2">Caja</th>}
                  <th className="py-2 px-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {elementRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      Sin bocas eléctricas para mostrar.
                    </td>
                  </tr>
                ) : (
                  elementRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      {scope === 'all' && (
                        <td className="py-1.5 px-2 text-[11px] text-slate-500 whitespace-nowrap">
                          {row.levelName}
                        </td>
                      )}
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) => updateElectricalElement(row.id, { label: e.target.value })}
                          placeholder="—"
                          className="w-24 px-2 py-1 bg-white border border-slate-200 focus:border-blue-500 rounded-lg font-mono font-bold text-slate-900 outline-none"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-[11px] font-medium text-slate-700 max-w-[150px] truncate">
                        {row.symbolLabel}
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.circuitId || ''}
                          onChange={(e) =>
                            updateElectricalElement(row.id, { circuitId: e.target.value || null })
                          }
                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 max-w-[160px]"
                        >
                          <option value="">Sin asignar</option>
                          {project.circuits.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="text"
                          value={row.returnRef}
                          onChange={(e) =>
                            updateElectricalElement(row.id, { returnRef: e.target.value })
                          }
                          placeholder="a, b"
                          className="w-16 px-2 py-1 bg-white border border-slate-200 focus:border-blue-500 rounded-lg font-mono font-bold text-center text-slate-900 outline-none"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.placement}
                          onChange={(e) =>
                            updateElectricalElement(row.id, {
                              placement: e.target.value as ElementPlacement
                            })
                          }
                          className="px-1.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700"
                        >
                          {ELEMENT_PLACEMENT_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <input
                          type="number"
                          step="0.05"
                          value={row.heightZ}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (!Number.isNaN(v)) updateElectricalElement(row.id, { heightZ: v });
                          }}
                          className="w-16 px-2 py-1 bg-white border border-slate-200 rounded-lg font-mono font-bold text-right"
                        />
                      </td>
                      {boxTypes.length > 0 && (
                        <td className="py-1.5 px-2">
                          <select
                            value={row.boxTypeId}
                            onChange={(e) =>
                              updateElectricalElement(row.id, {
                                boxTypeId: e.target.value || undefined
                              })
                            }
                            className="px-1.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700 max-w-[140px]"
                          >
                            <option value="">Estándar</option>
                            {boxTypes.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      )}
                      <td className="py-1.5 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => focusEntity('electrical_element', row.id, row.levelId)}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                          title="Seleccionar en el plano"
                        >
                          <Crosshair size={13} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {/* 3. CAÑERÍAS */}
          {activeTab === 'conduits' && (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase bg-slate-50 sticky top-0">
                  {scope === 'all' && <th className="py-2 px-2">Nivel</th>}
                  <th className="py-2 px-2">Tramo</th>
                  <th className="py-2 px-2">Circuito</th>
                  <th className="py-2 px-2">Certeza</th>
                  <th className="py-2 px-2">Vía</th>
                  <th className="py-2 px-2">Material</th>
                  <th className="py-2 px-2">Ø (mm)</th>
                  <th className="py-2 px-2 text-right">Largo (m)</th>
                  <th className="py-2 px-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {conduitRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      Sin cañerías para mostrar.
                    </td>
                  </tr>
                ) : (
                  conduitRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      {scope === 'all' && (
                        <td className="py-1.5 px-2 text-[11px] text-slate-500 whitespace-nowrap">
                          {row.levelName}
                        </td>
                      )}
                      <td className="py-1.5 px-2 font-semibold text-slate-800 whitespace-nowrap">
                        {row.fromLabel} ➔ {row.toLabel}
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.circuitId || ''}
                          onChange={(e) => {
                            const cid = e.target.value || null;
                            updateConduit(row.id, {
                              circuitId: cid,
                              circuitIds: cid ? [cid] : []
                            });
                          }}
                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 max-w-[140px]"
                        >
                          <option value="">Sin asignar</option>
                          {project.circuits.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.verificationStatus}
                          onChange={(e) =>
                            updateConduit(row.id, {
                              verificationStatus: e.target.value as ConduitVerificationStatus
                            })
                          }
                          className="px-1.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700"
                        >
                          {CONDUIT_VERIFICATION_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.routingPlane}
                          onChange={(e) =>
                            updateConduit(row.id, {
                              routingPlane: e.target.value as ConduitRoutingPlane
                            })
                          }
                          className="px-1.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700"
                        >
                          {CONDUIT_ROUTING_PLANE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.material}
                          onChange={(e) =>
                            updateConduit(row.id, { material: e.target.value as ConduitMaterial })
                          }
                          className="px-1.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700 max-w-[140px]"
                        >
                          {CONDUIT_MATERIALS_CATALOG.map((mat) => (
                            <option key={mat.id} value={mat.id}>
                              {mat.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.diameterMM}
                          onChange={(e) =>
                            updateConduit(row.id, { diameterMM: parseFloat(e.target.value) })
                          }
                          className="px-1.5 py-1 bg-white border border-slate-200 rounded-lg font-mono text-[11px] font-bold"
                        >
                          {CONDUIT_QUICK_DIAMETERS.map((d) => (
                            <option key={d} value={d}>
                              Ø{d}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-700">
                        {row.effectiveLengthM.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => focusEntity('conduit', row.id, row.levelId)}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                          title="Seleccionar en el plano"
                        >
                          <Crosshair size={13} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {/* 4. CIRCUITOS Y TABLEROS */}
          {activeTab === 'circuits' && (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase bg-slate-50 sticky top-0">
                  <th className="py-2 px-2">Circuito</th>
                  <th className="py-2 px-2">Tablero</th>
                  <th className="py-2 px-2">Tipo</th>
                  <th className="py-2 px-2">Sección (mm²)</th>
                  <th className="py-2 px-2">Protección (A)</th>
                  <th className="py-2 px-2 text-right">Bocas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {circuitRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Sin circuitos para mostrar.
                    </td>
                  </tr>
                ) : (
                  circuitRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="py-1.5 px-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => updateCircuit(row.id, { name: e.target.value })}
                            className="w-full min-w-[140px] px-2 py-1 bg-white border border-slate-200 focus:border-blue-500 rounded-lg font-bold text-slate-900 outline-none"
                          />
                        </div>
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.panelId}
                          onChange={(e) => updateCircuit(row.id, { panelId: e.target.value })}
                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800"
                        >
                          {project.panels.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2 font-mono text-[11px] text-slate-600">{row.type}</td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.wireSectionBaseMM2}
                          onChange={(e) =>
                            updateCircuit(row.id, {
                              wireSectionBaseMM2: parseFloat(e.target.value)
                            })
                          }
                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg font-mono font-bold text-xs"
                        >
                          {CABLE_QUICK_SECTIONS.map((sec) => (
                            <option key={sec} value={sec}>
                              {sec} mm²
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2">
                        <select
                          value={row.breakerAmperageA}
                          onChange={(e) =>
                            updateCircuit(row.id, { breakerAmperageA: parseInt(e.target.value, 10) })
                          }
                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg font-mono font-bold text-xs"
                        >
                          {BREAKER_AMPS_OPTIONS.map((amp) => (
                            <option key={amp} value={amp}>
                              C{amp} ({amp}A)
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-700">
                        {row.assignedElementsCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
