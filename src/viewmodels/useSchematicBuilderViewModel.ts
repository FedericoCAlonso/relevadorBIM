/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIEWMODEL: useSchematicBuilderViewModel.ts (Patrón Estricto MVVM)
 * Orquesta el borrador reactivo de la Planilla Generadora de Esquemas:
 * plantillas de ambientes, presets de tamaño, vista previa en tiempo real,
 * contadores rápidos de bocas y materialización atómica sobre el proyecto.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useMemo, useCallback } from 'react';
import { useProjectStore } from './useProjectStore';
import {
  solveSchematicLayout,
  pickBestAttachSideForNewRoom,
  type SchematicRoomDraft
} from '../models/surveying/SchematicBuilder';
import {
  SCHEMATIC_ROOM_TEMPLATES,
  SCHEMATIC_SIZE_PRESETS,
  SCHEMATIC_ATTACH_SIDE_OPTIONS,
  SCHEMATIC_ALIGNMENT_OPTIONS,
  SCHEMATIC_QUICK_OUTLET_OPTIONS,
  ARCHITECTURAL_WALL_CONFIG,
  ARCHITECTURAL_SPACE_CONFIG,
  type SchematicAttachSide,
  type SchematicAlignment
} from '../config/architecturalConfig';

let draftSeq = 0;
function nextDraftId(): string {
  draftSeq += 1;
  return `draft-room-${Date.now().toString(36)}-${draftSeq}`;
}

function buildInitialDrafts(): SchematicRoomDraft[] {
  const livingTemplate = SCHEMATIC_ROOM_TEMPLATES[0];
  return [
    {
      id: nextDraftId(),
      name: livingTemplate.defaultName,
      category: livingTemplate.category,
      widthM: livingTemplate.widthM,
      lengthM: livingTemplate.lengthM,
      wallThicknessM: ARCHITECTURAL_WALL_CONFIG.DEFAULT_THICKNESS_M,
      ceilingHeightM: ARCHITECTURAL_SPACE_CONFIG.DEFAULT_CEILING_HEIGHT_M,
      parentRoomId: null,
      attachSide: 'east',
      alignment: 'start',
      offsetM: 0,
      addDoor: false,
      quickOutlets: livingTemplate.defaultOutlets.map((o) => ({ ...o }))
    }
  ];
}

export function useSchematicBuilderViewModel() {
  const { project, applySchematicDrafts } = useProjectStore();

  const [drafts, setDrafts] = useState<SchematicRoomDraft[]>(() => buildInitialDrafts());
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(() => drafts[0]?.id ?? null);
  const [generatePresumedConduits, setGeneratePresumedConduits] = useState<boolean>(true);
  const [includeQuickOutlets, setIncludeQuickOutlets] = useState<boolean>(true);

  const solvedLayout = useMemo(() => solveSchematicLayout(drafts), [drafts]);

  const overlappingRoomIds = useMemo(() => {
    const ids = new Set<string>();
    for (const pair of solvedLayout.overlaps) {
      ids.add(pair.roomAId);
      ids.add(pair.roomBId);
    }
    return ids;
  }, [solvedLayout.overlaps]);

  const overlapSummaryText = useMemo(() => {
    if (solvedLayout.overlaps.length === 0) return null;
    const pairsLabel = solvedLayout.overlaps
      .slice(0, 2)
      .map((o) => `${o.roomAName} con ${o.roomBName}`)
      .join(', ');
    const extraCount = solvedLayout.overlaps.length - 2;
    const suffix = extraCount > 0 ? ` (+${extraCount})` : '';
    return `Superposición / recorte en L: ${pairsLabel}${suffix} — podés cambiar el lado o dejarlo para recortar en L.`;
  }, [solvedLayout.overlaps]);

  const selectedDraft = useMemo(
    () => drafts.find((d) => d.id === selectedDraftId) ?? drafts[drafts.length - 1] ?? null,
    [drafts, selectedDraftId]
  );

  const addRoomFromTemplate = useCallback(
    (templateId: string, attachSide?: SchematicAttachSide) => {
      const tpl =
        SCHEMATIC_ROOM_TEMPLATES.find((t) => t.id === templateId) || SCHEMATIC_ROOM_TEMPLATES[0];
      setDrafts((prev) => {
        const sameNameCount = prev.filter((d) =>
          d.name.toLowerCase().startsWith(tpl.defaultName.toLowerCase())
        ).length;
        const name = sameNameCount > 0 ? `${tpl.defaultName} ${sameNameCount + 1}` : tpl.defaultName;
        const parentId =
          selectedDraftId && prev.some((d) => d.id === selectedDraftId)
            ? selectedDraftId
            : prev[prev.length - 1]?.id ?? null;

        const resolvedAttachSide: SchematicAttachSide =
          attachSide ??
          (parentId
            ? pickBestAttachSideForNewRoom({
                drafts: prev,
                parentRoomId: parentId,
                widthM: tpl.widthM,
                lengthM: tpl.lengthM,
                wallThicknessM: ARCHITECTURAL_WALL_CONFIG.DEFAULT_THICKNESS_M
              })
            : 'east');

        const newDraft: SchematicRoomDraft = {
          id: nextDraftId(),
          name,
          category: tpl.category,
          widthM: tpl.widthM,
          lengthM: tpl.lengthM,
          wallThicknessM: ARCHITECTURAL_WALL_CONFIG.DEFAULT_THICKNESS_M,
          ceilingHeightM: ARCHITECTURAL_SPACE_CONFIG.DEFAULT_CEILING_HEIGHT_M,
          parentRoomId: parentId,
          attachSide: resolvedAttachSide,
          alignment: 'start',
          offsetM: 0,
          addDoor: Boolean(parentId),
          quickOutlets: tpl.defaultOutlets.map((o) => ({ ...o }))
        };
        setSelectedDraftId(newDraft.id);
        return [...prev, newDraft];
      });
    },
    [selectedDraftId]
  );

  const updateDraft = useCallback(
    (draftId: string, patch: Partial<Omit<SchematicRoomDraft, 'id'>>) => {
      setDrafts((prev) =>
        prev.map((d) => (d.id === draftId ? { ...d, ...patch } : d))
      );
    },
    []
  );

  const removeDraft = useCallback((draftId: string) => {
    setDrafts((prev) => {
      const remaining = prev
        .filter((d) => d.id !== draftId)
        .map((d) =>
          d.parentRoomId === draftId
            ? { ...d, parentRoomId: prev.find((x) => x.id !== draftId)?.id ?? null }
            : d
        );
      setSelectedDraftId((cur) => (cur === draftId ? remaining[remaining.length - 1]?.id ?? null : cur));
      return remaining;
    });
  }, []);

  const applySizePreset = useCallback((draftId: string, presetId: string) => {
    const preset = SCHEMATIC_SIZE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === draftId ? { ...d, widthM: preset.widthM, lengthM: preset.lengthM } : d
      )
    );
  }, []);

  const setAttachSide = useCallback((draftId: string, attachSide: SchematicAttachSide) => {
    updateDraft(draftId, { attachSide });
  }, [updateDraft]);

  const setAlignment = useCallback((draftId: string, alignment: SchematicAlignment) => {
    updateDraft(draftId, { alignment });
  }, [updateDraft]);

  const adjustQuickOutletCount = useCallback(
    (draftId: string, symbolId: string, delta: number) => {
      setDrafts((prev) =>
        prev.map((d) => {
          if (d.id !== draftId) return d;
          const currentList = [...(d.quickOutlets || [])];
          const idx = currentList.findIndex((o) => o.symbolId === symbolId);
          if (idx >= 0) {
            const nextCount = Math.max(0, currentList[idx].count + delta);
            if (nextCount === 0) {
              currentList.splice(idx, 1);
            } else {
              currentList[idx] = { ...currentList[idx], count: nextCount };
            }
          } else if (delta > 0) {
            currentList.push({ symbolId, count: delta });
          }
          return { ...d, quickOutlets: currentList };
        })
      );
    },
    []
  );

  const resetBuilder = useCallback(() => {
    const fresh = buildInitialDrafts();
    setDrafts(fresh);
    setSelectedDraftId(fresh[0]?.id ?? null);
  }, []);

  const commitSchematicToProject = useCallback(() => {
    const preparedDrafts = includeQuickOutlets
      ? drafts
      : drafts.map((d) => ({ ...d, quickOutlets: [] }));
    const res = applySchematicDrafts({
      drafts: preparedDrafts,
      generatePresumedConduits: includeQuickOutlets && generatePresumedConduits
    });
    return res;
  }, [drafts, includeQuickOutlets, generatePresumedConduits, applySchematicDrafts]);

  const activeLevelHasWalls = useMemo(
    () => project.walls.some((w) => w.levelId === project.activeLevelId),
    [project.walls, project.activeLevelId]
  );

  return {
    drafts,
    selectedDraft,
    selectedDraftId,
    setSelectedDraftId,
    solvedLayout,
    overlappingRoomIds,
    overlapSummaryText,
    generatePresumedConduits,
    setGeneratePresumedConduits,
    includeQuickOutlets,
    setIncludeQuickOutlets,
    activeLevelHasWalls,
    catalogs: {
      roomTemplates: SCHEMATIC_ROOM_TEMPLATES,
      sizePresets: SCHEMATIC_SIZE_PRESETS,
      attachSideOptions: SCHEMATIC_ATTACH_SIDE_OPTIONS,
      alignmentOptions: SCHEMATIC_ALIGNMENT_OPTIONS,
      quickOutletOptions: SCHEMATIC_QUICK_OUTLET_OPTIONS
    },
    addRoomFromTemplate,
    updateDraft,
    removeDraft,
    applySizePreset,
    setAttachSide,
    setAlignment,
    adjustQuickOutletCount,
    resetBuilder,
    commitSchematicToProject
  };
}
