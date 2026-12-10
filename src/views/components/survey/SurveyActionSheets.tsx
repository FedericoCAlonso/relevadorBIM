/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: SurveyActionSheets.tsx
 * Diálogos y Menús Contextuales de Paredes, Empalmes en T y Aberturas.
 * Opera mediante referencias a esquinas físicas de los muros.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState, useEffect } from 'react';
import {
  ARCHITECTURAL_WALL_CONFIG,
  ARCHITECTURAL_OPENING_CONFIG,
  OPENING_TYPE_OPTIONS
} from '../../../config';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import { getWallLength } from '../../../models/architecture/Wall';
import type { OpeningType, OpeningSwing } from '../../../models/architecture/Opening';
import {
  X,
  DoorOpen,
  ArrowLeftRight,
  ArrowUpDown
} from 'lucide-react';
import {
  WallInspectorPanel,
  type WallInspectorTab
} from '../desktop/sidebar/WallInspectorPanel';

interface SurveyActionSheetsProps {
  showTeeModal: boolean;
  onCloseTeeModal: () => void;
  showOpeningModal: boolean;
  onCloseOpeningModal: () => void;
}

export const SurveyActionSheets: React.FC<SurveyActionSheetsProps> = ({
  showTeeModal,
  onCloseTeeModal,
  showOpeningModal,
  onCloseOpeningModal
}) => {
  const {
    project,
    selectedEntity,
    setSelectedEntity,
    addBranchWallFromOffset,
    addOpeningReferenced,
    updateWall,
    updateWallLength,
    rotateWall,
    invertWallDirection,
    deleteWall,
    selectedWallAnchorMode,
    setSelectedWallAnchorMode,
    setActiveAnchorVertexId,
    toggleVertexPin,
    detachWallEndpoint,
    chamferCornerVertex,
    curveWallBySagitta,
    updateOpening,
    deleteOpening
  } = useProjectStore();

  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));

  // Entidad actualmente seleccionada
  const selectedWall = selectedEntity?.type === 'wall' ? project.walls.find((w) => w.id === selectedEntity.id) : null;
  const selectedOpening =
    selectedEntity?.type === 'opening' ? project.openings.find((o) => o.id === selectedEntity.id) : null;

  const [isEditingOpeningMobile, setIsEditingOpeningMobile] = useState(false);
  const [isEditingWallMobile, setIsEditingWallMobile] = useState(false);
  const [wallMobileTab, setWallMobileTab] = useState<WallInspectorTab>('general');

  // Formulario de Empalme en T
  const [teeOffset, setTeeOffset] = useState(ARCHITECTURAL_WALL_CONFIG.TEE_DEFAULT_OFFSET_M.toFixed(2));
  const [teeLength, setTeeLength] = useState(ARCHITECTURAL_WALL_CONFIG.TEE_DEFAULT_LENGTH_M.toFixed(2));
  const [teeSide, setTeeSide] = useState<'left' | 'right'>('left');
  const [teeRefVertex, setTeeRefVertex] = useState<string>('');

  // Formulario de Abertura
  const [openingType, setOpeningType] = useState<OpeningType>('door');
  const [openingWidth, setOpeningWidth] = useState(ARCHITECTURAL_OPENING_CONFIG.DOOR_DEFAULT_WIDTH_M.toFixed(2));
  const [openingOffset, setOpeningOffset] = useState(ARCHITECTURAL_OPENING_CONFIG.DEFAULT_OFFSET_M.toFixed(2));

  useEffect(() => {
    const handleOpeningEvent = (e: any) => {
      const type = e.detail?.type;
      if (type) {
        setOpeningType(type);
        if (type === 'door') setOpeningWidth(ARCHITECTURAL_OPENING_CONFIG.DOOR_DEFAULT_WIDTH_M.toFixed(2));
        else if (type === 'window') setOpeningWidth(ARCHITECTURAL_OPENING_CONFIG.WINDOW_DEFAULT_WIDTH_M.toFixed(2));
        else if (type === 'passage') setOpeningWidth(ARCHITECTURAL_OPENING_CONFIG.PASSAGE_DEFAULT_WIDTH_M.toFixed(2));
      }
    };
    const handleTeeEvent = (e: any) => {
      if (e.detail?.refVertexId) setTeeRefVertex(e.detail.refVertexId);
    };
    const handleOpenWallEdit = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: WallInspectorTab }>).detail;
      setWallMobileTab(detail?.tab || 'general');
      setIsEditingWallMobile(true);
    };
    const handleOpenOpeningEdit = () => setIsEditingOpeningMobile(true);

    window.addEventListener('open-opening-modal', handleOpeningEvent);
    window.addEventListener('open-tee-modal', handleTeeEvent);
    window.addEventListener('open-wall-edit-modal', handleOpenWallEdit);
    window.addEventListener('open-opening-edit-modal', handleOpenOpeningEdit);

    return () => {
      window.removeEventListener('open-opening-modal', handleOpeningEvent);
      window.removeEventListener('open-tee-modal', handleTeeEvent);
      window.removeEventListener('open-wall-edit-modal', handleOpenWallEdit);
      window.removeEventListener('open-opening-edit-modal', handleOpenOpeningEdit);
    };
  }, []);

  const handleConfirmTee = () => {
    if (!selectedWall) return;
    const refVId = teeRefVertex || selectedWall.startVertexId;
    addBranchWallFromOffset({
      hostWallId: selectedWall.id,
      referenceVertexId: refVId,
      offsetM: parseFloat(teeOffset) || 0,
      branchLengthM: parseFloat(teeLength) || 0,
      side: teeSide
    });
    onCloseTeeModal();
    setSelectedEntity(null);
  };

  const handleConfirmOpening = () => {
    if (!selectedWall) return;
    addOpeningReferenced({
      hostWallId: selectedWall.id,
      referenceVertexId: selectedWall.startVertexId,
      offsetToJambM: parseFloat(openingOffset) || 0,
      widthM: parseFloat(openingWidth) || 0,
      type: openingType
    });
    onCloseOpeningModal();
    setSelectedEntity(null);
  };

  return (
    <>
      {/* ─── MODAL DE EDICIÓN COMPLETA DE MURO (MÓVIL, UNIFICADO CON WALLINSPECTORPANEL) ─── */}
      {isEditingWallMobile && selectedWall && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Modificar Pared"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsEditingWallMobile(false);
          }}
          className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-in fade-in"
        >
          <div className="bg-slate-50 rounded-t-3xl sm:rounded-2xl p-3 max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 animate-in slide-in-from-bottom sm:zoom-in-95">
            <WallInspectorPanel
              key={`${selectedWall.id}-${wallMobileTab}`}
              selectedWall={selectedWall}
              initialTab={wallMobileTab}
              allWalls={project.walls}
              verticesMap={verticesMap}
              allOpenings={project.openings}
              selectedWallAnchorMode={selectedWallAnchorMode}
              onUpdateWall={updateWall}
              onUpdateWallLength={updateWallLength}
              onRotateWall={rotateWall}
              onInvertWallDirection={invertWallDirection}
              onDeleteWall={(wallId) => {
                deleteWall(wallId);
                setIsEditingWallMobile(false);
                setSelectedEntity(null);
              }}
              onSetWallAnchorMode={setSelectedWallAnchorMode}
              onSetActiveAnchorVertexId={(vid) => {
                setActiveAnchorVertexId(vid);
                setIsEditingWallMobile(false);
              }}
              onToggleVertexPin={toggleVertexPin}
              onDetachWallEndpoint={detachWallEndpoint}
              onAddOpeningReferenced={addOpeningReferenced}
              onDeleteOpening={deleteOpening}
              onAddBranchWallFromOffset={addBranchWallFromOffset}
              onChamferCornerVertex={(vertexId, distM) => {
                const id = chamferCornerVertex(vertexId, distM);
                if (id) setIsEditingWallMobile(false);
                return id;
              }}
              onCurveWallBySagitta={(wallId, sagittaM, segments) => {
                const ids = curveWallBySagitta(wallId, sagittaM, segments);
                if (ids.length > 0) setIsEditingWallMobile(false);
                return ids;
              }}
              onClose={() => setIsEditingWallMobile(false)}
            />
          </div>
        </div>
      )}

      {/* ─── MODAL DE EDICIÓN COMPLETA DE ABERTURA (MÓVIL) ─── */}
      {isEditingOpeningMobile && selectedOpening && (() => {
        const hostWall = project.walls.find((w) => w.id === selectedOpening.wallId);
        const hostWallLength = hostWall ? getWallLength(hostWall, verticesMap) : 10;
        const maxDist = Math.max(0, hostWallLength - selectedOpening.width);


        const handleAdjustWidth = (newW: number) => {
          const clampedW = Math.max(
            0.40,
            Math.min(hostWallLength - selectedOpening.distanceAlongWall, newW)
          );
          updateOpening(selectedOpening.id, { width: Number(clampedW.toFixed(2)) });
        };

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Gestionar Abertura"
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsEditingOpeningMobile(false);
            }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-in fade-in"
          >
            <div className="bg-white rounded-t-3xl sm:rounded-2xl p-5 max-w-sm w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 space-y-3.5 animate-in slide-in-from-bottom sm:zoom-in-95">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-amber-100 rounded-lg text-amber-800">
                    <DoorOpen size={16} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Gestionar {selectedOpening.type === 'door' ? 'Puerta' : selectedOpening.type === 'window' ? 'Ventana' : 'Vano'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingOpeningMobile(false)}
                  aria-label="Cerrar gestión de abertura"
                  className="p-2 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Tipo */}
              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">TIPO DE ABERTURA</label>
                <div className="grid grid-cols-3 gap-1">
                  {OPENING_TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const updates: Partial<typeof selectedOpening> = { type: opt.id };
                        if (opt.id === 'window' && (!selectedOpening.sill || selectedOpening.sill === 0)) {
                          updates.sill = ARCHITECTURAL_OPENING_CONFIG.WINDOW_DEFAULT_SILL_M;
                        }
                        updateOpening(selectedOpening.id, updates);
                      }}
                      className={`py-1.5 rounded-lg font-semibold text-xs border transition-all ${
                        selectedOpening.type === opt.id
                          ? 'bg-amber-600 border-amber-700 text-white shadow-sm'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ancho */}
              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">ANCHO DEL VANO</label>
                <div className="flex items-center gap-1.5">
                  <div className="relative w-24">
                    <input
                      type="number"
                      step="0.05"
                      min="0.40"
                      max={hostWallLength}
                      value={selectedOpening.width}
                      onChange={(e) => handleAdjustWidth(parseFloat(e.target.value) || ARCHITECTURAL_OPENING_CONFIG.DOOR_DEFAULT_WIDTH_M)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900 focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none pr-6"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400 pointer-events-none">
                      m
                    </span>
                  </div>
                  <div className="flex-1 grid grid-cols-4 gap-1">
                    {ARCHITECTURAL_OPENING_CONFIG.WIDTH_PRESETS.slice(0, 4).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => handleAdjustWidth(w)}
                        className={`py-1.5 rounded-lg text-xs font-mono border transition-all ${
                          Math.abs(selectedOpening.width - w) < 0.01
                            ? 'bg-amber-600 text-white border-amber-600 font-bold'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {w.toFixed(2)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Distancia a esquina */}
              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">DISTANCIA A ESQUINA</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max={maxDist}
                    value={selectedOpening.distanceAlongWall}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val)) {
                        updateOpening(selectedOpening.id, {
                          distanceAlongWall: Math.max(0, Math.min(maxDist, val))
                        });
                      }
                    }}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-xs text-slate-900 focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none pr-8"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400 pointer-events-none">
                    m
                  </span>
                </div>
              </div>

              {/* Sentido de giro (Puerta) */}
              {selectedOpening.type === 'door' && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 block">SENTIDO DE APERTURA</label>
                  <div className="grid grid-cols-2 gap-2">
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
                      className="flex items-center justify-center gap-1 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-semibold text-slate-800"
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
                      className="flex items-center justify-center gap-1 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-semibold text-slate-800"
                    >
                      <ArrowUpDown size={13} />
                      <span>Invertir Sentido</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Botones de acción */}
              <div className="flex gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    deleteOpening(selectedOpening.id);
                    setIsEditingOpeningMobile(false);
                    setSelectedEntity(null);
                  }}
                  className="px-3 py-2 bg-red-50 text-red-700 hover:bg-red-100 rounded-xl text-xs font-bold transition-colors"
                >
                  Eliminar
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingOpeningMobile(false)}
                  className="flex-1 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-xl text-xs font-bold transition-colors"
                >
                  Listo
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── MODAL: EMPALME EN T ─── */}
      {showTeeModal && selectedWall && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-800 mb-1">Empalme de Muro en T</h3>
            <p className="text-[11px] text-slate-500 mb-3">
              Nace una nueva pared perpendicular medida a partir de una esquina del muro actual.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Distancia desde la esquina (m)</label>
                <input
                  type="number"
                  step="0.1"
                  value={teeOffset}
                  onChange={(e) => setTeeOffset(e.target.value)}
                  className="w-full px-3 py-1.5 border rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Largo de la nueva pared (m)</label>
                <input
                  type="number"
                  step="0.1"
                  value={teeLength}
                  onChange={(e) => setTeeLength(e.target.value)}
                  className="w-full px-3 py-1.5 border rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Lado de bifurcación</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setTeeSide('left')}
                    className={`flex-1 py-1.5 border rounded-lg text-xs font-medium ${
                      teeSide === 'left' ? 'bg-emerald-50 border-emerald-500 text-emerald-700' : 'bg-slate-50'
                    }`}
                  >
                    Lado Izquierdo
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeeSide('right')}
                    className={`flex-1 py-1.5 border rounded-lg text-xs font-medium ${
                      teeSide === 'right' ? 'bg-emerald-50 border-emerald-500 text-emerald-700' : 'bg-slate-50'
                    }`}
                  >
                    Lado Derecho
                  </button>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={onCloseTeeModal}
                className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmTee}
                className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-sm"
              >
                Crear Empalme
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: INSERTAR ABERTURA ─── */}
      {showOpeningModal && selectedWall && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-800 mb-3">Insertar Abertura</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tipo de Abertura</label>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setOpeningType('door');
                      setOpeningWidth('0.80');
                    }}
                    className={`flex-1 py-1.5 rounded-lg border font-semibold ${
                      openingType === 'door' ? 'bg-blue-600 text-white' : 'bg-slate-50 text-slate-600'
                    }`}
                  >
                    Puerta
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpeningType('window');
                      setOpeningWidth('1.20');
                    }}
                    className={`flex-1 py-1.5 rounded-lg border font-semibold ${
                      openingType === 'window' ? 'bg-blue-600 text-white' : 'bg-slate-50 text-slate-600'
                    }`}
                  >
                    Ventana
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpeningType('passage');
                      setOpeningWidth('0.90');
                    }}
                    className={`flex-1 py-1.5 rounded-lg border font-semibold ${
                      openingType === 'passage' ? 'bg-blue-600 text-white' : 'bg-slate-50 text-slate-600'
                    }`}
                  >
                    Vano
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ancho (m)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={openingWidth}
                    onChange={(e) => setOpeningWidth(e.target.value)}
                    className="w-full px-2.5 py-1.5 border rounded-lg font-mono font-bold"
                  />
                  <div className="flex gap-1 mt-1">
                    {ARCHITECTURAL_OPENING_CONFIG.WIDTH_PRESETS.slice(0, 4).map((w) => {
                      const wStr = w.toFixed(2);
                      return (
                        <button
                          key={wStr}
                          type="button"
                          onClick={() => setOpeningWidth(wStr)}
                          className={`flex-1 py-0.5 rounded text-[10px] font-mono border ${
                            openingWidth === wStr ? 'bg-blue-100 text-blue-800 font-bold' : 'bg-slate-50'
                          }`}
                        >
                          {wStr}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Distancia a esquina (m)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={openingOffset}
                    onChange={(e) => setOpeningOffset(e.target.value)}
                    className="w-full px-2.5 py-1.5 border rounded-lg font-mono font-bold"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={onCloseOpeningModal}
                className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmOpening}
                className="px-4 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-sm"
              >
                Insertar Abertura
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
