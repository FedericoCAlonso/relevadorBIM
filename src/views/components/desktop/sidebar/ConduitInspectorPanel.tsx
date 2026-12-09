/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SUBCOMPONENTE DE VISTA: ConduitInspectorPanel.tsx
 * Responsabilidad Única (SRP):
 * Inspector contextual unificado de Cañería (`Conduit`) organizado en
 * 3 pestañas cortas (`Recorrido`, `Caño y Cables`, `Circuitos`), evitando
 * scroll infinito y manteniendo una estética neutra y consistente.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { memo, useState } from 'react';
import {
  Cable,
  SlidersHorizontal,
  GitBranch,
  Trash2,
  Compass,
  Info,
  Check,
  Plus
} from 'lucide-react';
import {
  CONDUIT_QUICK_DIAMETERS,
  CONDUIT_MATERIALS_CATALOG,
  CONDUCTOR_ROLE_OPTIONS,
  CABLE_QUICK_SECTIONS,
  CONDUIT_ROUTING_PLANE_OPTIONS,
  DEFAULT_CIRCUIT_COLOR,
  DEFAULT_RETURN_CONDUCTOR_SPEC
} from '../../../../config';
import { useProjectStore } from '../../../../viewmodels/useProjectStore';
import { useElectricalViewModel } from '../../../../viewmodels/useElectricalViewModel';
import type {
  Conduit,
  ConduitMaterial,
  ConduitRoutingPlane,
  ConductorRole
} from '../../../../models/electrical/ElectricalModel';
import {
  InspectorShell,
  InspectorTabs,
  InspectorSection,
  SegmentedControl,
  type InspectorTabItem
} from '../../common/InspectorPrimitives';

type ConduitInspectorTab = 'recorrido' | 'cables' | 'circuitos';

interface ConduitInspectorPanelProps {
  selectedConduit: Conduit;
  editingConduitRouteId?: string | null;
  onStartEditingConduitRoute?: (conduitId: string) => void;
  onFinishEditingConduitRoute?: () => void;
  onStartRedesigningConduitRoute?: (conduitId: string) => void;
  onUndoEditingConduitWaypoint?: () => void;
  onClose?: () => void;
}

export const ConduitInspectorPanel: React.FC<ConduitInspectorPanelProps> = memo(
  ({
    selectedConduit,
    editingConduitRouteId,
    onStartEditingConduitRoute,
    onFinishEditingConduitRoute,
    onStartRedesigningConduitRoute,
    onUndoEditingConduitWaypoint,
    onClose
  }) => {
    const { project, updateConduit, deleteConduit } = useProjectStore();
    const {
      conduitBreakdown,
      conduitOccupancy,
      conduitFromElement,
      conduitToElement,
      conduitRouteStats,
      catalogs,
      setConduitVerificationStatus,
      autoRouteConduitWithAStar
    } = useElectricalViewModel();
    const [activeTab, setActiveTab] = useState<ConduitInspectorTab>('recorrido');

    const elFrom = conduitFromElement;
    const elTo = conduitToElement;
    const fromLabel = elFrom
      ? 'label' in elFrom
        ? elFrom.label
        : 'name' in elFrom
        ? elFrom.name
        : 'Boca 1'
      : 'Boca 1';
    const toLabel = elTo
      ? 'label' in elTo
        ? elTo.label
        : 'name' in elTo
        ? elTo.name
        : 'Boca 2'
      : 'Boca 2';
    const autoLengthM = conduitBreakdown?.totalLengthM ?? 0;
    const effectiveLengthM = selectedConduit.manualLengthM || autoLengthM;
    const occupancy = conduitOccupancy;

    const conduitCircuitIds =
      selectedConduit.circuitIds !== undefined
        ? selectedConduit.circuitIds
        : selectedConduit.circuitId
        ? [selectedConduit.circuitId]
        : [];

    const tabs: readonly InspectorTabItem<ConduitInspectorTab>[] = [
      { id: 'recorrido', label: 'Recorrido' },
      { id: 'cables', label: 'Caño y Cables', badge: selectedConduit.conductors.length },
      { id: 'circuitos', label: 'Circuitos', badge: conduitCircuitIds.length }
    ];

    return (
      <InspectorShell
        icon={<Cable size={15} className="text-amber-600" />}
        title={`${fromLabel} ➔ ${toLabel}`}
        subtitle={`Ø${selectedConduit.diameterMM} mm · ${effectiveLengthM.toFixed(2)} m ${
          selectedConduit.manualLengthM ? '(Manual)' : '(3D)'
        }`}
        onClose={onClose}
        actions={
          <>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-conduit-edit-modal'))}
              className="p-1.5 text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
              title="Abrir configuración ampliada"
            >
              <SlidersHorizontal size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                deleteConduit(selectedConduit.id);
                onClose?.();
              }}
              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
              title="Eliminar tramo de cañería"
            >
              <Trash2 size={13} />
            </button>
          </>
        }
        tabs={<InspectorTabs items={tabs} activeId={activeTab} onChange={setActiveTab} />}
      >
        {activeTab === 'recorrido' && (
          <>
            <InspectorSection
              title="Certeza del Recorrido"
              badge={selectedConduit.verificationStatus === 'presumed' ? 'Presunto' : 'Verificado'}
            >
              <div className="grid grid-cols-2 gap-1.5">
                {catalogs.conduitVerificationOptions.map((opt) => {
                  const active = (selectedConduit.verificationStatus ?? 'verified') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setConduitVerificationStatus(selectedConduit.id, opt.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        active
                          ? opt.id === 'presumed'
                            ? 'bg-violet-600 text-white border-violet-700'
                            : 'bg-emerald-600 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {selectedConduit.verificationStatus === 'presumed' && (
                <button
                  type="button"
                  onClick={() => setConduitVerificationStatus(selectedConduit.id, 'verified')}
                  className="w-full py-1.5 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Check size={12} />
                  <span>Confirmar tramo como real</span>
                </button>
              )}
            </InspectorSection>

            <InspectorSection title="Vía de Tendido y Longitud">
              <SegmentedControl
                columns={2}
                options={CONDUIT_ROUTING_PLANE_OPTIONS.map((o) => ({
                  id: o.id as ConduitRoutingPlane,
                  label: o.label
                }))}
                value={selectedConduit.routingPlane || 'wall'}
                onChange={(routingPlane) => updateConduit(selectedConduit.id, { routingPlane })}
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[10px] font-bold text-slate-600 uppercase">
                  Longitud manual (m)
                </span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder={autoLengthM.toFixed(2)}
                    value={selectedConduit.manualLengthM ?? ''}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      updateConduit(selectedConduit.id, {
                        manualLengthM: !Number.isNaN(val) && val > 0 ? val : undefined
                      });
                    }}
                    className="w-20 px-2 py-1 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs text-right text-slate-900"
                  />
                  {selectedConduit.manualLengthM && (
                    <button
                      type="button"
                      onClick={() => updateConduit(selectedConduit.id, { manualLengthM: undefined })}
                      className="text-[10px] text-blue-600 hover:underline font-semibold cursor-pointer"
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>
            </InspectorSection>

            <InspectorSection title="Trazado en Planta">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateConduit(selectedConduit.id, {
                      routingMode: 'schematic_arc',
                      waypoints: undefined
                    })
                  }
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    selectedConduit.routingMode !== 'orthogonal'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  ⌒ Arco AEA
                </button>
                <button
                  type="button"
                  onClick={() => updateConduit(selectedConduit.id, { routingMode: 'orthogonal' })}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    selectedConduit.routingMode === 'orthogonal'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  90° Ortogonal
                </button>
              </div>

              {selectedConduit.routingMode !== 'schematic_arc' && (
                <div className="space-y-1.5 pt-1">
                  {editingConduitRouteId === selectedConduit.id ? (
                    <div className="space-y-1.5 p-2 bg-amber-50 border border-amber-200 rounded-lg">
                      <p className="text-[10px] text-amber-900 font-medium">
                        Tocá el plano para agregar quiebres o arrastrá los vértices P1, P2.
                      </p>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={onUndoEditingConduitWaypoint}
                          disabled={!selectedConduit.waypoints?.length}
                          className="flex-1 py-1 bg-white border border-slate-300 rounded-lg text-[10px] font-bold text-slate-700 disabled:opacity-40 cursor-pointer"
                        >
                          ↶ Deshacer
                        </button>
                        <button
                          type="button"
                          onClick={onFinishEditingConduitRoute}
                          className="flex-1 py-1 bg-emerald-600 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                        >
                          ✓ Finalizar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => onStartEditingConduitRoute?.(selectedConduit.id)}
                        className="py-1.5 px-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 cursor-pointer"
                      >
                        Quiebres ({selectedConduit.waypoints?.length || 0})
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartRedesigningConduitRoute?.(selectedConduit.id)}
                        className="py-1.5 px-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 cursor-pointer"
                      >
                        Rediseñar
                      </button>
                      <button
                        type="button"
                        onClick={() => autoRouteConduitWithAStar(selectedConduit.id)}
                        className="py-1.5 px-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Compass size={11} />
                        <span>Auto A*</span>
                      </button>
                    </div>
                  )}

                  {selectedConduit.waypoints && selectedConduit.waypoints.length > 0 && (
                    <button
                      type="button"
                      onClick={() => updateConduit(selectedConduit.id, { waypoints: undefined })}
                      className="w-full py-1 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      Restablecer trazo directo
                    </button>
                  )}

                  {conduitRouteStats && (
                    <div className="p-2 bg-white border border-slate-200 rounded-lg text-[10px] space-y-1">
                      <div className="flex justify-between font-semibold text-slate-700">
                        <span>Curvas a 90°:</span>
                        <span className="font-mono">{conduitRouteStats.turnsCount}</span>
                      </div>
                      {conduitRouteStats.junctionBoxes.length > 0 && (
                        <div className="text-[10px] text-slate-600 flex items-center gap-1 pt-0.5 border-t border-slate-100">
                          <Info size={11} className="text-blue-600 shrink-0" />
                          <span>
                            {conduitRouteStats.junctionBoxes.length} caja(s) de paso sugerida(s)
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </InspectorSection>
          </>
        )}

        {activeTab === 'cables' && (
          <>
            <InspectorSection title="Canalización" badge={`Ø${selectedConduit.diameterMM} mm`}>
              <select
                value={selectedConduit.material || 'hierro_semipesado_rs'}
                onChange={(e) =>
                  updateConduit(selectedConduit.id, {
                    material: e.target.value as ConduitMaterial
                  })
                }
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
              >
                {CONDUIT_MATERIALS_CATALOG.map((mat) => (
                  <option key={mat.id} value={mat.id}>
                    {mat.label}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-4 gap-1">
                {CONDUIT_QUICK_DIAMETERS.map((diam) => (
                  <button
                    key={diam}
                    type="button"
                    onClick={() => updateConduit(selectedConduit.id, { diameterMM: diam })}
                    className={`py-1 rounded-lg font-mono text-[11px] font-bold border cursor-pointer ${
                      selectedConduit.diameterMM === diam
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Ø{diam}
                  </button>
                ))}
              </div>

              {occupancy && (
                <div className="pt-1 space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-slate-600">
                    <span className="font-semibold">Ocupación interior:</span>
                    <span className="font-mono font-bold text-slate-800">
                      {occupancy.occupancyPercent}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{ width: `${Math.min(100, occupancy.occupancyPercent)}%` }}
                    />
                  </div>
                </div>
              )}
            </InspectorSection>

            <InspectorSection
              title="Conductores"
              badge={`${selectedConduit.conductors.length}`}
            >
              <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
                {selectedConduit.conductors.map((cond, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-1 p-1.5 bg-white border border-slate-200 rounded-lg text-[11px]"
                  >
                    <select
                      value={cond.role}
                      onChange={(e) => {
                        const next = selectedConduit.conductors.map((item, i) =>
                          i === idx ? { ...item, role: e.target.value as ConductorRole } : item
                        );
                        updateConduit(selectedConduit.id, { conductors: next });
                      }}
                      className="px-1 py-0.5 bg-slate-50 border border-slate-200 rounded text-[10px] font-semibold"
                    >
                      {CONDUCTOR_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={cond.sectionMM2}
                      onChange={(e) => {
                        const next = selectedConduit.conductors.map((item, i) =>
                          i === idx ? { ...item, sectionMM2: parseFloat(e.target.value) } : item
                        );
                        updateConduit(selectedConduit.id, { conductors: next });
                      }}
                      className="px-1 py-0.5 bg-slate-50 border border-slate-200 rounded text-[10px] font-mono font-bold"
                    >
                      {CABLE_QUICK_SECTIONS.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec} mm²
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={cond.reference || ''}
                      onChange={(e) => {
                        const next = selectedConduit.conductors.map((item, i) =>
                          i === idx ? { ...item, reference: e.target.value } : item
                        );
                        updateConduit(selectedConduit.id, { conductors: next });
                      }}
                      placeholder="Ref"
                      className="w-12 px-1 py-0.5 bg-slate-50 border border-slate-200 rounded text-[10px] font-mono"
                    />

                    <button
                      type="button"
                      onClick={() =>
                        updateConduit(selectedConduit.id, {
                          conductors: selectedConduit.conductors.filter((_, i) => i !== idx)
                        })
                      }
                      className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer ml-auto"
                      title="Eliminar conductor"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  updateConduit(selectedConduit.id, {
                    conductors: [...selectedConduit.conductors, { ...DEFAULT_RETURN_CONDUCTOR_SPEC }]
                  })
                }
                className="w-full py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus size={12} />
                <span>Añadir Retorno / Conductor</span>
              </button>
            </InspectorSection>
          </>
        )}

        {activeTab === 'circuitos' && (
          <>
            <InspectorSection
              title="Circuitos en este Tramo"
              badge={`${conduitCircuitIds.length}`}
            >
              <div className="space-y-1 max-h-60 overflow-y-auto pr-0.5">
                {project.circuits.map((c) => {
                  const isIncluded = conduitCircuitIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex items-center justify-between p-1.5 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                        isIncluded
                          ? 'bg-blue-50 border-blue-300 text-blue-950 font-bold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <input
                          type="checkbox"
                          checked={isIncluded}
                          onChange={(e) => {
                            const newIds = e.target.checked
                              ? Array.from(new Set([...conduitCircuitIds, c.id]))
                              : conduitCircuitIds.filter((id) => id !== c.id);
                            updateConduit(selectedConduit.id, {
                              circuitIds: newIds,
                              circuitId: newIds[0] || null
                            });
                          }}
                          className="rounded text-blue-600"
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: c.color || DEFAULT_CIRCUIT_COLOR }}
                        />
                        <span className="truncate">{c.name}</span>
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {c.wireSectionBaseMM2}mm²
                      </span>
                    </label>
                  );
                })}
              </div>
            </InspectorSection>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-branch-edit-modal'))}
              className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <GitBranch size={13} />
              <span>Editar Rama Interconectada</span>
            </button>
          </>
        )}
      </InspectorShell>
    );
  }
);
ConduitInspectorPanel.displayName = 'ConduitInspectorPanel';
