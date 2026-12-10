/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SUBCOMPONENTE DE VISTA: WallInspectorPanel.tsx
 * Responsabilidad Única (SRP):
 * Inspector contextual de Muro (`Wall`) organizado en 3 pestañas cortas:
 *   - `General`: alzado 2D, longitud, anclaje, espesor, cerramiento, nodos
 *   - `Aberturas`: inserción y listado de puertas/ventanas/vanos
 *   - `Geometría`: giro/sentido, empalme en T, chaflán de esquina y curvatura
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState } from 'react';
import {
  Ruler,
  Trash2,
  Eye,
  RotateCcw,
  RotateCw,
  ArrowLeftRight,
  MapPin,
  DoorOpen,
  Crosshair,
  Lock,
  Unlock,
  Scissors
} from 'lucide-react';
import {
  ARCHITECTURAL_WALL_CONFIG,
  ARCHITECTURAL_OPENING_CONFIG,
  WALL_TYPE_OPTIONS,
  WALL_JUSTIFICATION_OPTIONS,
  OPENING_TYPE_OPTIONS,
  DOOR_QUADRANT_SWING_OPTIONS
} from '../../../../config';
import type { Wall, WallVertex, WallJustification } from '../../../../models/architecture/Wall';
import { getWallLength } from '../../../../models/architecture/Wall';
import {
  CHAMFER_SIZE_PRESETS_M,
  WALL_CURVE_SAGITTA_PRESETS_M,
  WALL_CURVE_SEGMENTS_OPTIONS,
  DEFAULT_WALL_CURVE_SEGMENTS,
  getChamferableCornerInfo,
  sampleQuadraticBezierWallPoints
} from '../../../../models/architecture/WallGeometryTransformEngine';
import type { Opening, OpeningType, OpeningSwing } from '../../../../models/architecture/Opening';
import { useWallElevationStore } from '../../../../viewmodels/useWallElevationViewModel';
import { useRelativeReferenceStore } from '../../../../viewmodels/useRelativeReferenceStore';
import {
  InspectorShell,
  InspectorTabs,
  InspectorSection,
  SegmentedControl,
  type InspectorTabItem
} from '../../common/InspectorPrimitives';

export type WallInspectorTab = 'general' | 'aberturas' | 'geometria';

export interface WallInspectorPanelProps {
  selectedWall: Wall | null | undefined;
  initialTab?: WallInspectorTab;
  allWalls?: ReadonlyArray<Wall>;
  verticesMap: Map<string, WallVertex>;
  allOpenings: ReadonlyArray<Opening>;
  selectedWallAnchorMode?: 'start' | 'end' | 'center';
  onUpdateWall: (wallId: string, updates: Partial<Wall>) => void;
  onUpdateWallLength: (
    wallId: string,
    newLengthM: number,
    anchorMode?: 'start' | 'end' | 'center' | string
  ) => void;
  onRotateWall: (wallId: string, deltaAngleDeg: number) => void;
  onInvertWallDirection: (wallId: string) => void;
  onDeleteWall: (wallId: string) => void;
  onSetWallAnchorMode: (mode: 'start' | 'end' | 'center') => void;
  onSetActiveAnchorVertexId: (vertexId: string | null) => void;
  onToggleVertexPin?: (vertexId: string) => void;
  onDetachWallEndpoint?: (wallId: string, vertexId: string) => void;
  onAddOpeningReferenced: (params: {
    hostWallId: string;
    referenceVertexId: string;
    offsetToJambM: number;
    widthM: number;
    type: OpeningType;
    swing?: OpeningSwing;
  }) => void;
  onDeleteOpening: (openingId: string) => void;
  onAddBranchWallFromOffset: (params: {
    hostWallId: string;
    referenceVertexId: string;
    offsetM: number;
    branchLengthM: number;
    side: 'left' | 'right';
  }) => void;
  onChamferCornerVertex?: (vertexId: string, chamferDistanceM: number) => string | null;
  onCurveWallBySagitta?: (wallId: string, sagittaM: number, segments?: number) => string[];
  onClose?: () => void;
}

export const WallInspectorPanel: React.FC<WallInspectorPanelProps> = React.memo(
  ({
    selectedWall,
    initialTab = 'general',
    allWalls = [],
    verticesMap,
    allOpenings,
    selectedWallAnchorMode = 'start',
    onUpdateWall,
    onUpdateWallLength,
    onRotateWall,
    onInvertWallDirection,
    onDeleteWall,
    onSetWallAnchorMode,
    onSetActiveAnchorVertexId,
    onToggleVertexPin,
    onDetachWallEndpoint,
    onAddOpeningReferenced,
    onDeleteOpening,
    onAddBranchWallFromOffset,
    onChamferCornerVertex,
    onCurveWallBySagitta,
    onClose
  }) => {
    const [activeTab, setActiveTab] = useState<WallInspectorTab>(initialTab);
    const [openingOffset, setOpeningOffset] = useState(
      ARCHITECTURAL_OPENING_CONFIG.DEFAULT_OFFSET_M.toFixed(2)
    );
    const [openingWidth, setOpeningWidth] = useState(
      ARCHITECTURAL_OPENING_CONFIG.DOOR_DEFAULT_WIDTH_M.toFixed(2)
    );
    const [openingType, setOpeningType] = useState<OpeningType>('door');
    const [openingRefSide, setOpeningRefSide] = useState<'start' | 'end'>('start');
    const [openingSwing, setOpeningSwing] = useState<OpeningSwing>('left_in');

    const [teeOffset, setTeeOffset] = useState(
      ARCHITECTURAL_WALL_CONFIG.TEE_DEFAULT_OFFSET_M.toFixed(2)
    );
    const [teeLength, setTeeLength] = useState(
      ARCHITECTURAL_WALL_CONFIG.TEE_DEFAULT_LENGTH_M.toFixed(2)
    );
    const [teeSide, setTeeSide] = useState<'left' | 'right'>('left');

    const [chamferDistM, setChamferDistM] = useState<number>(CHAMFER_SIZE_PRESETS_M[1]);
    const [curveSagittaM, setCurveSagittaM] = useState<number>(WALL_CURVE_SAGITTA_PRESETS_M[1]);
    const [curveDirection, setCurveDirection] = useState<'left' | 'right'>('left');
    const [curveSegments, setCurveSegments] = useState<number>(DEFAULT_WALL_CURVE_SEGMENTS);

    if (!selectedWall) return null;

    const wallLen = getWallLength(selectedWall, verticesMap);
    const wallOpenings = allOpenings.filter((o) => o.wallId === selectedWall.id);

    const tabs: readonly InspectorTabItem<WallInspectorTab>[] = [
      { id: 'general', label: 'General' },
      { id: 'aberturas', label: 'Aberturas', badge: wallOpenings.length },
      { id: 'geometria', label: 'Geometría' }
    ];

    const handleSelectOpeningType = (type: OpeningType) => {
      setOpeningType(type);
      const opt = OPENING_TYPE_OPTIONS.find((o) => o.id === type);
      if (opt) setOpeningWidth(opt.defaultWidthM.toFixed(2));
    };

    const vA = verticesMap.get(selectedWall.startVertexId);
    const vB = verticesMap.get(selectedWall.endVertexId);
    const isAShared =
      allWalls.filter(
        (w) =>
          w.startVertexId === selectedWall.startVertexId ||
          w.endVertexId === selectedWall.startVertexId
      ).length > 1;
    const isBShared =
      allWalls.filter(
        (w) =>
          w.startVertexId === selectedWall.endVertexId ||
          w.endVertexId === selectedWall.endVertexId
      ).length > 1;

    const cornerA = getChamferableCornerInfo({
      vertexId: selectedWall.startVertexId,
      levelId: selectedWall.levelId,
      walls: allWalls,
      verticesMap
    });
    const cornerB = getChamferableCornerInfo({
      vertexId: selectedWall.endVertexId,
      levelId: selectedWall.levelId,
      walls: allWalls,
      verticesMap
    });
    const signedSagitta = curveDirection === 'left' ? curveSagittaM : -curveSagittaM;
    const previewPts = sampleQuadraticBezierWallPoints(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      Math.max(-0.35, Math.min(0.35, signedSagitta / Math.max(1, wallLen))),
      curveSegments
    );
    const previewPolyline = previewPts
      .map((p) => `${(12 + p.x * 136).toFixed(1)},${(22 - p.y * 52).toFixed(1)}`)
      .join(' ');

    return (
      <InspectorShell
        icon={<Ruler size={15} className="text-blue-600" />}
        title="Muro Seleccionado"
        subtitle={`${wallLen.toFixed(2)} m · ${Math.round(selectedWall.thickness * 100)} cm · #${selectedWall.id.slice(-5)}`}
        onClose={onClose}
        actions={
          <>
            <button
              type="button"
              onClick={() => useWallElevationStore.getState().openElevation(selectedWall.id)}
              className="px-2 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="Ver alzado 2D de esta pared"
            >
              <Eye size={12} />
              <span>Alzado</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteWall(selectedWall.id);
                onClose?.();
              }}
              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
              title="Eliminar muro"
            >
              <Trash2 size={13} />
            </button>
          </>
        }
        tabs={<InspectorTabs items={tabs} activeId={activeTab} onChange={setActiveTab} />}
      >
        {activeTab === 'general' && (
          <>
            <InspectorSection
              title="Longitud y Anclaje"
              badge={
                selectedWallAnchorMode === 'end'
                  ? 'Ancla B'
                  : selectedWallAnchorMode === 'center'
                  ? 'Centro'
                  : 'Ancla A'
              }
            >
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  min="0.20"
                  value={Number(wallLen.toFixed(2))}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (val && val > 0) onUpdateWallLength(selectedWall.id, val);
                  }}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs text-slate-900 focus:ring-2 focus:ring-blue-500 outline-none pr-8"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono font-bold text-slate-400 pointer-events-none">
                  m
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1">
                {(['start', 'center', 'end'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onSetWallAnchorMode(mode)}
                    className={`py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                      selectedWallAnchorMode === mode
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {mode === 'start' ? 'Anclar A' : mode === 'center' ? '↔ Centro' : 'Anclar B'}
                  </button>
                ))}
              </div>
            </InspectorSection>

            <InspectorSection title="Espesor, Cerramiento y Justificación">
              <div className="grid grid-cols-4 gap-1">
                {ARCHITECTURAL_WALL_CONFIG.THICKNESS_PRESETS.map((th) => (
                  <button
                    key={th}
                    type="button"
                    onClick={() => onUpdateWall(selectedWall.id, { thickness: th })}
                    className={`py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      Math.abs(selectedWall.thickness - th) < 0.01
                        ? 'bg-blue-600 text-white border-blue-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {Math.round(th * 100)} cm
                  </button>
                ))}
              </div>

              <SegmentedControl
                label="Cerramiento"
                options={WALL_TYPE_OPTIONS.map((wt) => ({ id: wt.id, label: wt.label }))}
                value={selectedWall.wallType || 'standard'}
                onChange={(wtId) =>
                  onUpdateWall(selectedWall.id, {
                    wallType: wtId,
                    height:
                      wtId === 'low_wall'
                        ? selectedWall.height < 2.0
                          ? selectedWall.height
                          : ARCHITECTURAL_WALL_CONFIG.DEFAULT_LOW_WALL_HEIGHT_M
                        : wtId === 'railing'
                        ? selectedWall.height < 2.0
                          ? selectedWall.height
                          : ARCHITECTURAL_WALL_CONFIG.DEFAULT_RAILING_HEIGHT_M
                        : 2.8
                  })
                }
              />

              {selectedWall.wallType === 'low_wall' && (
                <div className="flex items-center justify-between bg-white border border-slate-300 rounded-lg px-2.5 py-1">
                  <span className="text-[10px] font-bold text-slate-600">Altura muro bajo:</span>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step="0.05"
                      min="0.20"
                      max="2.50"
                      value={selectedWall.height ?? ARCHITECTURAL_WALL_CONFIG.DEFAULT_LOW_WALL_HEIGHT_M}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (val > 0) onUpdateWall(selectedWall.id, { height: val });
                      }}
                      className="w-16 font-mono font-bold text-xs text-right outline-none"
                    />
                    <span className="text-[11px] font-mono text-slate-400">m</span>
                  </div>
                </div>
              )}

              <SegmentedControl
                label="Justificación"
                options={WALL_JUSTIFICATION_OPTIONS.map((j) => ({
                  id: j.id as WallJustification,
                  label: j.label
                }))}
                value={selectedWall.justification || 'center'}
                onChange={(justification) => onUpdateWall(selectedWall.id, { justification })}
              />
            </InspectorSection>

            <InspectorSection title="Nodos y Posición" collapsible defaultOpen={false}>
              {(onToggleVertexPin || onDetachWallEndpoint) && (
                <div className="grid grid-cols-2 gap-1">
                  {onToggleVertexPin && vA && (
                    <button
                      type="button"
                      onClick={() => onToggleVertexPin(vA.id)}
                      className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                        vA.isPinned
                          ? 'bg-amber-100 text-amber-900 border-amber-400'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {vA.isPinned ? <Lock size={11} /> : <Unlock size={11} />}
                      <span>{vA.isPinned ? 'A fijado' : 'Fijar A'}</span>
                    </button>
                  )}
                  {onToggleVertexPin && vB && (
                    <button
                      type="button"
                      onClick={() => onToggleVertexPin(vB.id)}
                      className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                        vB.isPinned
                          ? 'bg-amber-100 text-amber-900 border-amber-400'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {vB.isPinned ? <Lock size={11} /> : <Unlock size={11} />}
                      <span>{vB.isPinned ? 'B fijado' : 'Fijar B'}</span>
                    </button>
                  )}
                  {onDetachWallEndpoint && isAShared && (
                    <button
                      type="button"
                      onClick={() => onDetachWallEndpoint(selectedWall.id, selectedWall.startVertexId)}
                      className="py-1 px-1.5 rounded-lg text-[10px] font-bold border bg-orange-50 hover:bg-orange-100 text-orange-900 border-orange-300 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Scissors size={11} />
                      <span>Despegar A</span>
                    </button>
                  )}
                  {onDetachWallEndpoint && isBShared && (
                    <button
                      type="button"
                      onClick={() => onDetachWallEndpoint(selectedWall.id, selectedWall.endVertexId)}
                      className="py-1 px-1.5 rounded-lg text-[10px] font-bold border bg-orange-50 hover:bg-orange-100 text-orange-900 border-orange-300 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Scissors size={11} />
                      <span>Despegar B</span>
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  useRelativeReferenceStore.getState().startForTarget({
                    type: 'wall',
                    id: selectedWall.id
                  })
                }
                className="w-full py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Crosshair size={12} />
                <span>Ubicar desde referencia del plano</span>
              </button>

              <button
                type="button"
                onClick={() => onSetActiveAnchorVertexId(selectedWall.endVertexId)}
                className="w-full py-1.5 px-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MapPin size={12} />
                <span>Fijar extremo B como punto de inicio</span>
              </button>
            </InspectorSection>
          </>
        )}

        {activeTab === 'aberturas' && (
          <>
            <InspectorSection title="Insertar Abertura">
              <div className="flex gap-1">
                {OPENING_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectOpeningType(opt.id)}
                    className={`flex-1 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      openingType === opt.id
                        ? 'bg-blue-600 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {opt.id === 'passage' ? 'Vano' : opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setOpeningRefSide('start')}
                  className={`py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                    openingRefSide === 'start'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Desde Esquina A
                </button>
                <button
                  type="button"
                  onClick={() => setOpeningRefSide('end')}
                  className={`py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                    openingRefSide === 'end'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Desde Esquina B
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-500 block mb-0.5">Dist. esquina (m)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={openingOffset}
                    onChange={(e) => setOpeningOffset(e.target.value)}
                    className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 block mb-0.5">Ancho vano (m)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={openingWidth}
                    onChange={(e) => setOpeningWidth(e.target.value)}
                    className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs"
                  />
                </div>
              </div>

              {openingType === 'door' && (
                <div>
                  <label className="text-[10px] text-slate-500 block mb-1">Batiente:</label>
                  <div className="grid grid-cols-2 gap-1 text-[10px]">
                    {DOOR_QUADRANT_SWING_OPTIONS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setOpeningSwing(s.id)}
                        className={`py-1 rounded-lg border font-semibold cursor-pointer ${
                          openingSwing === s.id
                            ? 'bg-blue-600 text-white border-blue-700'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {s.arrowLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const refVId =
                    openingRefSide === 'start'
                      ? selectedWall.startVertexId
                      : selectedWall.endVertexId;
                  onAddOpeningReferenced({
                    hostWallId: selectedWall.id,
                    referenceVertexId: refVId,
                    offsetToJambM: parseFloat(openingOffset) || 0,
                    widthM: parseFloat(openingWidth) || 0,
                    type: openingType,
                    swing: openingSwing
                  });
                }}
                className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs cursor-pointer transition-colors"
              >
                Emplazar {openingType === 'door' ? 'Puerta' : openingType === 'window' ? 'Ventana' : 'Vano'}
              </button>
            </InspectorSection>

            <InspectorSection
              title="Aberturas en este Muro"
              badge={`${wallOpenings.length}`}
            >
              {wallOpenings.length === 0 ? (
                <p className="text-[11px] text-slate-400 text-center py-1">
                  Sin puertas ni ventanas en este muro.
                </p>
              ) : (
                <div className="space-y-1">
                  {wallOpenings.map((op) => (
                    <div
                      key={op.id}
                      className="flex items-center justify-between p-1.5 bg-white border border-slate-200 rounded-lg text-[11px]"
                    >
                      <div className="flex items-center gap-1.5">
                        <DoorOpen size={13} className="text-blue-600" />
                        <span className="font-semibold text-slate-800">
                          {op.type === 'door' ? 'Puerta' : op.type === 'window' ? 'Ventana' : 'Vano'}{' '}
                          {op.width.toFixed(2)}m
                        </span>
                        <span className="text-slate-400 font-mono text-[10px]">
                          @{op.distanceAlongWall.toFixed(2)}m
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteOpening(op.id)}
                        className="p-1 text-rose-500 hover:text-rose-700 rounded cursor-pointer"
                        title="Eliminar abertura"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </InspectorSection>
          </>
        )}

        {activeTab === 'geometria' && (
          <>
            <InspectorSection title="Giro y Sentido">
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => onRotateWall(selectedWall.id, -90)}
                  className="flex items-center justify-center gap-1 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <RotateCcw size={12} />
                  <span>-90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRotateWall(selectedWall.id, 90)}
                  className="flex items-center justify-center gap-1 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <RotateCw size={12} />
                  <span>+90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => onInvertWallDirection(selectedWall.id)}
                  className="flex items-center justify-center gap-1 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <ArrowLeftRight size={12} />
                  <span>Invertir</span>
                </button>
              </div>
            </InspectorSection>

            {onChamferCornerVertex && (
              <InspectorSection title="Chaflán / Ochava en Esquina">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-slate-600">Cateto (m):</span>
                  <input
                    type="number"
                    step="0.05"
                    min="0.10"
                    max="3.00"
                    value={chamferDistM}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v) && v >= 0.05) setChamferDistM(Number(v.toFixed(2)));
                    }}
                    className="w-16 px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono font-bold text-xs text-right text-slate-800"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {CHAMFER_SIZE_PRESETS_M.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setChamferDistM(d)}
                      className={`py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                        Math.abs(chamferDistM - d) < 0.01
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {d.toFixed(2)}m
                    </button>
                  ))}
                </div>
                {cornerA.canChamfer || cornerB.canChamfer ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={!cornerA.canChamfer}
                      onClick={() => onChamferCornerVertex(selectedWall.startVertexId, chamferDistM)}
                      className="py-1.5 px-2 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white cursor-pointer disabled:cursor-not-allowed"
                    >
                      Achaflanar A
                    </button>
                    <button
                      type="button"
                      disabled={!cornerB.canChamfer}
                      onClick={() => onChamferCornerVertex(selectedWall.endVertexId, chamferDistM)}
                      className="py-1.5 px-2 rounded-lg text-[11px] font-bold bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white cursor-pointer disabled:cursor-not-allowed"
                    >
                      Achaflanar B
                    </button>
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-400">
                    Ningún extremo forma una esquina simple de 2 muros.
                  </p>
                )}
              </InspectorSection>
            )}

            {onCurveWallBySagitta && (
              <InspectorSection title="Curvar Muro por Flecha (Bézier)">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-slate-600">Flecha central (m):</span>
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    max="5.00"
                    value={curveSagittaM}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (!Number.isNaN(v) && v >= 0.05) setCurveSagittaM(Number(v.toFixed(2)));
                    }}
                    className="w-16 px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono font-bold text-xs text-right text-slate-800"
                  />
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {WALL_CURVE_SAGITTA_PRESETS_M.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setCurveSagittaM(f)}
                      className={`py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                        Math.abs(curveSagittaM - f) < 0.01
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {f.toFixed(2)}m
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setCurveDirection('left')}
                    className={`py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                      curveDirection === 'left'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    Izquierda (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurveDirection('right')}
                    className={`py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                      curveDirection === 'right'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    Derecha (−)
                  </button>
                </div>

                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-slate-500 font-semibold">Tramos:</span>
                  <div className="flex gap-1">
                    {WALL_CURVE_SEGMENTS_OPTIONS.map((seg) => (
                      <button
                        key={seg}
                        type="button"
                        onClick={() => setCurveSegments(seg)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                          curveSegments === seg
                            ? 'bg-blue-600 text-white border-blue-700'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {seg}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg px-2 py-1 flex justify-center">
                  <svg viewBox="0 0 160 44" className="w-full h-9">
                    <line
                      x1="12"
                      y1="22"
                      x2="148"
                      y2="22"
                      stroke="currentColor"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                      className="text-slate-300"
                    />
                    <polyline
                      points={previewPolyline}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="text-indigo-600"
                    />
                  </svg>
                </div>

                <button
                  type="button"
                  onClick={() => onCurveWallBySagitta(selectedWall.id, signedSagitta, curveSegments)}
                  className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-[11px] cursor-pointer"
                >
                  Aplicar Curvatura ({curveSegments} tramos)
                </button>
              </InspectorSection>
            )}

            <InspectorSection title="Empalme en T" collapsible defaultOpen={false}>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-500">Desde A (m)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={teeOffset}
                    onChange={(e) => setTeeOffset(e.target.value)}
                    className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500">Largo rama (m)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={teeLength}
                    onChange={(e) => setTeeLength(e.target.value)}
                    className="w-full px-2 py-1 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setTeeSide('left')}
                  className={`py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                    teeSide === 'left'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  Izquierda
                </button>
                <button
                  type="button"
                  onClick={() => setTeeSide('right')}
                  className={`py-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                    teeSide === 'right'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  Derecha
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  onAddBranchWallFromOffset({
                    hostWallId: selectedWall.id,
                    referenceVertexId: selectedWall.startVertexId,
                    offsetM: parseFloat(teeOffset) || 0,
                    branchLengthM: parseFloat(teeLength) || 0,
                    side: teeSide
                  })
                }
                className="w-full py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-lg text-[11px] cursor-pointer"
              >
                Generar Pared en T
              </button>
            </InspectorSection>
          </>
        )}
      </InspectorShell>
    );
  }
);
WallInspectorPanel.displayName = 'WallInspectorPanel';
