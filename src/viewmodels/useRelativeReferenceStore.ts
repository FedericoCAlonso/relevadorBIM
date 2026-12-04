/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIEWMODEL STORE: useRelativeReferenceStore.ts
 * Responsabilidad Única (SRP):
 * Estado reactivo del modo interactivo "Ubicar desde Referencia Arbitraria"
 * (`Ancla fija -> Objetivo móvil -> Distancia real`).
 * Evita prop-drilling en inspectores y coordina la interacción directa en el
 * lienzo CAD con Undo/Redo en el ProjectStore.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { create } from 'zustand';
import type { Vector2D } from '../models/architecture/Wall';
import {
  resolveNearestReferenceAnchor,
  resolveTargetReferenceInfo,
  measureCurrentRelativeDistance,
  RELATIVE_AXIS_MODE_OPTIONS,
  type ReferenceAnchor,
  type RelativeTargetRef,
  type RelativeAxisMode
} from '../models/surveying/RelativeReferenceEngine';
import { useProjectStore } from './useProjectStore';

export { RELATIVE_AXIS_MODE_OPTIONS };

export interface RelativeReferenceStoreState {
  isActive: boolean;
  target: RelativeTargetRef | null;
  targetLabel: string;
  targetPoint: Vector2D | null;
  anchor: ReferenceAnchor | null;
  axisMode: RelativeAxisMode;
  distanceInput: string;
  hasHostWall: boolean;

  startForTarget: (target: RelativeTargetRef) => void;
  pickAnchorAtWorldPoint: (worldPos: Vector2D) => void;
  setAxisMode: (mode: RelativeAxisMode) => void;
  setDistanceInput: (val: string) => void;
  confirmApply: () => boolean;
  cancel: () => void;
}

export const useRelativeReferenceStore = create<RelativeReferenceStoreState>((set, get) => ({
  isActive: false,
  target: null,
  targetLabel: '',
  targetPoint: null,
  anchor: null,
  axisMode: 'auto',
  distanceInput: '',
  hasHostWall: false,

  startForTarget: (target) => {
    const { project } = useProjectStore.getState();
    const info = resolveTargetReferenceInfo(target, project);
    if (!info) return;
    set({
      isActive: true,
      target,
      targetLabel: info.label,
      targetPoint: info.point,
      anchor: null,
      axisMode: info.hostWall ? 'along_wall' : 'auto',
      distanceInput: '',
      hasHostWall: Boolean(info.hostWall)
    });
  },

  pickAnchorAtWorldPoint: (worldPos) => {
    const { isActive, target, axisMode } = get();
    if (!isActive || !target) return;

    const { project } = useProjectStore.getState();
    const info = resolveTargetReferenceInfo(target, project);
    if (!info) return;

    const anchor = resolveNearestReferenceAnchor({
      worldPos,
      project,
      levelId: project.activeLevelId,
      excludeTarget: target
    });

    const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
    const currentDist = measureCurrentRelativeDistance({
      anchorPoint: anchor.point,
      targetPoint: info.point,
      axisMode,
      hostWall: info.hostWall,
      verticesMap
    });

    set({
      anchor,
      targetPoint: info.point,
      distanceInput: currentDist.toFixed(2)
    });
  },

  setAxisMode: (axisMode) => {
    const { anchor, target } = get();
    if (!anchor || !target) {
      set({ axisMode });
      return;
    }
    const { project } = useProjectStore.getState();
    const info = resolveTargetReferenceInfo(target, project);
    if (!info) {
      set({ axisMode });
      return;
    }
    const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
    const currentDist = measureCurrentRelativeDistance({
      anchorPoint: anchor.point,
      targetPoint: info.point,
      axisMode,
      hostWall: info.hostWall,
      verticesMap
    });
    set({ axisMode, distanceInput: currentDist.toFixed(2) });
  },

  setDistanceInput: (distanceInput) => set({ distanceInput }),

  confirmApply: () => {
    const { isActive, target, anchor, distanceInput, axisMode } = get();
    if (!isActive || !target || !anchor) return false;

    const parsed = parseFloat(distanceInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) return false;

    useProjectStore.getState().positionEntityByRelativeReference({
      target,
      anchorPoint: anchor.point,
      targetDistanceM: parsed,
      axisMode
    });

    set({
      isActive: false,
      target: null,
      targetLabel: '',
      targetPoint: null,
      anchor: null,
      distanceInput: '',
      hasHostWall: false
    });
    return true;
  },

  cancel: () =>
    set({
      isActive: false,
      target: null,
      targetLabel: '',
      targetPoint: null,
      anchor: null,
      distanceInput: '',
      hasHostWall: false
    })
}));
