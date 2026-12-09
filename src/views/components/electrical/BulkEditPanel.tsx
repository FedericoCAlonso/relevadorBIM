/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: BulkEditPanel.tsx (Patrón Estricto MVVM)
 * Panel de edición por lote cuando hay 2 o más elementos seleccionados
 * (cañerías, bocas, tableros).
 * Permite auto-cálculo masivo de conductores, asignación de circuitos,
 * cambio de materiales y diámetros, y actualización de estado.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState, useMemo } from 'react';
import { DEFAULT_CONDUIT_MATERIAL } from '../../../config';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import { useElectricalSequenceStore } from '../../../viewmodels/useElectricalViewModel';
import { confirmAction } from '../../../viewmodels/useDialogStore';
import { getSizesForConduitType, CONDUIT_VERIFICATION_OPTIONS } from '../../../models/electrical/electricalStandards';
import { parseReturnRefs } from '../../../models/electrical/presumedConduitGenerator';
import type { ConduitMaterial, ConduitVerificationStatus } from '../../../models/electrical/ElectricalModel';
import {
  Layers,
  Zap,
  Cable,
  Box,
  Trash2,
  CheckCircle2,
  Sparkles,
  RotateCcw
} from 'lucide-react';
import { BulkWallEditPanel } from '../architecture/BulkWallEditPanel';

interface BulkEditPanelProps {
  onDeselectAll?: () => void;
}

export const BulkEditPanel: React.FC<BulkEditPanelProps> = ({ onDeselectAll }) => {
  const {
    project,
    selectedEntities,
    clearSelection,
    batchUpdateWalls,
    batchUpdateWallLengths,
    batchDeleteWalls,
    batchUpdateConduits,
    batchUpdateElectricalElements,
    batchAssignCircuitAndGenerateConduits,
    batchDeriveConduitConductors,
    deleteConduit,
    deleteElectricalElement,
    deleteOpening,
    deleteColumn,
    deleteBeam,
    deleteDimensionLine,
    deleteSpace
  } = useProjectStore();

  const [notification, setNotification] = useState<string | null>(null);
  const [autoWireCircuitId, setAutoWireCircuitId] = useState<string>('');
  const [autoWireVerification, setAutoWireVerification] =
    useState<ConduitVerificationStatus>('presumed');
  const [autoWireConnectPanel, setAutoWireConnectPanel] = useState<boolean>(true);

  const showFeedback = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  const selectedConduitIds = useMemo(
    () => selectedEntities.filter((e) => e.type === 'conduit').map((e) => e.id),
    [selectedEntities]
  );

  const selectedElementIds = useMemo(
    () => selectedEntities.filter((e) => e.type === 'electrical_element').map((e) => e.id),
    [selectedEntities]
  );

  const selectedElements = useMemo(
    () => project.electricalElements.filter((el) => selectedElementIds.includes(el.id)),
    [project.electricalElements, selectedElementIds]
  );

  const detectedReturnRefs = useMemo(() => {
    const refs = new Set<string>();
    for (const el of selectedElements) {
      for (const token of parseReturnRefs(el.returnRef)) {
        refs.add(token);
      }
    }
    return Array.from(refs).sort();
  }, [selectedElements]);

  const effectiveAutoWireCircuitId =
    autoWireCircuitId && project.circuits.some((c) => c.id === autoWireCircuitId)
      ? autoWireCircuitId
      : selectedElements.find((el) => el.circuitId)?.circuitId ||
        project.circuits[0]?.id ||
        '';

  const handleBatchAssignAndAutoWire = () => {
    if (!effectiveAutoWireCircuitId || selectedElementIds.length < 2) return;
    const seq = useElectricalSequenceStore.getState();
    const { createdConduitsCount, propagatedReturnsCount } = batchAssignCircuitAndGenerateConduits({
      elementIds: selectedElementIds,
      circuitId: effectiveAutoWireCircuitId,
      verificationStatus: autoWireVerification,
      connectToPanel: autoWireConnectPanel,
      defaultMaterial: seq.sequenceConduitMaterial,
      defaultDiameterMM: seq.sequenceConduitDiameterMM,
      defaultRoutingMode: seq.sequenceRoutingMode,
      defaultRoutingPlane: seq.sequenceRoutingPlane
    });
    const returnsSuffix =
      propagatedReturnsCount > 0
        ? ` · ${propagatedReturnsCount} retorno${propagatedReturnsCount === 1 ? '' : 's'} propagado${propagatedReturnsCount === 1 ? '' : 's'}`
        : '';
    showFeedback(
      createdConduitsCount > 0
        ? `Circuito asignado · ${createdConduitsCount} caño${createdConduitsCount === 1 ? '' : 's'} creado${createdConduitsCount === 1 ? '' : 's'}${returnsSuffix}.`
        : `Circuito asignado a ${selectedElementIds.length} bocas${returnsSuffix}.`
    );
  };

  const selectedWalls = useMemo(
    () => project.walls.filter((w) => selectedEntities.some((se) => se.type === 'wall' && se.id === w.id)),
    [project.walls, selectedEntities]
  );

  const verticesMap = useMemo(
    () => new Map(project.vertices.map((v) => [v.id, v])),
    [project.vertices]
  );

  const selectedConduits = useMemo(
    () => project.conduits.filter((c) => selectedConduitIds.includes(c.id)),
    [project.conduits, selectedConduitIds]
  );

  // Material de caño predominante en la selección
  const sampleConduit = selectedConduits[0];
  const availableSizes = useMemo(() => {
    if (!sampleConduit) return [];
    return getSizesForConduitType(sampleConduit.material, project.materialCatalog);
  }, [sampleConduit, project.materialCatalog]);

  // Manejo de Auto-Cálculo de conductores por lote
  const handleBatchDeriveConductors = () => {
    if (selectedConduitIds.length === 0) return;
    batchDeriveConduitConductors(selectedConduitIds);
    showFeedback(`¡Conductores auto-calculados en ${selectedConduitIds.length} caños con regla de PE único!`);
  };

  const UNASSIGN_CIRCUIT_SENTINEL = '__UNASSIGN__';

  // Manejo de cambio masivo de circuito
  const handleBatchAssignCircuit = (rawValue: string) => {
    if (!rawValue) return;
    const circuitId = rawValue === UNASSIGN_CIRCUIT_SENTINEL ? null : rawValue;
    if (selectedConduitIds.length > 0) {
      batchUpdateConduits(selectedConduitIds, {
        circuitId,
        circuitIds: circuitId ? [circuitId] : []
      });
    }
    if (selectedElementIds.length > 0) {
      batchUpdateElectricalElements(selectedElementIds, {
        circuitId
      });
    }
    showFeedback(
      circuitId
        ? 'Circuito asignado al lote seleccionado.'
        : 'Circuito desasignado del lote seleccionado.'
    );
  };

  // Manejo de cambio masivo de material de cañería
  const handleBatchChangeMaterial = (material: ConduitMaterial) => {
    if (selectedConduitIds.length === 0) return;
    batchUpdateConduits(selectedConduitIds, { material });
    showFeedback(`Material actualizado a ${material.replace(/_/g, ' ')} en ${selectedConduitIds.length} caños.`);
  };

  // Manejo de cambio masivo de diámetro
  const handleBatchChangeDiameter = (diameterMM: number) => {
    if (selectedConduitIds.length === 0) return;
    batchUpdateConduits(selectedConduitIds, { diameterMM });
    showFeedback(`Calibre actualizado a Ø ${diameterMM} mm en ${selectedConduitIds.length} caños.`);
  };

  // Manejo de cambio masivo de certeza del recorrido (Presunto / Verificado)
  const handleBatchChangeVerification = (verificationStatus: ConduitVerificationStatus) => {
    if (selectedConduitIds.length === 0) return;
    batchUpdateConduits(selectedConduitIds, { verificationStatus });
    showFeedback(
      verificationStatus === 'verified'
        ? `${selectedConduitIds.length} tramos confirmados como reales.`
        : `${selectedConduitIds.length} tramos marcados como presuntos.`
    );
  };

  // Manejo de cambio masivo de estado
  const handleBatchChangeStatus = (status: 'existente' | 'proyectado' | 'a_reemplazar') => {
    if (selectedConduitIds.length > 0) {
      batchUpdateConduits(selectedConduitIds, { status });
    }
    if (selectedElementIds.length > 0) {
      batchUpdateElectricalElements(selectedElementIds, { status });
    }
    showFeedback(`Estado actualizado a "${status}" en todo el lote.`);
  };

  // Manejo de cambio masivo de tipo de caja
  const handleBatchChangeBoxType = (boxTypeId: string) => {
    if (selectedElementIds.length === 0) return;
    batchUpdateElectricalElements(selectedElementIds, { boxTypeId });
    showFeedback(`Tipo de caja actualizado en ${selectedElementIds.length} bocas.`);
  };

  // Eliminación masiva de todas las entidades seleccionadas
  const handleBatchDelete = async () => {
    const ok = await confirmAction({
      title: `Eliminar ${selectedEntities.length} elementos`,
      message: 'Se eliminarán todos los elementos seleccionados del plano.',
      confirmLabel: 'Eliminar'
    });
    if (!ok) {
      return;
    }
    if (selectedWalls.length > 0) {
      batchDeleteWalls(selectedWalls.map((w) => w.id));
    }
    for (const entity of selectedEntities) {
      if (entity.type === 'conduit') deleteConduit(entity.id);
      else if (entity.type === 'electrical_element') deleteElectricalElement(entity.id);
      else if (entity.type === 'opening') deleteOpening(entity.id);
      else if (entity.type === 'column') deleteColumn(entity.id);
      else if (entity.type === 'beam') deleteBeam(entity.id);
      else if (entity.type === 'dimension') deleteDimensionLine(entity.id);
      else if (entity.type === 'space') deleteSpace(entity.id);
    }
    clearSelection();
    onDeselectAll?.();
  };

  return (
    <div className="space-y-3">
      {selectedWalls.length > 0 && (
        <BulkWallEditPanel
          selectedWalls={selectedWalls}
          verticesMap={verticesMap}
          onBatchUpdate={(updates) => batchUpdateWalls(selectedWalls.map((w) => w.id), updates)}
          onBatchUpdateLength={(targetLen, mode) =>
            batchUpdateWallLengths(
              selectedWalls.map((w) => w.id),
              targetLen,
              mode
            )
          }
          onBatchDelete={() => {
            batchDeleteWalls(selectedWalls.map((w) => w.id));
            onDeselectAll?.();
          }}
          onDeselectAll={() => {
            clearSelection();
            onDeselectAll?.();
          }}
        />
      )}

      {(selectedConduitIds.length > 0 || selectedElementIds.length > 0) && (
        <div className="bg-indigo-50/80 border-2 border-indigo-400 rounded-2xl p-3.5 space-y-3.5 shadow-sm text-xs animate-in fade-in duration-150">
          {/* Encabezado */}
          <div className="flex items-center justify-between border-b border-indigo-200 pb-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-indigo-600 text-white rounded-xl shadow-xs">
                <Layers size={18} />
              </div>
              <div>
                <span className="font-bold text-indigo-950 block text-xs">
                  Instalación Eléctrica en Lote
                </span>
                <span className="text-[10px] text-indigo-700">
                  {selectedConduitIds.length} caños · {selectedElementIds.length} bocas
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                clearSelection();
                onDeselectAll?.();
              }}
              className="flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 bg-white/80 hover:bg-white px-2 py-1 rounded-lg border border-indigo-200 transition-colors cursor-pointer"
              title="Deseleccionar todos los elementos"
            >
              <RotateCcw size={12} />
              Limpiar
            </button>
          </div>

      {/* Notificación de acción rápida */}
      {notification && (
        <div className="flex items-center gap-1.5 p-2 bg-emerald-100 border border-emerald-300 text-emerald-800 rounded-xl text-[11px] font-medium animate-in fade-in">
          <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {/* ACCIÓN ESTRELLA: AUTO-CALCULAR CONDUCTORES EN LOTE */}
      {selectedConduitIds.length > 0 && (
        <div className="p-2.5 bg-white rounded-xl border border-indigo-200 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800 text-[11px] flex items-center gap-1">
              <Sparkles size={13} className="text-amber-500" />
              Conductores de Línea Automáticos
            </span>
            <span className="text-[10px] text-slate-500 font-mono">Regla PE único AEA</span>
          </div>
          <p className="text-[10px] text-slate-500">
            Deduce fases, neutros y PE unificado para los {selectedConduitIds.length} caños según sus circuitos y bocas extremas (incluye llaves).
          </p>
          <button
            type="button"
            onClick={handleBatchDeriveConductors}
            className="w-full flex items-center justify-center gap-1.5 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white rounded-xl font-bold shadow-xs transition-all cursor-pointer text-xs"
          >
            <Zap size={14} />
            <span>Auto-Calcular Conductores en Lote</span>
          </button>
        </div>
      )}

      {/* ASIGNACIÓN DE CIRCUITO EN LOTE */}
      <div className="space-y-1 bg-white p-2.5 rounded-xl border border-indigo-100 shadow-xs">
        <label className="font-bold text-slate-700 block text-[11px] flex items-center gap-1">
          <Zap size={13} className="text-amber-500" />
          Asignar Circuito a Todo el Lote
        </label>
        <select
          value=""
          onChange={(e) => handleBatchAssignCircuit(e.target.value)}
          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-medium text-slate-800 text-xs focus:ring-1 focus:ring-indigo-500 cursor-pointer"
        >
          <option value="" disabled>Seleccionar circuito para aplicar...</option>
          <option value={UNASSIGN_CIRCUIT_SENTINEL}>(Sin circuito / Desasignar)</option>
          {project.circuits.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.wireSectionBaseMM2} mm² + PE)
            </option>
          ))}
        </select>
      </div>

      {/* ASIGNACIÓN + TRAZADO AUTOMÁTICO DE CAÑERÍA Y RETORNOS */}
      {selectedElementIds.length >= 2 && project.circuits.length > 0 && (
        <div className="p-2.5 bg-white rounded-xl border border-indigo-200 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-800 text-[11px] flex items-center gap-1">
              <Sparkles size={13} className="text-indigo-600" />
              Asignar Circuito y Trazar Cañería
            </span>
            <span className="text-[10px] font-mono text-slate-500">
              {selectedElementIds.length} bocas
            </span>
          </div>

          <select
            value={effectiveAutoWireCircuitId}
            onChange={(e) => setAutoWireCircuitId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-medium text-slate-800 text-xs focus:ring-1 focus:ring-indigo-500 cursor-pointer"
          >
            {project.circuits.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.wireSectionBaseMM2} mm² + PE)
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-1.5">
            {CONDUIT_VERIFICATION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAutoWireVerification(opt.id)}
                className={`py-1 px-2 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                  autoWireVerification === opt.id
                    ? opt.id === 'verified'
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-violet-600 text-white border-violet-700'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-700 font-medium cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoWireConnectPanel}
              onChange={(e) => setAutoWireConnectPanel(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-indigo-600"
            />
            <span>Vincular al tablero del circuito</span>
          </label>

          {detectedReturnRefs.length > 0 && (
            <div className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-medium">
              Efectos detectados (<span className="font-mono font-bold">{detectedReturnRefs.join(', ')}</span>): se propagarán los retornos en los tramos.
            </div>
          )}

          <button
            type="button"
            onClick={handleBatchAssignAndAutoWire}
            className="w-full flex items-center justify-center gap-1.5 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white rounded-xl font-bold shadow-xs transition-all cursor-pointer text-xs"
          >
            <Cable size={14} />
            <span>Asignar Circuito y Generar Cañería</span>
          </button>
        </div>
      )}

      {/* EDICIÓN MASIVA DE CAÑERÍAS */}
      {selectedConduitIds.length > 0 && (
        <div className="space-y-2 bg-white p-2.5 rounded-xl border border-indigo-100 shadow-xs">
          <span className="font-bold text-slate-700 block text-[11px] flex items-center gap-1">
            <Cable size={13} className="text-blue-500" />
            Propiedades de Cañerías ({selectedConduitIds.length} seleccionados)
          </span>

          {/* Certeza de relevamiento en lote */}
          <div>
            <span className="text-[10px] text-slate-500 block mb-1">Certeza del Recorrido</span>
            <div className="grid grid-cols-2 gap-1.5">
              {CONDUIT_VERIFICATION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleBatchChangeVerification(opt.id)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    opt.id === 'verified'
                      ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border-emerald-200'
                      : 'bg-violet-50 hover:bg-violet-600 text-violet-800 hover:text-white border-violet-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Material */}
          <div>
            <span className="text-[10px] text-slate-500 block mb-0.5">Tipo / Material de Caño</span>
            <select
              value={sampleConduit?.material || DEFAULT_CONDUIT_MATERIAL}
              onChange={(e) => handleBatchChangeMaterial(e.target.value as ConduitMaterial)}
              className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 font-medium text-slate-800 text-xs cursor-pointer"
            >
              {(project.materialCatalog?.conduitTypes || []).map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </div>

          {/* Calibres rápidos */}
          {availableSizes.length > 0 && (
            <div>
              <span className="text-[10px] text-slate-500 block mb-1">Calibre / Diámetro Comercial</span>
              <div className="grid grid-cols-4 gap-1">
                {availableSizes.map((size) => (
                  <button
                    key={size.value}
                    type="button"
                    onClick={() => handleBatchChangeDiameter(size.value)}
                    className="py-1 px-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 font-mono text-[11px] font-bold text-slate-700 transition-colors cursor-pointer text-center"
                  >
                    Ø{size.value}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* EDICIÓN MASIVA DE BOCAS */}
      {selectedElementIds.length > 0 && (
        <div className="space-y-2 bg-white p-2.5 rounded-xl border border-indigo-100 shadow-xs">
          <span className="font-bold text-slate-700 block text-[11px] flex items-center gap-1">
            <Box size={13} className="text-emerald-500" />
            Propiedades de Bocas ({selectedElementIds.length} seleccionadas)
          </span>

          {/* Tipo de caja física */}
          {(project.materialCatalog?.boxTypes?.length ?? 0) > 0 && (
            <div>
              <span className="text-[10px] text-slate-500 block mb-0.5">Tipo de Caja Física</span>
              <select
                onChange={(e) => handleBatchChangeBoxType(e.target.value)}
                defaultValue=""
                className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 font-medium text-slate-800 text-xs cursor-pointer"
              >
                <option value="" disabled>Seleccionar caja para aplicar...</option>
                {(project.materialCatalog?.boxTypes || []).map((box) => (
                  <option key={box.id} value={box.id}>
                    {box.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* ESTADO DE RELEVAMIENTO EN LOTE */}
      <div className="space-y-1 bg-white p-2.5 rounded-xl border border-indigo-100 shadow-xs">
        <span className="font-bold text-slate-700 block text-[11px]">Estado de Relevamiento</span>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => handleBatchChangeStatus('existente')}
            className="py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[10px] transition-colors cursor-pointer"
          >
            Existente
          </button>
          <button
            type="button"
            onClick={() => handleBatchChangeStatus('proyectado')}
            className="py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[10px] transition-colors cursor-pointer"
          >
            Proyectado
          </button>
          <button
            type="button"
            onClick={() => handleBatchChangeStatus('a_reemplazar')}
            className="py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[10px] transition-colors cursor-pointer"
          >
            A Reemplazar
          </button>
        </div>
      </div>

      {/* BOTÓN DE ELIMINACIÓN MASIVA */}
      <button
        type="button"
        onClick={handleBatchDelete}
        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 hover:text-rose-700 font-bold text-xs transition-colors cursor-pointer"
      >
        <Trash2 size={13} />
        <span>Eliminar {selectedEntities.length} elementos seleccionados</span>
      </button>
    </div>
    )}
  </div>
  );
};
