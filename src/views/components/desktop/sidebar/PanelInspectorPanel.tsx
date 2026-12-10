/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SUBCOMPONENTE DE VISTA: PanelInspectorPanel.tsx
 * Responsabilidad Única (SRP):
 * Inspector contextual compacto para un Tablero Eléctrico (`Panel`)
 * seleccionado directamente sobre el plano CAD.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React from 'react';
import { Server, SlidersHorizontal, Trash2, Crosshair, Zap } from 'lucide-react';
import type { Panel, Circuit } from '../../../../models/electrical/ElectricalModel';
import { useRelativeReferenceStore } from '../../../../viewmodels/useRelativeReferenceStore';
import { confirmAction } from '../../../../viewmodels/useDialogStore';
import {
  InspectorShell,
  InspectorSection,
  NumericPresetField,
  SegmentedControl
} from '../../common/InspectorPrimitives';
import { FieldPhotoGallery } from '../../common/FieldPhotoGallery';
import { useProjectStore } from '../../../../viewmodels/useProjectStore';
import { getFieldPhotosForTarget } from '../../../../models/surveying/FieldPhoto';

const PANEL_TYPE_OPTIONS: ReadonlyArray<{ readonly id: Panel['type']; readonly label: string }> = [
  { id: 'principal', label: 'Principal (TP)' },
  { id: 'seccional', label: 'Seccional (TS)' }
] as const;

const PANEL_HEIGHT_PRESETS: readonly number[] = [1.20, 1.40, 1.50, 1.70] as const;

interface PanelInspectorPanelProps {
  panel: Panel;
  circuits: ReadonlyArray<Circuit>;
  onUpdatePanel: (panelId: string, updates: Partial<Panel>) => void;
  onDeletePanel: (panelId: string) => void;
  onOpenCircuitsModal?: () => void;
  onClose?: () => void;
}

export const PanelInspectorPanel: React.FC<PanelInspectorPanelProps> = React.memo(
  ({ panel, circuits, onUpdatePanel, onDeletePanel, onOpenCircuitsModal, onClose }) => {
    const panelCircuits = circuits.filter((c) => c.panelId === panel.id);
    const fieldPhotos = useProjectStore((s) => s.project.fieldPhotos);
    const photoCount = getFieldPhotosForTarget(fieldPhotos, 'panel', panel.id).length;

    const handleDelete = async () => {
      const ok = await confirmAction({
        title: `Eliminar tablero "${panel.name}"`,
        message: 'Se quitará el tablero del proyecto.',
        confirmLabel: 'Eliminar'
      });
      if (ok) {
        onDeletePanel(panel.id);
        onClose?.();
      }
    };

    return (
      <InspectorShell
        icon={<Server size={15} className="text-amber-600" />}
        title={panel.name}
        subtitle={`(${panel.x.toFixed(2)}, ${panel.y.toFixed(2)}) m · ${panelCircuits.length} circuitos`}
        onClose={onClose}
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                useRelativeReferenceStore.getState().startForTarget({
                  type: 'panel',
                  id: panel.id
                })
              }
              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
              title="Ubicar tablero desde referencia del plano"
            >
              <Crosshair size={13} />
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
              title="Eliminar tablero"
            >
              <Trash2 size={13} />
            </button>
          </>
        }
      >
        <InspectorSection title="Identificación y Montaje">
          <div>
            <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
              Nombre del Tablero
            </label>
            <input
              type="text"
              value={panel.name}
              onChange={(e) => onUpdatePanel(panel.id, { name: e.target.value })}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <SegmentedControl
            label="Jerarquía"
            options={PANEL_TYPE_OPTIONS}
            value={panel.type}
            onChange={(type) => onUpdatePanel(panel.id, { type })}
          />

          <NumericPresetField
            label="Altura de Montaje (Z)"
            value={panel.heightZ ?? PANEL_HEIGHT_PRESETS[1]}
            min={0.5}
            max={2.4}
            presets={PANEL_HEIGHT_PRESETS}
            onChange={(heightZ) => onUpdatePanel(panel.id, { heightZ })}
          />
        </InspectorSection>

        <InspectorSection
          title="Circuitos Alimentados"
          badge={`${panelCircuits.length}`}
        >
          {panelCircuits.length === 0 ? (
            <p className="text-[11px] text-slate-500">Sin circuitos asignados todavía.</p>
          ) : (
            <div className="space-y-1">
              {panelCircuits.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px]"
                >
                  <span className="flex items-center gap-1.5 font-semibold text-slate-800 truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: c.color }}
                    />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                    {c.wireSectionBaseMM2}mm²
                  </span>
                </div>
              ))}
            </div>
          )}

          {onOpenCircuitsModal && (
            <button
              type="button"
              onClick={onOpenCircuitsModal}
              className="w-full py-1.5 px-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <SlidersHorizontal size={12} />
              <span>Gestionar Tablero y Protecciones</span>
              <Zap size={11} className="text-amber-400" />
            </button>
          )}
        </InspectorSection>

        <InspectorSection
          title="Evidencia Fotográfica"
          badge={photoCount > 0 ? `${photoCount}` : undefined}
        >
          <FieldPhotoGallery
            targetType="panel"
            targetId={panel.id}
            levelId={panel.levelId}
          />
        </InspectorSection>
      </InspectorShell>
    );
  }
);
PanelInspectorPanel.displayName = 'PanelInspectorPanel';
