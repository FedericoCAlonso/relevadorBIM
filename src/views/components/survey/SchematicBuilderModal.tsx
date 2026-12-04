/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: SchematicBuilderModal.tsx (Patrón Estricto MVVM)
 * Planilla Generadora de Esquemas (Precisión Incremental — Capa 1).
 * Permite cargar ambientes rectangulares conectados + puertas + bocas rápidas
 * con vista previa interactiva en tiempo real, y materializarlos en el plano.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  LayoutGrid,
  Zap,
  DoorOpen,
  RotateCcw,
  Check,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { useSchematicBuilderViewModel } from '../../../viewmodels/useSchematicBuilderViewModel';
import type { SchematicAttachSide } from '../../../config/architecturalConfig';

interface SchematicBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerated?: (summary: { spacesCreated: number; outletsCreated: number; conduitsCreated: number }) => void;
}

export const SchematicBuilderModal: React.FC<SchematicBuilderModalProps> = ({
  isOpen,
  onClose,
  onGenerated
}) => {
  const {
    drafts,
    selectedDraft,
    setSelectedDraftId,
    solvedLayout,
    overlappingRoomIds,
    overlapSummaryText,
    generatePresumedConduits,
    setGeneratePresumedConduits,
    includeQuickOutlets,
    setIncludeQuickOutlets,
    activeLevelHasWalls,
    catalogs,
    addRoomFromTemplate,
    updateDraft,
    removeDraft,
    applySizePreset,
    setAttachSide,
    setAlignment,
    adjustQuickOutletCount,
    resetBuilder,
    commitSchematicToProject
  } = useSchematicBuilderViewModel();

  const [showOutletsEditor, setShowOutletsEditor] = useState(true);

  if (!isOpen) return null;

  const { bounds, rooms, totalInnerAreaM2, totalQuickOutletsCount } = solvedLayout;
  const padM = 0.8;
  const spanX = Math.max(4, bounds.maxX - bounds.minX + padM * 2);
  const spanY = Math.max(3, bounds.maxY - bounds.minY + padM * 2);
  const viewBox = `${(bounds.minX - padM).toFixed(2)} ${(bounds.minY - padM).toFixed(2)} ${spanX.toFixed(2)} ${spanY.toFixed(2)}`;

  const handleGenerate = () => {
    const res = commitSchematicToProject();
    onGenerated?.(res);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Armador Rápido de Esquema"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-[65] animate-in fade-in duration-150"
    >
      <div className="bg-white w-full sm:max-w-3xl max-h-[94vh] sm:max-h-[90vh] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Cabecera */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-blue-600 text-white rounded-2xl shadow-xs shrink-0">
              <LayoutGrid size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">
                Armador Rápido de Esquema
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {rooms.length} {rooms.length === 1 ? 'ambiente' : 'ambientes'} · {totalInnerAreaM2} m²
                {includeQuickOutlets && totalQuickOutletsCount > 0
                  ? ` · ${totalQuickOutletsCount} bocas`
                  : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={resetBuilder}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
              title="Reiniciar planilla"
            >
              <RotateCcw size={16} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
              title="Cerrar"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 text-xs">
          {/* 1. Vista Previa Interactiva SVG */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-2 relative">
            <div className="flex items-center justify-between px-1 pb-1 text-[10px] text-slate-500">
              <span>Tocá un ambiente para seleccionarlo como apoyo del siguiente</span>
              <span className="font-mono font-semibold text-slate-600">Luces interiores (m)</span>
            </div>
            <svg
              viewBox={viewBox}
              className="w-full h-40 sm:h-48 bg-white rounded-xl border border-slate-200/80 select-none"
              preserveAspectRatio="xMidYMid meet"
            >
              {rooms.map((room) => {
                const isSelected = room.draftId === selectedDraft?.id;
                const isOverlapping = overlappingRoomIds.has(room.draftId);
                const outletsTotal = room.quickOutlets.reduce((acc, q) => acc + q.count, 0);
                const fontSize = Math.max(0.22, Math.min(0.42, Math.min(room.axisWidthM, room.axisLengthM) * 0.14));
                return (
                  <g
                    key={room.draftId}
                    onClick={() => setSelectedDraftId(room.draftId)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={room.x}
                      y={room.y}
                      width={room.axisWidthM}
                      height={room.axisLengthM}
                      className={
                        isOverlapping
                          ? isSelected
                            ? 'fill-amber-100/80 stroke-amber-600'
                            : 'fill-amber-50/70 stroke-amber-500 hover:fill-amber-100/70'
                          : isSelected
                            ? 'fill-blue-100/90 stroke-blue-600'
                            : 'fill-slate-100/90 stroke-slate-600 hover:fill-blue-50/70'
                      }
                      strokeWidth={isSelected ? 0.14 : 0.08}
                      strokeDasharray={isOverlapping ? '0.2 0.12' : undefined}
                    />
                    <text
                      x={room.x + room.axisWidthM / 2}
                      y={room.y + room.axisLengthM / 2 - fontSize * 0.25}
                      textAnchor="middle"
                      fontSize={fontSize}
                      className={isSelected ? 'fill-blue-950 font-bold' : 'fill-slate-800 font-semibold'}
                    >
                      {room.name}
                    </text>
                    <text
                      x={room.x + room.axisWidthM / 2}
                      y={room.y + room.axisLengthM / 2 + fontSize * 0.95}
                      textAnchor="middle"
                      fontSize={fontSize * 0.78}
                      className="fill-slate-500 font-mono"
                    >
                      {room.innerWidthM}×{room.innerLengthM}m
                      {includeQuickOutlets && outletsTotal > 0 ? ` · ⚡${outletsTotal}` : ''}
                    </text>
                    {room.addDoor && room.sharedSegmentWithParent && (
                      <circle
                        cx={(room.sharedSegmentWithParent.x1 + room.sharedSegmentWithParent.x2) / 2}
                        cy={(room.sharedSegmentWithParent.y1 + room.sharedSegmentWithParent.y2) / 2}
                        r={0.18}
                        className="fill-amber-500 stroke-white"
                        strokeWidth={0.05}
                      />
                    )}
                  </g>
                );
              })}
            </svg>
            {overlapSummaryText && (
              <div className="mt-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium">
                {overlapSummaryText}
              </div>
            )}
          </div>

          {/* 2. Botonera Rápida para Agregar Ambientes */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700">
                + Sumar ambiente apoyado en{' '}
                <strong className="text-blue-700">{selectedDraft?.name || 'Origen'}</strong>:
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {catalogs.roomTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => addRoomFromTemplate(tpl.id)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-800 border border-slate-200 hover:border-blue-300 font-semibold text-[11px] text-slate-700 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Plus size={12} />
                  <span>{tpl.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 3. Chips de Ambientes Cargados */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {drafts.map((d, idx) => {
              const isSelected = d.id === selectedDraft?.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDraftId(d.id)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="opacity-70">{idx + 1}.</span>
                  <span>{d.name}</span>
                  <span className="font-mono text-[10px] opacity-85">
                    {d.widthM}×{d.lengthM}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 4. Editor del Ambiente Seleccionado */}
          {selectedDraft && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
              {/* Nombre y Eliminar */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={selectedDraft.name}
                  onChange={(e) => updateDraft(selectedDraft.id, { name: e.target.value })}
                  placeholder="Nombre del ambiente"
                  className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-xl font-bold text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {drafts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeDraft(selectedDraft.id)}
                    className="p-2 text-red-600 hover:bg-red-50 border border-red-200 rounded-xl transition-colors cursor-pointer"
                    title="Quitar ambiente"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>

              {/* Medidas Interiores + Presets de 1 Toque */}
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                      ANCHO INTERIOR X (m)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.6"
                      max="50"
                      value={selectedDraft.widthM}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!isNaN(val)) updateDraft(selectedDraft.id, { widthM: val });
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-slate-900 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                      LARGO INTERIOR Y (m)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.6"
                      max="50"
                      value={selectedDraft.lengthM}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!isNaN(val)) updateDraft(selectedDraft.id, { lengthM: val });
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-slate-900 text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {catalogs.sizePresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applySizePreset(selectedDraft.id, preset.id)}
                      className="px-2 py-1 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-[10px] font-semibold text-slate-700 transition-colors cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Conexión respecto a otro ambiente (solo si no es el único o tiene padre elegible) */}
              {drafts.length > 1 && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                        SE APOYA EN
                      </label>
                      <select
                        value={selectedDraft.parentRoomId ?? ''}
                        onChange={(e) =>
                          updateDraft(selectedDraft.id, {
                            parentRoomId: e.target.value || null,
                            addDoor: Boolean(e.target.value)
                          })
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-semibold text-slate-800 text-xs cursor-pointer"
                      >
                        <option value="">(Independiente / Raíz)</option>
                        {drafts
                          .filter((other) => other.id !== selectedDraft.id)
                          .map((other) => (
                            <option key={other.id} value={other.id}>
                              {other.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    {selectedDraft.parentRoomId && (
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                          LADO DE CONEXIÓN
                        </label>
                        <div className="grid grid-cols-4 gap-1">
                          {catalogs.attachSideOptions.map((sideOpt) => {
                            const active = selectedDraft.attachSide === sideOpt.id;
                            return (
                              <button
                                key={sideOpt.id}
                                type="button"
                                onClick={() =>
                                  setAttachSide(selectedDraft.id, sideOpt.id as SchematicAttachSide)
                                }
                                className={`py-1.5 rounded-xl font-bold text-[11px] border transition-all cursor-pointer ${
                                  active
                                    ? 'bg-blue-600 text-white border-blue-700'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                                title={sideOpt.label}
                              >
                                {sideOpt.arrow} {sideOpt.label.slice(0, 1)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {selectedDraft.parentRoomId && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                          ALINEACIÓN
                        </label>
                        <div className="grid grid-cols-3 gap-1">
                          {catalogs.alignmentOptions.map((alignOpt) => (
                            <button
                              key={alignOpt.id}
                              type="button"
                              onClick={() => setAlignment(selectedDraft.id, alignOpt.id)}
                              className={`py-1 rounded-lg font-bold text-[10px] border cursor-pointer ${
                                selectedDraft.alignment === alignOpt.id
                                  ? 'bg-slate-800 text-white border-slate-900'
                                  : 'bg-white text-slate-600 border-slate-200'
                              }`}
                            >
                              {alignOpt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 block mb-0.5">
                          DESFASAJE (m)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={selectedDraft.offsetM}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            updateDraft(selectedDraft.id, { offsetM: isNaN(val) ? 0 : val });
                          }}
                          className="w-full px-2.5 py-1 bg-white border border-slate-300 rounded-lg font-mono font-bold text-slate-900 text-xs"
                        />
                      </div>
                      <label className="flex items-center gap-1.5 py-1.5 px-2.5 bg-white border border-slate-200 rounded-xl cursor-pointer font-semibold text-slate-700 text-[11px]">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedDraft.addDoor)}
                          onChange={(e) =>
                            updateDraft(selectedDraft.id, { addDoor: e.target.checked })
                          }
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <DoorOpen size={13} className="text-amber-600" />
                        <span>Puerta de paso</span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* Bocas Rápidas del Ambiente (Divulgación progresiva) */}
              <div className="pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowOutletsEditor((v) => !v)}
                  className="w-full flex items-center justify-between text-[11px] font-bold text-slate-700 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Zap size={13} className="text-amber-500" />
                    <span>Bocas rápidas en {selectedDraft.name}</span>
                  </span>
                  {showOutletsEditor ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>

                {showOutletsEditor && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mt-2">
                    {catalogs.quickOutletOptions.map((opt) => {
                      const count =
                        selectedDraft.quickOutlets?.find((q) => q.symbolId === opt.symbolId)?.count ?? 0;
                      return (
                        <div
                          key={opt.symbolId}
                          className={`flex items-center justify-between px-2 py-1.5 rounded-xl border text-[11px] ${
                            count > 0
                              ? 'bg-amber-50/80 border-amber-300 text-amber-950'
                              : 'bg-white border-slate-200 text-slate-600'
                          }`}
                        >
                          <span className="font-semibold truncate">{opt.shortLabel}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => adjustQuickOutletCount(selectedDraft.id, opt.symbolId, -1)}
                              className="w-5 h-5 rounded-md bg-white border border-slate-300 hover:bg-slate-100 font-bold flex items-center justify-center cursor-pointer"
                              aria-label={`Restar ${opt.label}`}
                            >
                              -
                            </button>
                            <span className="w-4 text-center font-mono font-bold">{count}</span>
                            <button
                              type="button"
                              onClick={() => adjustQuickOutletCount(selectedDraft.id, opt.symbolId, 1)}
                              className="w-5 h-5 rounded-md bg-blue-600 text-white hover:bg-blue-700 font-bold flex items-center justify-center cursor-pointer"
                              aria-label={`Sumar ${opt.label}`}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Pie de Acción */}
        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700">
            <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={includeQuickOutlets}
                onChange={(e) => setIncludeQuickOutlets(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Sembrar bocas ({totalQuickOutletsCount})</span>
            </label>
            {includeQuickOutlets && (
              <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={generatePresumedConduits}
                  onChange={(e) => setGeneratePresumedConduits(e.target.checked)}
                  className="rounded border-slate-300 text-violet-600"
                />
                <span>Generar cañerías presuntas</span>
              </label>
            )}
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={drafts.length === 0}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <Check size={15} />
            <span>{activeLevelHasWalls ? 'Agregar Esquema al Plano' : 'Generar Esquema en Plano'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
