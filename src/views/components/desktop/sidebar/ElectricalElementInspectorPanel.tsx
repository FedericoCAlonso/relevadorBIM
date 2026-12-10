/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SUBCOMPONENTE DE VISTA: ElectricalElementInspectorPanel.tsx
 * Responsabilidad Única (SRP):
 * Inspector contextual unificado de Boca Eléctrica (`ElectricalElement`)
 * organizado en 3 pestañas cortas (`General`, `Tránsito`, `Mediciones`) para
 * eliminar el scroll infinito y el salto innecesario a modales duplicados.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { memo, useState } from 'react';
import {
  SlidersHorizontal,
  GitBranch,
  Trash2,
  ArrowLeftRight,
  RotateCw,
  Crosshair,
  Plus
} from 'lucide-react';
import {
  CAD_SNAP_CONFIG,
  AEA_MOUNTING_HEIGHTS,
  ELEMENT_PLACEMENT_OPTIONS
} from '../../../../config';
import { useProjectStore } from '../../../../viewmodels/useProjectStore';
import { useElectricalViewModel } from '../../../../viewmodels/useElectricalViewModel';
import { useRelativeReferenceStore } from '../../../../viewmodels/useRelativeReferenceStore';
import type { ElectricalElement, ElementPlacement } from '../../../../models/electrical/ElectricalModel';
import { RETURN_EFFECT_PRESETS } from '../../../../models/electrical/electricalConductorDerivation';
import type { WallVertex } from '../../../../models/architecture/Wall';
import { flipWallMountedNodeSide } from '../../../../models/architecture/Wall';
import { getSymbolById } from '../../../../models/electrical/symbolsLib';
import { AeaSymbolIcon } from '../../electrical/AeaSymbolIcon';
import {
  InspectorShell,
  InspectorTabs,
  InspectorSection,
  NumericPresetField,
  SegmentedControl,
  type InspectorTabItem
} from '../../common/InspectorPrimitives';
import { FieldPhotoGallery } from '../../common/FieldPhotoGallery';
import { getFieldPhotosForTarget } from '../../../../models/surveying/FieldPhoto';

type ElementInspectorTab = 'general' | 'transito' | 'mediciones';

interface ElectricalElementInspectorPanelProps {
  selectedElectricalElement: ElectricalElement;
  verticesMap: Map<string, WallVertex>;
  onClose?: () => void;
}

export const ElectricalElementInspectorPanel: React.FC<ElectricalElementInspectorPanelProps> = memo(
  ({ selectedElectricalElement, verticesMap, onClose }) => {
    const { project, updateElectricalElement, deleteElectricalElement } = useProjectStore();
    const {
      catalogs,
      toggleElementPassingCircuit,
      addElementAttribute,
      updateElementAttribute,
      removeElementAttribute
    } = useElectricalViewModel();
    const [activeTab, setActiveTab] = useState<ElementInspectorTab>('general');

    const attributes = selectedElectricalElement.attributes || [];
    const passingIds = selectedElectricalElement.passingCircuitIds || [];
    const photoCount = getFieldPhotosForTarget(
      project.fieldPhotos,
      'electrical_element',
      selectedElectricalElement.id
    ).length;
    const isSocket =
      selectedElectricalElement.symbolId.includes('toma') ||
      selectedElectricalElement.symbolId.includes('enchufe');

    const tabs: readonly InspectorTabItem<ElementInspectorTab>[] = [
      { id: 'general', label: 'General' },
      { id: 'transito', label: 'Tránsito', badge: passingIds.length },
      { id: 'mediciones', label: 'Datos y Fotos', badge: attributes.length + photoCount }
    ];

    const handleFlipWallSide = () => {
      if (!selectedElectricalElement.wallId) return;
      const wall = project.walls.find((w) => w.id === selectedElectricalElement.wallId);
      if (!wall) return;
      const flipped = flipWallMountedNodeSide(selectedElectricalElement, wall, verticesMap);
      if (flipped) {
        updateElectricalElement(selectedElectricalElement.id, flipped);
      }
    };

    const handleToggleBoxOrientation = () => {
      const curOri = selectedElectricalElement.boxOrientation || 'vertical';
      const nextOri = curOri === 'vertical' ? 'horizontal' : 'vertical';
      updateElectricalElement(selectedElectricalElement.id, {
        boxOrientation: nextOri,
        boxRotationDeg: nextOri === 'horizontal' ? 90 : 0
      });
    };

    const heightPresets = AEA_MOUNTING_HEIGHTS.slice(0, 4).map((h) => h.heightM);
    const boxTypes = project.materialCatalog?.boxTypes || catalogs.boxTypes || [];

    return (
      <InspectorShell
        icon={<AeaSymbolIcon symbolId={selectedElectricalElement.symbolId} size={22} />}
        title={getSymbolById(selectedElectricalElement.symbolId)?.label || 'Boca Eléctrica'}
        subtitle={`(${selectedElectricalElement.x.toFixed(2)}, ${selectedElectricalElement.y.toFixed(2)}) m`}
        onClose={onClose}
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                useRelativeReferenceStore.getState().startForTarget({
                  type: 'electrical_element',
                  id: selectedElectricalElement.id
                })
              }
              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
              title="Ubicar boca desde referencia del plano"
            >
              <Crosshair size={13} />
            </button>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('open-element-edit-modal'))}
              className="p-1.5 text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
              title="Abrir ficha ampliada"
            >
              <SlidersHorizontal size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                deleteElectricalElement(selectedElectricalElement.id);
                onClose?.();
              }}
              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
              title="Eliminar boca"
            >
              <Trash2 size={13} />
            </button>
          </>
        }
        tabs={<InspectorTabs items={tabs} activeId={activeTab} onChange={setActiveTab} />}
      >
        {activeTab === 'general' && (
          <>
            <InspectorSection title="Circuito e Identificación">
              <div>
                <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
                  Circuito Asignado
                </label>
                <select
                  value={selectedElectricalElement.circuitId || ''}
                  onChange={(e) =>
                    updateElectricalElement(selectedElectricalElement.id, {
                      circuitId: e.target.value || null
                    })
                  }
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">— Sin circuito asignado —</option>
                  {project.circuits.map((circ) => (
                    <option key={circ.id} value={circ.id}>
                      {circ.name} ({circ.wireSectionBaseMM2} mm²)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
                    Rótulo
                  </label>
                  <input
                    type="text"
                    value={selectedElectricalElement.label || ''}
                    onChange={(e) =>
                      updateElectricalElement(selectedElectricalElement.id, { label: e.target.value })
                    }
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Ej: B1, TUG1"
                  />
                </div>

                {!isSocket && (
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
                      Efecto / Retorno
                    </label>
                    <input
                      type="text"
                      value={selectedElectricalElement.returnRef || ''}
                      onChange={(e) =>
                        updateElectricalElement(selectedElectricalElement.id, {
                          returnRef: e.target.value
                        })
                      }
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      placeholder="Ej: a, b"
                    />
                  </div>
                )}
              </div>

              {!isSocket && (
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-slate-500 mr-1">Efectos:</span>
                  {RETURN_EFFECT_PRESETS.map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      onClick={() =>
                        updateElectricalElement(selectedElectricalElement.id, {
                          returnRef:
                            selectedElectricalElement.returnRef === letter ? '' : letter
                        })
                      }
                      className={`flex-1 py-0.5 rounded-md font-mono text-[10px] font-bold uppercase border cursor-pointer ${
                        selectedElectricalElement.returnRef?.toLowerCase() === letter
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {letter}
                    </button>
                  ))}
                </div>
              )}
            </InspectorSection>

            <InspectorSection title="Montaje y Caja Física">
              <SegmentedControl
                label="Plano de Montaje"
                options={ELEMENT_PLACEMENT_OPTIONS.map((o) => ({
                  id: o.id as ElementPlacement,
                  label: o.label
                }))}
                value={selectedElectricalElement.placement}
                onChange={(placement) => {
                  const opt = ELEMENT_PLACEMENT_OPTIONS.find((o) => o.id === placement);
                  const defZ = opt?.defaultHeightZ ?? selectedElectricalElement.heightZ;
                  updateElectricalElement(selectedElectricalElement.id, {
                    placement,
                    heightZ:
                      selectedElectricalElement.heightZ === 2.7 ||
                      selectedElectricalElement.heightZ === 1.2 ||
                      selectedElectricalElement.heightZ === 0.05
                        ? defZ
                        : selectedElectricalElement.heightZ
                  });
                }}
              />

              <NumericPresetField
                label="Altura sobre piso (Z)"
                value={selectedElectricalElement.heightZ}
                min={0}
                max={6}
                presets={heightPresets}
                onChange={(heightZ) =>
                  updateElectricalElement(selectedElectricalElement.id, { heightZ })
                }
              />

              {boxTypes.length > 0 && (
                <div>
                  <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
                    Caja Física
                  </label>
                  <select
                    value={selectedElectricalElement.boxTypeId || ''}
                    onChange={(e) =>
                      updateElectricalElement(selectedElectricalElement.id, {
                        boxTypeId: e.target.value || undefined
                      })
                    }
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800"
                  >
                    <option value="">(Estándar según símbolo)</option>
                    {boxTypes.map((bt) => (
                      <option key={bt.id} value={bt.id}>
                        {bt.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Giro y cara de muro */}
              <div className="space-y-1.5 pt-1 border-t border-slate-200/80">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-600 uppercase">Orientación</span>
                  <span className="font-mono text-[11px] font-bold text-slate-800">
                    {Math.round(selectedElectricalElement.rotation || 0)}°
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {CAD_SNAP_CONFIG.DESKTOP_QUICK_ANGLES_DEG.map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => {
                        const cur = selectedElectricalElement.rotation || 0;
                        updateElectricalElement(selectedElectricalElement.id, {
                          rotation: (cur + delta + 360) % 360
                        });
                      }}
                      className="py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[10px] font-mono font-bold text-slate-700 cursor-pointer"
                    >
                      {delta > 0 ? `+${delta}°` : `${delta}°`}
                    </button>
                  ))}
                </div>

                {selectedElectricalElement.wallId && (
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={handleFlipWallSide}
                      className="flex items-center justify-center gap-1 py-1.5 px-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 cursor-pointer"
                    >
                      <ArrowLeftRight size={11} />
                      <span>Invertir Cara</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleBoxOrientation}
                      className="flex items-center justify-center gap-1 py-1.5 px-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 cursor-pointer"
                    >
                      <RotateCw size={11} />
                      <span>
                        {selectedElectricalElement.boxOrientation === 'horizontal'
                          ? 'Caja Horiz.'
                          : 'Caja Vert.'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </InspectorSection>

            <InspectorSection title="Estado de Relevamiento">
              <div className="grid grid-cols-3 gap-1">
                {catalogs.installationStates.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() =>
                      updateElectricalElement(selectedElectricalElement.id, { status: st.id })
                    }
                    className={`py-1.5 rounded-lg font-semibold text-[10px] border transition-all cursor-pointer ${
                      (selectedElectricalElement.status || 'proyectado') === st.id
                        ? `${st.color} text-white border-transparent shadow-2xs`
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </InspectorSection>
          </>
        )}

        {activeTab === 'transito' && (
          <>
            <InspectorSection
              title="Circuitos en Tránsito / Paso"
              badge={`${passingIds.length}`}
            >
              <p className="text-[10px] text-slate-500">
                Marcá los circuitos que atraviesan esta caja física sin alimentarla.
              </p>
              <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
                {project.circuits
                  .filter((c) => c.id !== selectedElectricalElement.circuitId)
                  .map((c) => {
                    const checked = passingIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`flex items-center justify-between p-1.5 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                          checked
                            ? 'bg-blue-50 border-blue-300 text-blue-950 font-bold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              toggleElementPassingCircuit(selectedElectricalElement.id, c.id)
                            }
                            className="rounded text-blue-600"
                          />
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: c.color }}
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

        {activeTab === 'mediciones' && (
          <>
            <InspectorSection
              title="Mediciones y Datos de Campo"
              badge={`${attributes.length}`}
            >
              <div className="flex flex-wrap gap-1">
                {catalogs.suggestedMetadataKeys.slice(0, 8).map((sugKey) => (
                  <button
                    key={sugKey}
                    type="button"
                    onClick={() => addElementAttribute(selectedElectricalElement.id, sugKey, '')}
                    className="px-2 py-0.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 rounded-md text-[10px] font-medium cursor-pointer"
                  >
                    +{sugKey}
                  </button>
                ))}
              </div>

              {attributes.length === 0 ? (
                <p className="text-[11px] text-slate-400 text-center py-2">
                  Tocá una clave sugerida o agregá una medición libre.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                  {attributes.map((attr, idx) => (
                    <div key={idx} className="flex items-center gap-1">
                      <input
                        type="text"
                        placeholder="Clave"
                        value={attr.key}
                        onChange={(e) =>
                          updateElementAttribute(selectedElectricalElement.id, idx, {
                            key: e.target.value
                          })
                        }
                        className="w-24 px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-semibold text-slate-800"
                      />
                      <input
                        type="text"
                        placeholder="Valor"
                        value={attr.value}
                        onChange={(e) =>
                          updateElementAttribute(selectedElectricalElement.id, idx, {
                            value: e.target.value
                          })
                        }
                        className="flex-1 min-w-0 px-2 py-1 bg-white border border-slate-300 rounded-lg text-[11px] font-mono text-slate-800"
                      />
                      <button
                        type="button"
                        onClick={() => removeElementAttribute(selectedElectricalElement.id, idx)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                        title="Quitar"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => addElementAttribute(selectedElectricalElement.id)}
                className="w-full py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus size={12} />
                <span>Agregar Medición Libre</span>
              </button>
            </InspectorSection>

            <InspectorSection
              title="Evidencia Fotográfica"
              badge={photoCount > 0 ? `${photoCount}` : undefined}
            >
              <FieldPhotoGallery
                targetType="electrical_element"
                targetId={selectedElectricalElement.id}
                levelId={selectedElectricalElement.levelId}
              />
            </InspectorSection>

            <InspectorSection title="Notas de Relevamiento">
              <textarea
                rows={2}
                value={selectedElectricalElement.notes || ''}
                onChange={(e) =>
                  updateElectricalElement(selectedElectricalElement.id, { notes: e.target.value })
                }
                placeholder="Observaciones físicas de la caja o instalación..."
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </InspectorSection>
          </>
        )}
      </InspectorShell>
    );
  }
);
ElectricalElementInspectorPanel.displayName = 'ElectricalElementInspectorPanel';
