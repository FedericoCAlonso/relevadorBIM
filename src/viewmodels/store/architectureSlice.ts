/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIEWMODEL STORE SLICE: architectureSlice.ts
 * Responsabilidad Única (SRP):
 * Operaciones de dominio arquitectónico, geométrico y estructural:
 * trazado y edición de muros/vértices, aberturas, columnas, vigas,
 * autodetección planar de ambientes (`findEnclosedCycles`) y cotas libres.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { Wall, WallVertex, Vector2D, WallJustification } from '../../models/architecture/Wall';
import {
  getWallVector,
  getWallLength,
  getWallLeftNormal,
  getWallSideOffsets,
  calculateVisibleFaceCompensation
} from '../../models/architecture/Wall';
import { ARCHITECTURAL_WALL_CONFIG, EXTERIOR_ZONE_PRESETS } from '../../config/architecturalConfig';
import { CAD_SNAP_CONFIG } from '../../config/appCadConfig';
import type { Opening } from '../../models/architecture/Opening';
import type { Space } from '../../models/architecture/Space';
import { findEnclosedCycles } from '../../models/architecture/Space';
import { translateSpace } from '../../models/architecture/SpaceMoveEngine';
import { deleteSpaceFromProject } from '../../models/architecture/SpaceDeleteEngine';
import { pruneFieldPhotosForTarget } from '../../models/surveying/FieldPhoto';
import { materializeSchematicIntoProject } from '../../models/surveying/SchematicBuilder';
import { applyRelativeReferencePosition } from '../../models/surveying/RelativeReferenceEngine';
import { resizeSpaceOrthogonal as resizeSpaceOrthogonalHelper } from '../../models/architecture/SpaceOrthogonalResize';
import { adjustOpeningOnWallResize } from '../../models/architecture/WallSnapEngine';
import {
  chamferWallCorner,
  curveWallWithSagitta
} from '../../models/architecture/WallGeometryTransformEngine';
import type { StructuralColumn, StructuralBeam } from '../../models/architecture/StructuralElement';
import type { VerticalPortal } from '../../models/architecture/VerticalPortal';
import {
  generateUniqueId,
  type ArchitectureSlice,
  type StoreGet,
  type StoreSet
} from './storeTypes';

export function createArchitectureSlice(set: StoreSet, get: StoreGet): ArchitectureSlice {
  return {
    selectedWallAnchorMode: 'start',
    setSelectedWallAnchorMode: (mode) => set({ selectedWallAnchorMode: mode }),

    addWallFromAnchor: ({
      startVertexId,
      startCoord,
      lengthM,
      angleDeg,
      thickness = ARCHITECTURAL_WALL_CONFIG.DEFAULT_THICKNESS_M,
      justification = 'interior',
      referenceOrigin = 'visible_face',
      measurementReference
    }) => {
      const { project } = get();
      if (lengthM <= 0) return null;

      let vStart: WallVertex | undefined;

      if (startVertexId) {
        vStart = project.vertices.find((v) => v.id === startVertexId);
      } else if (startCoord) {
        vStart = {
          id: generateUniqueId('v-start'),
          x: Number(startCoord.x.toFixed(3)),
          y: Number(startCoord.y.toFixed(3))
        };
      }

      if (!vStart) return null;

      const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));

      // Muro anfitrión existente en el vértice de anclaje (solo del nivel activo)
      const activeLevelWalls = project.walls.filter((w) => w.levelId === project.activeLevelId);
      let hostWall: Wall | undefined;
      if (startVertexId) {
        const selectedId = get().selectedEntity?.id;
        if (selectedId) {
          hostWall = activeLevelWalls.find(
            (w) =>
              w.id === selectedId &&
              (w.endVertexId === startVertexId || w.startVertexId === startVertexId)
          );
        }
        if (!hostWall) {
          const incidentWalls = activeLevelWalls.filter(
            (w) => w.endVertexId === startVertexId || w.startVertexId === startVertexId
          );
          hostWall = incidentWalls.find((w) => w.endVertexId === startVertexId) || incidentWalls[0];
        }
      }

      // La justificación física de la pared derivada se alinea con el muro anfitrión
      // para garantizar un empalme en esquina limpio, enrasado y sin desplazamientos laterales erróneos.
      const physicalJustification: WallJustification = hostWall
        ? (hostWall.justification ?? 'interior')
        : (justification ?? 'interior');

      // Compensación métrica según la referencia de medida seleccionada ('interior' | 'center' | 'exterior')
      let effectiveLengthM = lengthM;
      if (startVertexId && hostWall) {
        const measRef: WallJustification =
          measurementReference ||
          (referenceOrigin === 'center' || referenceOrigin === 'axis'
            ? 'center'
            : referenceOrigin === 'exterior'
            ? 'exterior'
            : referenceOrigin === 'interior' || referenceOrigin === 'visible_face'
            ? 'interior'
            : (justification as WallJustification) || 'interior');

        const compensation = calculateVisibleFaceCompensation({
          hostWall,
          anchorVertexId: startVertexId,
          targetAngleDeg: angleDeg,
          measurementReference: measRef,
          verticesMap
        });
        effectiveLengthM = Number((lengthM + compensation).toFixed(3));
      }

      const rad = (angleDeg * Math.PI) / 180;
      let targetEndX = vStart.x + Math.cos(rad) * effectiveLengthM;
      let targetEndY = vStart.y + Math.sin(rad) * effectiveLengthM;

      const SNAP_TOLERANCE = CAD_SNAP_CONFIG.VERTEX_TOLERANCE_M;
      // Limitar el snap de vértices exclusivamente al nivel activo para no compartir vértices entre plantas
      const activeLevelVertexIds = new Set<string>();
      for (const w of activeLevelWalls) {
        activeLevelVertexIds.add(w.startVertexId);
        activeLevelVertexIds.add(w.endVertexId);
      }
      let vEnd = project.vertices.find(
        (v) =>
          v.id !== vStart?.id &&
          activeLevelVertexIds.has(v.id) &&
          Math.hypot(v.x - targetEndX, v.y - targetEndY) <= SNAP_TOLERANCE
      );

      // Si no cayó sobre un vértice existente, verificar si aterriza sobre una pared existente (empalme en T / cierre contra muro)
      if (!vEnd) {
        const candidateWalls = project.walls.filter(
          (w) =>
            w.levelId === project.activeLevelId &&
            w.startVertexId !== vStart?.id &&
            w.endVertexId !== vStart?.id
        );

        let bestDist = Infinity;
        let bestProj: { x: number; y: number } | null = null;
        let snapCornerVertex: WallVertex | null = null;

        for (const wall of candidateWalls) {
          const wStart = verticesMap.get(wall.startVertexId);
          const wEnd = verticesMap.get(wall.endVertexId);
          if (!wStart || !wEnd) continue;

          const dx = wEnd.x - wStart.x;
          const dy = wEnd.y - wStart.y;
          const lenSq = dx * dx + dy * dy;
          if (lenSq < 1e-6) continue;

          let t = ((targetEndX - wStart.x) * dx + (targetEndY - wStart.y) * dy) / lenSq;
          t = Math.max(0, Math.min(1, t));
          const proj = { x: wStart.x + t * dx, y: wStart.y + t * dy };
          const dist = Math.hypot(targetEndX - proj.x, targetEndY - proj.y);

          const wallLen = Math.sqrt(lenSq);
          const distFromStart = t * wallLen;
          const distFromEnd = (1 - t) * wallLen;

          if (dist <= CAD_SNAP_CONFIG.WALL_SLIDE_TOLERANCE_M && dist < bestDist) {
            bestDist = dist;
            bestProj = proj;
            if (distFromStart <= CAD_SNAP_CONFIG.VERTEX_TOLERANCE_M) {
              snapCornerVertex = wStart;
            } else if (distFromEnd <= CAD_SNAP_CONFIG.VERTEX_TOLERANCE_M) {
              snapCornerVertex = wEnd;
            } else {
              snapCornerVertex = null;
            }
          }
        }

        if (snapCornerVertex) {
          vEnd = snapCornerVertex;
        } else if (bestProj) {
          targetEndX = Number(bestProj.x.toFixed(3));
          targetEndY = Number(bestProj.y.toFixed(3));
        }
      }

      const isNewStartVertex = !project.vertices.some((v) => v.id === vStart?.id);
      const isNewEndVertex = !vEnd;

      if (!vEnd) {
        vEnd = {
          id: generateUniqueId('v-end'),
          x: Number(targetEndX.toFixed(3)),
          y: Number(targetEndY.toFixed(3))
        };
      }

      const newWall: Wall = {
        id: generateUniqueId('w'),
        levelId: project.activeLevelId,
        startVertexId: vStart.id,
        endVertexId: vEnd.id,
        thickness,
        height: 2.8,
        justification: physicalJustification
      };

      const updatedVertices = [...project.vertices];
      if (isNewStartVertex) updatedVertices.push(vStart);
      if (isNewEndVertex) updatedVertices.push(vEnd);

      set({
        project: {
          ...project,
          vertices: updatedVertices,
          walls: [...project.walls, newWall],
          meta: { ...project.meta, updatedAt: Date.now() }
        },
        activeAnchorVertexId: vEnd.id,
        selectedEntity: { type: 'wall', id: newWall.id }
      });

      get().autoDetectSpaces();

      return { wall: newWall, endVertexId: vEnd.id };
    },

    addBranchWallFromOffset: ({
      hostWallId,
      referenceVertexId,
      offsetM,
      branchLengthM,
      side,
      thickness = 0.15,
      justification = 'interior'
    }) => {
      const { project } = get();
      const hostWall = project.walls.find((w) => w.id === hostWallId);
      if (!hostWall || branchLengthM <= 0) return null;

      const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
      const vStart = verticesMap.get(hostWall.startVertexId);
      const vEnd = verticesMap.get(hostWall.endVertexId);
      if (!vStart || !vEnd) return null;

      const wallVec = getWallVector(hostWall, verticesMap);
      const wallLen = getWallLength(hostWall, verticesMap);
      if (wallLen === 0) return null;

      const uWall = { x: wallVec.x / wallLen, y: wallVec.y / wallLen };
      const leftNormal = getWallLeftNormal(hostWall, verticesMap);
      const uBranch = side === 'left' ? leftNormal : { x: -leftNormal.x, y: -leftNormal.y };

      const isFromStart = referenceVertexId === hostWall.startVertexId;
      const rootPoint: Vector2D = isFromStart
        ? { x: vStart.x + uWall.x * offsetM, y: vStart.y + uWall.y * offsetM }
        : { x: vEnd.x - uWall.x * offsetM, y: vEnd.y - uWall.y * offsetM };

      // Para un empalme en T, compensar la luz libre desde la cara vista del muro anfitrión
      const { leftOffset, rightOffset } = getWallSideOffsets(hostWall);
      const faceOffsetM = side === 'left' ? Math.max(0, leftOffset) : Math.abs(Math.min(0, rightOffset));
      const effectiveBranchLengthM = Number((branchLengthM + faceOffsetM).toFixed(3));

      const endPoint: Vector2D = {
        x: rootPoint.x + uBranch.x * effectiveBranchLengthM,
        y: rootPoint.y + uBranch.y * effectiveBranchLengthM
      };

      const branchRootVertex: WallVertex = {
        id: generateUniqueId('v-tee-root'),
        x: Number(rootPoint.x.toFixed(3)),
        y: Number(rootPoint.y.toFixed(3))
      };

      const branchEndVertex: WallVertex = {
        id: generateUniqueId('v-tee-end'),
        x: Number(endPoint.x.toFixed(3)),
        y: Number(endPoint.y.toFixed(3))
      };

      const branchWall: Wall = {
        id: generateUniqueId('w-branch'),
        levelId: project.activeLevelId,
        startVertexId: branchRootVertex.id,
        endVertexId: branchEndVertex.id,
        thickness,
        height: hostWall.height,
        justification: hostWall.justification ?? justification ?? 'interior'
      };

      set({
        project: {
          ...project,
          vertices: [...project.vertices, branchRootVertex, branchEndVertex],
          walls: [...project.walls, branchWall],
          meta: { ...project.meta, updatedAt: Date.now() }
        },
        activeAnchorVertexId: branchEndVertex.id,
        selectedEntity: { type: 'wall', id: branchWall.id }
      });

      get().autoDetectSpaces();

      return branchWall;
    },

    addOpeningReferenced: ({
      hostWallId,
      referenceVertexId,
      offsetToJambM,
      widthM,
      type,
      swing = 'left_in',
      label
    }) => {
      const { project } = get();
      const hostWall = project.walls.find((w) => w.id === hostWallId);
      if (!hostWall || widthM <= 0) return null;

      const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
      const wallLen = getWallLength(hostWall, verticesMap);

      const isFromStart = referenceVertexId === hostWall.startVertexId;
      const distanceAlongWall = isFromStart
        ? offsetToJambM
        : Math.max(0, wallLen - offsetToJambM - widthM);

      const newOpening: Opening = {
        id: generateUniqueId('open'),
        wallId: hostWall.id,
        type,
        width: widthM,
        height: type === 'door' ? 2.05 : 1.1,
        sill: type === 'door' ? 0.0 : 0.9,
        distanceAlongWall: Number(distanceAlongWall.toFixed(3)),
        swing,
        label: label || (type === 'door' ? 'P' : 'V')
      };

      set({
        project: {
          ...project,
          openings: [...project.openings, newOpening],
          meta: { ...project.meta, updatedAt: Date.now() }
        },
        selectedEntity: { type: 'opening', id: newOpening.id }
      });

      return newOpening;
    },

    addOpeningDirect: (params) => {
      const { project } = get();
      const hostWall = project.walls.find((w) => w.id === params.wallId);
      if (!hostWall || params.width <= 0) return null;

      const newOpening: Opening = {
        id: generateUniqueId('open'),
        wallId: hostWall.id,
        type: params.type,
        width: params.width,
        height: params.height,
        sill: params.sill,
        distanceAlongWall: Number(params.distanceAlongWall.toFixed(3)),
        swing: params.swing ?? (params.type === 'door' ? 'left_in' : 'sliding'),
        label:
          params.label ||
          (params.type === 'door' ? 'P' : params.type === 'window' ? 'V' : 'Paso'),
        presetId: params.presetId
      };

      set({
        project: {
          ...project,
          openings: [...project.openings, newOpening],
          meta: { ...project.meta, updatedAt: Date.now() }
        },
        selectedEntity: { type: 'opening', id: newOpening.id }
      });

      return newOpening;
    },

    updateWall: (wallId, updates) => {
      set((state) => ({
        project: {
          ...state.project,
          walls: state.project.walls.map((w) => (w.id === wallId ? { ...w, ...updates } : w)),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        }
      }));
    },

    batchUpdateWalls: (wallIds, updates) => {
      if (wallIds.length === 0 || Object.keys(updates).length === 0) return;
      const targetIds = new Set(wallIds);
      set((state) => ({
        project: {
          ...state.project,
          walls: state.project.walls.map((w) =>
            targetIds.has(w.id) ? { ...w, ...updates } : w
          ),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        }
      }));
    },

    batchUpdateWallLengths: (wallIds, targetLengthM, mode = 'absolute') => {
      if (wallIds.length === 0) return;
      const { project } = get();
      const verticesMap = new Map(project.vertices.map((v) => [v.id, { ...v }]));
      let updatedOpenings = [...project.openings];

      for (const wallId of wallIds) {
        const wall = project.walls.find((w) => w.id === wallId);
        if (!wall) continue;

        const vStart = verticesMap.get(wall.startVertexId);
        const vEnd = verticesMap.get(wall.endVertexId);
        if (!vStart || !vEnd) continue;

        const currentDx = vEnd.x - vStart.x;
        const currentDy = vEnd.y - vStart.y;
        const currentLen = Math.hypot(currentDx, currentDy);
        if (currentLen === 0) continue;

        const newLength =
          mode === 'delta'
            ? Math.max(0.10, currentLen + targetLengthM)
            : targetLengthM;

        if (newLength <= 0) continue;

        const ratio = newLength / currentLen;
        const newEndX = Number((vStart.x + currentDx * ratio).toFixed(3));
        const newEndY = Number((vStart.y + currentDy * ratio).toFixed(3));

        vEnd.x = newEndX;
        vEnd.y = newEndY;

        updatedOpenings = updatedOpenings.map((op) => {
          if (op.wallId !== wallId) return op;
          const adjustedDistance = adjustOpeningOnWallResize({
            opening: op,
            draggedEnd: 'end',
            oldLength: currentLen,
            newLength
          });
          return { ...op, distanceAlongWall: adjustedDistance };
        });
      }

      const updatedVertices = project.vertices.map((v) => {
        const mod = verticesMap.get(v.id);
        return mod ? { ...v, x: mod.x, y: mod.y } : v;
      });

      set({
        project: {
          ...project,
          vertices: updatedVertices,
          openings: updatedOpenings,
          meta: { ...project.meta, updatedAt: Date.now() }
        }
      });

      get().autoDetectSpaces();
    },

    batchDeleteWalls: (wallIds) => {
      if (wallIds.length === 0) return;
      const targetIds = new Set(wallIds);
      set((state) => {
        const remainingWalls = state.project.walls.filter((w) => !targetIds.has(w.id));
        const usedVertexIds = new Set<string>();
        remainingWalls.forEach((w) => {
          usedVertexIds.add(w.startVertexId);
          usedVertexIds.add(w.endVertexId);
        });
        const remainingVertices = state.project.vertices.filter((v) => usedVertexIds.has(v.id));
        const remainingOpenings = state.project.openings.filter((op) => !targetIds.has(op.wallId));
        const cleanedElements = state.project.electricalElements.map((el) =>
          el.wallId && targetIds.has(el.wallId)
            ? { ...el, wallId: null, wallOffset: undefined }
            : el
        );
        const cleanedPanels = (state.project.panels || []).map((p) =>
          p.wallId && targetIds.has(p.wallId)
            ? { ...p, wallId: null, wallOffset: undefined }
            : p
        );
        return {
          project: {
            ...state.project,
            walls: remainingWalls,
            vertices: remainingVertices,
            openings: remainingOpenings,
            electricalElements: cleanedElements,
            panels: cleanedPanels,
            meta: { ...state.project.meta, updatedAt: Date.now() }
          },
          selectedEntities: state.selectedEntities.filter((e) => !targetIds.has(e.id)),
          selectedEntity:
            state.selectedEntity && targetIds.has(state.selectedEntity.id)
              ? null
              : state.selectedEntity
        };
      });
      get().autoDetectSpaces();
    },

    updateWallLength: (wallId, newLengthM, anchorMode) => {
      const { project } = get();
      const wall = project.walls.find((w) => w.id === wallId);
      if (!wall || newLengthM <= 0) return;

      const vStart = project.vertices.find((v) => v.id === wall.startVertexId);
      const vEnd = project.vertices.find((v) => v.id === wall.endVertexId);
      if (!vStart || !vEnd) return;

      const currentDx = vEnd.x - vStart.x;
      const currentDy = vEnd.y - vStart.y;
      const currentLen = Math.hypot(currentDx, currentDy);
      if (currentLen === 0) return;

      // Resolver el modo de anclaje (prioridad: explícito -> modo seleccionado en el store -> 'start')
      let resolvedAnchor: 'start' | 'end' | 'center' = 'start';
      if (anchorMode === 'start' || anchorMode === 'end' || anchorMode === 'center') {
        resolvedAnchor = anchorMode;
      } else if (typeof anchorMode === 'string') {
        if (anchorMode === wall.endVertexId) resolvedAnchor = 'end';
        else if (anchorMode === wall.startVertexId) resolvedAnchor = 'start';
      } else {
        resolvedAnchor = get().selectedWallAnchorMode || 'start';
      }

      const dirX = currentDx / currentLen;
      const dirY = currentDy / currentLen;

      let newStartX = vStart.x;
      let newStartY = vStart.y;
      let newEndX = vEnd.x;
      let newEndY = vEnd.y;
      let draggedEndForOpenings: 'start' | 'end' = 'end';

      if (resolvedAnchor === 'start') {
        // vStart queda fijo, vEnd se desplaza
        newEndX = Number((vStart.x + dirX * newLengthM).toFixed(3));
        newEndY = Number((vStart.y + dirY * newLengthM).toFixed(3));
        draggedEndForOpenings = 'end';
      } else if (resolvedAnchor === 'end') {
        // vEnd queda fijo, vStart se desplaza
        newStartX = Number((vEnd.x - dirX * newLengthM).toFixed(3));
        newStartY = Number((vEnd.y - dirY * newLengthM).toFixed(3));
        draggedEndForOpenings = 'start';
      } else if (resolvedAnchor === 'center') {
        // Centro queda fijo, ambos se desplazan simétricamente
        const midX = (vStart.x + vEnd.x) / 2;
        const midY = (vStart.y + vEnd.y) / 2;
        const halfLen = newLengthM / 2;
        newStartX = Number((midX - dirX * halfLen).toFixed(3));
        newStartY = Number((midY - dirY * halfLen).toFixed(3));
        newEndX = Number((midX + dirX * halfLen).toFixed(3));
        newEndY = Number((midY + dirY * halfLen).toFixed(3));
        draggedEndForOpenings = 'end';
      }

      // Reajustar aberturas en la pared
      const updatedOpenings = project.openings.map((op) => {
        if (op.wallId !== wallId) return op;
        const adjustedDistance = adjustOpeningOnWallResize({
          opening: op,
          draggedEnd: draggedEndForOpenings,
          oldLength: currentLen,
          newLength: newLengthM
        });
        return { ...op, distanceAlongWall: adjustedDistance };
      });

      set({
        project: {
          ...project,
          vertices: project.vertices.map((v) => {
            if (v.id === vStart.id) return { ...v, x: newStartX, y: newStartY };
            if (v.id === vEnd.id) return { ...v, x: newEndX, y: newEndY };
            return v;
          }),
          openings: updatedOpenings,
          meta: { ...project.meta, updatedAt: Date.now() }
        }
      });
      get().autoDetectSpaces();
    },

    updateVertexPosition: (vertexId, newPos, options) => {
      const currentVertex = get().project.vertices.find((v) => v.id === vertexId);
      if (!currentVertex || currentVertex.isPinned) return;

      set((state) => ({
        project: {
          ...state.project,
          vertices: state.project.vertices.map((v) =>
            v.id === vertexId
              ? { ...v, x: Number(newPos.x.toFixed(3)), y: Number(newPos.y.toFixed(3)) }
              : v
          ),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        ...(options?.skipHistory ? { _skipHistory: true } : {})
      }));
    },

    toggleVertexPin: (vertexId) => {
      set((state) => ({
        project: {
          ...state.project,
          vertices: state.project.vertices.map((v) =>
            v.id === vertexId ? { ...v, isPinned: !v.isPinned } : v
          ),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        }
      }));
    },

    splitSharedVertexForWall: (wallId, vertexId, options) => {
      const { project } = get();
      const wall = project.walls.find((w) => w.id === wallId);
      if (!wall) return vertexId;

      const sharingWalls = project.walls.filter(
        (w) => w.startVertexId === vertexId || w.endVertexId === vertexId
      );

      if (sharingWalls.length <= 1) return vertexId;

      const oldVertex = project.vertices.find((v) => v.id === vertexId);
      if (!oldVertex) return vertexId;

      const newVertexId = `vert_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const newVertex: WallVertex = {
        id: newVertexId,
        x: oldVertex.x,
        y: oldVertex.y
      };

      const isStart = wall.startVertexId === vertexId;
      const updatedWalls = project.walls.map((w) =>
        w.id === wallId
          ? {
              ...w,
              startVertexId: isStart ? newVertexId : w.startVertexId,
              endVertexId: !isStart ? newVertexId : w.endVertexId
            }
          : w
      );

      set({
        project: {
          ...project,
          vertices: [...project.vertices, newVertex],
          walls: updatedWalls,
          meta: { ...project.meta, updatedAt: Date.now() }
        },
        ...(options?.skipHistory ? { _skipHistory: true } : {})
      });

      return newVertexId;
    },

    detachWallEndpoint: (wallId, vertexId) => {
      const { project } = get();
      const wall = project.walls.find((w) => w.id === wallId);
      if (!wall) return vertexId;

      const isStart = wall.startVertexId === vertexId;
      const isEnd = wall.endVertexId === vertexId;
      if (!isStart && !isEnd) return vertexId;

      const sharingWalls = project.walls.filter(
        (w) => w.startVertexId === vertexId || w.endVertexId === vertexId
      );
      if (sharingWalls.length <= 1) return vertexId;

      const oldVertex = project.vertices.find((v) => v.id === vertexId);
      const otherVertexId = isStart ? wall.endVertexId : wall.startVertexId;
      const otherVertex = project.vertices.find((v) => v.id === otherVertexId);
      if (!oldVertex || !otherVertex) return vertexId;

      const dx = otherVertex.x - oldVertex.x;
      const dy = otherVertex.y - oldVertex.y;
      const wallLen = Math.hypot(dx, dy);
      // Separar visual y topológicamente por encima de la tolerancia de snap de esquina (sin encoger por debajo de 20 cm)
      const desiredPullM = CAD_SNAP_CONFIG.VERTEX_TOLERANCE_M + 0.05;
      const pullM = wallLen > 0.35 ? Math.min(desiredPullM, wallLen - 0.2) : 0;
      const ux = wallLen > 1e-4 ? dx / wallLen : 0;
      const uy = wallLen > 1e-4 ? dy / wallLen : 0;

      const newVertexId = `vert_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const newVertex: WallVertex = {
        id: newVertexId,
        x: Number((oldVertex.x + ux * pullM).toFixed(3)),
        y: Number((oldVertex.y + uy * pullM).toFixed(3))
      };

      const newLength = Math.max(0.2, wallLen - pullM);
      const draggedEnd: 'start' | 'end' = isStart ? 'start' : 'end';

      const updatedWalls = project.walls.map((w) =>
        w.id === wallId
          ? {
              ...w,
              startVertexId: isStart ? newVertexId : w.startVertexId,
              endVertexId: isEnd ? newVertexId : w.endVertexId
            }
          : w
      );

      const updatedOpenings =
        pullM > 0
          ? project.openings.map((op) => {
              if (op.wallId !== wallId) return op;
              const adjustedDistance = adjustOpeningOnWallResize({
                opening: op,
                draggedEnd,
                oldLength: wallLen,
                newLength
              });
              return { ...op, distanceAlongWall: adjustedDistance };
            })
          : project.openings;

      set({
        project: {
          ...project,
          vertices: [...project.vertices, newVertex],
          walls: updatedWalls,
          openings: updatedOpenings,
          meta: { ...project.meta, updatedAt: Date.now() }
        },
        activeAnchorVertexId: newVertexId
      });

      get().autoDetectSpaces();
      return newVertexId;
    },

    commitWallVertexDrag: ({
      wallId,
      draggedVertexId,
      newPos,
      mergeWithVertexId,
      draggedEnd,
      oldLength,
      initialProjectSnapshot
    }) => {
      const { project, activeAnchorVertexId } = get();
      const targetVertex = project.vertices.find((v) => v.id === draggedVertexId);
      if (!targetVertex) return;
      if (targetVertex.isPinned) {
        if (initialProjectSnapshot) {
          set({ project: initialProjectSnapshot, _skipHistory: true });
        }
        return;
      }

      // Capturar longitudes previas de TODOS los muros conectados al vértice arrastrado
      const baselineProject = initialProjectSnapshot ?? project;
      const baselineVerticesMap = new Map(baselineProject.vertices.map((v) => [v.id, v]));
      const affectedWallsInfo = new Map<
        string,
        { end: 'start' | 'end'; oldLen: number }
      >();

      for (const w of project.walls) {
        if (w.startVertexId !== draggedVertexId && w.endVertexId !== draggedVertexId) continue;
        const end: 'start' | 'end' = w.startVertexId === draggedVertexId ? 'start' : 'end';
        let baseLen = 0;
        if (wallId && w.id === wallId && typeof oldLength === 'number') {
          baseLen = oldLength;
        } else {
          const baseWall = baselineProject.walls.find((bw) => bw.id === w.id) ?? w;
          const bStart = baselineVerticesMap.get(baseWall.startVertexId);
          const bEnd = baselineVerticesMap.get(baseWall.endVertexId);
          if (bStart && bEnd) {
            baseLen = Math.hypot(bEnd.x - bStart.x, bEnd.y - bStart.y);
          }
        }
        affectedWallsInfo.set(w.id, {
          end: wallId && w.id === wallId && draggedEnd ? draggedEnd : end,
          oldLen: baseLen
        });
      }

      let updatedVertices = [...project.vertices];
      let updatedWalls = [...project.walls];
      let nextAnchorVertexId = activeAnchorVertexId;
      const droppedWallIds = new Set<string>();

      if (mergeWithVertexId && mergeWithVertexId !== draggedVertexId) {
        updatedWalls = updatedWalls
          .map((w) => {
            if (w.startVertexId !== draggedVertexId && w.endVertexId !== draggedVertexId) return w;
            return {
              ...w,
              startVertexId: w.startVertexId === draggedVertexId ? mergeWithVertexId : w.startVertexId,
              endVertexId: w.endVertexId === draggedVertexId ? mergeWithVertexId : w.endVertexId
            };
          })
          .filter((w) => {
            if (w.startVertexId === w.endVertexId) {
              droppedWallIds.add(w.id);
              return false;
            }
            return true;
          });

        // Deduplicar muros que quedaron sobre exactamente el mismo par de vértices en el mismo nivel
        const seenEdges = new Set<string>();
        updatedWalls = updatedWalls.filter((w) => {
          const k =
            w.startVertexId < w.endVertexId
              ? `${w.levelId}:${w.startVertexId}--${w.endVertexId}`
              : `${w.levelId}:${w.endVertexId}--${w.startVertexId}`;
          if (seenEdges.has(k)) {
            droppedWallIds.add(w.id);
            return false;
          }
          seenEdges.add(k);
          return true;
        });

        const isOldVertexUsed = updatedWalls.some(
          (w) => w.startVertexId === draggedVertexId || w.endVertexId === draggedVertexId
        );
        if (!isOldVertexUsed) {
          updatedVertices = updatedVertices.filter((v) => v.id !== draggedVertexId);
        }
        if (nextAnchorVertexId === draggedVertexId) {
          nextAnchorVertexId = mergeWithVertexId;
        }
      } else {
        updatedVertices = updatedVertices.map((v) =>
          v.id === draggedVertexId
            ? { ...v, x: Number(newPos.x.toFixed(3)), y: Number(newPos.y.toFixed(3)) }
            : v
        );
      }

      const verticesMap = new Map(updatedVertices.map((v) => [v.id, v]));
      const updatedOpenings = project.openings
        .filter((op) => !droppedWallIds.has(op.wallId))
        .map((op) => {
          const info = affectedWallsInfo.get(op.wallId);
          if (!info) return op;
          const uw = updatedWalls.find((w) => w.id === op.wallId);
          if (!uw) return op;
          const vStart = verticesMap.get(uw.startVertexId);
          const vEnd = verticesMap.get(uw.endVertexId);
          if (!vStart || !vEnd) return op;
          const newLength = Math.hypot(vEnd.x - vStart.x, vEnd.y - vStart.y);
          const adjustedDistance = adjustOpeningOnWallResize({
            opening: op,
            draggedEnd: info.end,
            oldLength: info.oldLen,
            newLength
          });
          return { ...op, distanceAlongWall: adjustedDistance };
        });

      if (initialProjectSnapshot) {
        // Restaurar estado base pre-drag sin historial para que el commit siguiente
        // capture exactamente 1 snapshot atómico en undoStack y persista 1 sola vez.
        set({
          project: initialProjectSnapshot,
          _skipHistory: true
        });
      }

      set({
        project: {
          ...project,
          vertices: updatedVertices,
          walls: updatedWalls,
          openings: updatedOpenings,
          meta: { ...project.meta, updatedAt: Date.now() }
        },
        activeAnchorVertexId: nextAnchorVertexId
      });

      get().autoDetectSpaces();
    },

    rotateWall: (wallId, deltaAngleDeg) => {
      const { project } = get();
      const wall = project.walls.find((w) => w.id === wallId);
      if (!wall) return;

      const vStart = project.vertices.find((v) => v.id === wall.startVertexId);
      const vEnd = project.vertices.find((v) => v.id === wall.endVertexId);
      if (!vStart || !vEnd) return;

      const currentDx = vEnd.x - vStart.x;
      const currentDy = vEnd.y - vStart.y;
      const currentLen = Math.hypot(currentDx, currentDy);
      const currentAngle = Math.atan2(currentDy, currentDx);
      const deltaRad = (deltaAngleDeg * Math.PI) / 180;
      const newAngle = currentAngle + deltaRad;

      const newEndX = vStart.x + Math.cos(newAngle) * currentLen;
      const newEndY = vStart.y + Math.sin(newAngle) * currentLen;

      set({
        project: {
          ...project,
          vertices: project.vertices.map((v) =>
            v.id === vEnd.id
              ? { ...v, x: Number(newEndX.toFixed(3)), y: Number(newEndY.toFixed(3)) }
              : v
          ),
          meta: { ...project.meta, updatedAt: Date.now() }
        }
      });
      get().autoDetectSpaces();
    },

    invertWallDirection: (wallId) => {
      set((state) => ({
        project: {
          ...state.project,
          walls: state.project.walls.map((w) =>
            w.id === wallId ? { ...w, startVertexId: w.endVertexId, endVertexId: w.startVertexId } : w
          ),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        }
      }));
    },

    deleteWall: (wallId) => {
      const { project } = get();
      const targetWall = project.walls.find((w) => w.id === wallId);
      if (!targetWall) return;

      const remainingWalls = project.walls.filter((w) => w.id !== wallId);

      const isStartUsed = remainingWalls.some(
        (w) =>
          w.startVertexId === targetWall.startVertexId || w.endVertexId === targetWall.startVertexId
      );
      const isEndUsed = remainingWalls.some(
        (w) => w.startVertexId === targetWall.endVertexId || w.endVertexId === targetWall.endVertexId
      );

      let updatedVertices = project.vertices;
      if (!isStartUsed) {
        updatedVertices = updatedVertices.filter((v) => v.id !== targetWall.startVertexId);
      }
      if (!isEndUsed) {
        updatedVertices = updatedVertices.filter((v) => v.id !== targetWall.endVertexId);
      }

      let newAnchor = get().activeAnchorVertexId;
      if (newAnchor === targetWall.startVertexId || newAnchor === targetWall.endVertexId) {
        newAnchor = updatedVertices[updatedVertices.length - 1]?.id || null;
      }

      set({
        project: {
          ...project,
          vertices: updatedVertices,
          walls: remainingWalls,
          openings: project.openings.filter((o) => o.wallId !== wallId),
          electricalElements: project.electricalElements.map((el) =>
            el.wallId === wallId ? { ...el, wallId: null, wallOffset: undefined } : el
          ),
          panels: (project.panels || []).map((p) =>
            p.wallId === wallId ? { ...p, wallId: null, wallOffset: undefined } : p
          ),
          meta: { ...project.meta, updatedAt: Date.now() }
        },
        activeAnchorVertexId: newAnchor,
        selectedEntity: get().selectedEntity?.id === wallId ? null : get().selectedEntity,
        selectedEntities: get().selectedEntities.filter((e) => e.id !== wallId)
      });

      get().autoDetectSpaces();
    },

    undoLastWall: () => {
      const { undoStack, undo } = get();
      if (undoStack && undoStack.length > 0) {
        undo();
        return;
      }

      const { project } = get();
      if (project.walls.length === 0) return;

      const lastWall = project.walls[project.walls.length - 1];
      const remainingWalls = project.walls.slice(0, -1);

      const isEndUsedElsewhere = remainingWalls.some(
        (w) => w.startVertexId === lastWall.endVertexId || w.endVertexId === lastWall.endVertexId
      );
      const isStartUsedElsewhere = remainingWalls.some(
        (w) =>
          w.startVertexId === lastWall.startVertexId || w.endVertexId === lastWall.startVertexId
      );

      let updatedVertices = project.vertices;
      if (!isEndUsedElsewhere) {
        updatedVertices = updatedVertices.filter((v) => v.id !== lastWall.endVertexId);
      }
      if (!isStartUsedElsewhere && remainingWalls.length === 0) {
        updatedVertices = updatedVertices.filter((v) => v.id !== lastWall.startVertexId);
      }

      const newAnchor = isStartUsedElsewhere
        ? lastWall.startVertexId
        : updatedVertices[updatedVertices.length - 1]?.id || null;

      set({
        project: {
          ...project,
          vertices: updatedVertices,
          walls: remainingWalls,
          openings: project.openings.filter((o) => o.wallId !== lastWall.id),
          meta: { ...project.meta, updatedAt: Date.now() }
        },
        activeAnchorVertexId: newAnchor,
        selectedEntity: null
      });

      get().autoDetectSpaces();
    },

    updateOpening: (openingId, updates) =>
      set((state) => ({
        project: {
          ...state.project,
          openings: state.project.openings.map((o) =>
            o.id === openingId ? { ...o, ...updates } : o
          ),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        }
      })),

    deleteOpening: (openingId) =>
      set((state) => ({
        project: {
          ...state.project,
          openings: state.project.openings.filter((o) => o.id !== openingId),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: state.selectedEntity?.id === openingId ? null : state.selectedEntity,
        selectedEntities: state.selectedEntities.filter((e) => e.id !== openingId)
      })),

    addColumn: (col) => {
      const id = generateUniqueId('col');
      const newCol: StructuralColumn = { ...col, id };
      set((state) => ({
        project: {
          ...state.project,
          columns: [...(state.project.columns || []), newCol],
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: { type: 'column', id }
      }));
      return id;
    },

    updateColumn: (columnId, updates) =>
      set((state) => ({
        project: {
          ...state.project,
          columns: (state.project.columns || []).map((c) =>
            c.id === columnId ? { ...c, ...updates } : c
          ),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        }
      })),

    deleteColumn: (columnId) =>
      set((state) => ({
        project: {
          ...state.project,
          columns: (state.project.columns || []).filter((c) => c.id !== columnId),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: state.selectedEntity?.id === columnId ? null : state.selectedEntity,
        selectedEntities: state.selectedEntities.filter((e) => e.id !== columnId)
      })),

    addBeam: (beam) => {
      const id = generateUniqueId('beam');
      const newBeam: StructuralBeam = { ...beam, id };
      set((state) => ({
        project: {
          ...state.project,
          beams: [...(state.project.beams || []), newBeam],
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: { type: 'beam', id }
      }));
      return id;
    },

    updateBeam: (beamId, updates) =>
      set((state) => ({
        project: {
          ...state.project,
          beams: (state.project.beams || []).map((b) =>
            b.id === beamId ? { ...b, ...updates } : b
          ),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        }
      })),

    deleteBeam: (beamId) =>
      set((state) => ({
        project: {
          ...state.project,
          beams: (state.project.beams || []).filter((b) => b.id !== beamId),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: state.selectedEntity?.id === beamId ? null : state.selectedEntity,
        selectedEntities: state.selectedEntities.filter((e) => e.id !== beamId)
      })),

    addVerticalPortal: (portal) => {
      const id = generateUniqueId('vportal');
      const newPortal: VerticalPortal = { ...portal, id };
      set((state) => ({
        project: {
          ...state.project,
          verticalPortals: [...(state.project.verticalPortals || []), newPortal],
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: { type: 'vertical_portal', id }
      }));
      return id;
    },

    updateVerticalPortal: (portalId, updates, options) =>
      set((state) => ({
        project: {
          ...state.project,
          verticalPortals: (state.project.verticalPortals || []).map((p) =>
            p.id === portalId ? { ...p, ...updates } : p
          ),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        ...(options?.skipHistory ? { _skipHistory: true } : {})
      })),

    deleteVerticalPortal: (portalId) =>
      set((state) => ({
        project: {
          ...state.project,
          verticalPortals: (state.project.verticalPortals || []).filter((p) => p.id !== portalId),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: state.selectedEntity?.id === portalId ? null : state.selectedEntity,
        selectedEntities: state.selectedEntities.filter((e) => e.id !== portalId)
      })),

    chamferCornerVertex: (vertexId, chamferDistanceM) => {
      const { project } = get();
      const res = chamferWallCorner({
        vertexId,
        chamferDistanceM,
        project,
        levelId: project.activeLevelId
      });
      if (!res) return null;
      set({
        project: res.project,
        selectedEntity: { type: 'wall', id: res.chamferWallId },
        selectedEntities: [{ type: 'wall', id: res.chamferWallId }],
        activeAnchorVertexId: res.vertex2Id
      });
      return res.chamferWallId;
    },

    curveWallBySagitta: (wallId, sagittaM, segments) => {
      const { project } = get();
      const res = curveWallWithSagitta({
        wallId,
        sagittaM,
        segments,
        project
      });
      if (!res) return [];
      const firstId = res.createdWallIds[0];
      set({
        project: res.project,
        selectedEntity: firstId ? { type: 'wall', id: firstId } : null,
        selectedEntities: firstId ? [{ type: 'wall', id: firstId }] : []
      });
      return res.createdWallIds;
    },

    updateSpace: (spaceId, updates) =>
      set((state) => ({
        project: {
          ...state.project,
          spaces: state.project.spaces.map((s) => (s.id === spaceId ? { ...s, ...updates } : s)),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        }
      })),

    resizeSpaceOrthogonal: (params) => {
      const { project } = get();
      const updatedProject = resizeSpaceOrthogonalHelper({
        ...params,
        project
      });
      set({ project: updatedProject });
      get().autoDetectSpaces();
    },

    positionEntityByRelativeReference: ({ target, anchorPoint, targetDistanceM, axisMode }) => {
      const { project } = get();
      const updatedProject = applyRelativeReferencePosition({
        project,
        target,
        anchorPoint,
        targetDistanceM,
        axisMode
      });
      if (updatedProject === project) return;
      set({ project: updatedProject });
      if (target.type === 'space' || target.type === 'wall') {
        get().autoDetectSpaces();
      }
    },

    autoDetectSpaces: () => {
      const { project } = get();
      const wallsInLevel = project.walls.filter((w) => w.levelId === project.activeLevelId);
      const verticesMap = new Map(project.vertices.map((v) => [v.id, { x: v.x, y: v.y }]));
      const cycles = findEnclosedCycles(wallsInLevel, verticesMap);

      // Si se detectaron nuevos nodos de corte o empalme en T, sincronizarlos en project.vertices
      const newVertices: WallVertex[] = [];
      for (const [id, coord] of verticesMap.entries()) {
        if (!project.vertices.some((v) => v.id === id)) {
          newVertices.push({ id, x: coord.x, y: coord.y });
        }
      }

      const otherLevelSpaces = project.spaces.filter((s) => s.levelId !== project.activeLevelId);
      const claimedSpaceIds = new Set<string>();

      const newSpacesInLevel: Space[] = cycles.map((c, idx) => {
        // 1. Coincidencia exacta de vértices perimetrales
        let existing = project.spaces.find(
          (s) =>
            s.levelId === project.activeLevelId &&
            !claimedSpaceIds.has(s.id) &&
            s.boundaryVertexIds.length === c.vertexIds.length &&
            c.vertexIds.every((id) => s.boundaryVertexIds.includes(id))
        );

        // 2. Coincidencia por mayoría de vértices compartidos (>= 60% de superposición) para preservar
        // el nombre y propiedades si un muro compartido fue subdividido al empalmar otro recinto
        if (!existing) {
          existing = project.spaces.find((s) => {
            if (s.levelId !== project.activeLevelId || claimedSpaceIds.has(s.id)) return false;
            const shared = c.vertexIds.filter((id) => s.boundaryVertexIds.includes(id)).length;
            const maxLen = Math.max(s.boundaryVertexIds.length, c.vertexIds.length);
            return shared / maxLen >= 0.6;
          });
        }

        if (existing) {
          claimedSpaceIds.add(existing.id);
          return {
            ...existing,
            boundaryVertexIds: c.vertexIds,
            wallIds: c.wallIds
          };
        }

        return {
          id: generateUniqueId('space'),
          name: `Ambiente ${otherLevelSpaces.length + idx + 1}`,
          category: 'living',
          levelId: project.activeLevelId,
          ceilingHeight: 2.7,
          floorElevation: 0.0,
          boundaryVertexIds: c.vertexIds,
          wallIds: c.wallIds
        };
      });

      set({
        project: {
          ...project,
          vertices: newVertices.length > 0 ? [...project.vertices, ...newVertices] : project.vertices,
          spaces: [...otherLevelSpaces, ...newSpacesInLevel]
        },
        _skipHistory: true
      });
    },

    moveSpace: (spaceId, delta) => {
      set((state) => ({
        project: translateSpace({ spaceId, delta, project: state.project })
      }));
      get().autoDetectSpaces();
    },

    addExteriorZone: (params) => {
      const { project } = get();
      const preset = EXTERIOR_ZONE_PRESETS[0];
      const levelId = project.activeLevelId;
      const widthM = Math.max(0.5, params?.widthM ?? preset.widthM);
      const lengthM = Math.max(0.5, params?.lengthM ?? preset.lengthM);
      const wallType = params?.boundaryWallType ?? preset.boundaryWallType;
      const scope = params?.scope ?? preset.scope;
      const category = params?.category ?? preset.category;

      // Posicionar junto al borde libre si no se pasa origen explícito
      let originX = params?.originX;
      let originY = params?.originY;
      if (originX === undefined || originY === undefined) {
        const levelWalls = project.walls.filter((w) => w.levelId === levelId);
        const usedIds = new Set<string>();
        levelWalls.forEach((w) => {
          usedIds.add(w.startVertexId);
          usedIds.add(w.endVertexId);
        });
        const levelVerts = project.vertices.filter((v) => usedIds.has(v.id));
        if (levelVerts.length > 0) {
          const maxX = Math.max(...levelVerts.map((v) => v.x));
          const minY = Math.min(...levelVerts.map((v) => v.y));
          originX = Number((maxX + 1.0).toFixed(3));
          originY = Number(minY.toFixed(3));
        } else {
          originX = 0;
          originY = 0;
        }
      }

      const v1: WallVertex = { id: generateUniqueId('v'), x: originX, y: originY };
      const v2: WallVertex = { id: generateUniqueId('v'), x: Number((originX + widthM).toFixed(3)), y: originY };
      const v3: WallVertex = { id: generateUniqueId('v'), x: Number((originX + widthM).toFixed(3)), y: Number((originY + lengthM).toFixed(3)) };
      const v4: WallVertex = { id: generateUniqueId('v'), x: originX, y: Number((originY + lengthM).toFixed(3)) };

      const wallHeight =
        wallType === 'railing'
          ? ARCHITECTURAL_WALL_CONFIG.DEFAULT_RAILING_HEIGHT_M
          : wallType === 'low_wall'
          ? ARCHITECTURAL_WALL_CONFIG.DEFAULT_LOW_WALL_HEIGHT_M
          : ARCHITECTURAL_WALL_CONFIG.DEFAULT_HEIGHT_M;
      const wallThickness = wallType === 'separator' ? 0.05 : ARCHITECTURAL_WALL_CONFIG.DEFAULT_THICKNESS_M;

      const w1: Wall = { id: generateUniqueId('w'), levelId, startVertexId: v1.id, endVertexId: v2.id, thickness: wallThickness, height: wallHeight, wallType, justification: 'center' };
      const w2: Wall = { id: generateUniqueId('w'), levelId, startVertexId: v2.id, endVertexId: v3.id, thickness: wallThickness, height: wallHeight, wallType, justification: 'center' };
      const w3: Wall = { id: generateUniqueId('w'), levelId, startVertexId: v3.id, endVertexId: v4.id, thickness: wallThickness, height: wallHeight, wallType, justification: 'center' };
      const w4: Wall = { id: generateUniqueId('w'), levelId, startVertexId: v4.id, endVertexId: v1.id, thickness: wallThickness, height: wallHeight, wallType, justification: 'center' };

      const existingCount = project.spaces.filter((s) => s.levelId === levelId && s.coverType === 'descubierto').length;
      const baseName = params?.name || preset.defaultName;
      const spaceName = existingCount > 0 && !params?.name ? `${baseName} ${existingCount + 1}` : baseName;
      const spaceId = generateUniqueId('space');

      const newSpace: Space = {
        id: spaceId,
        name: spaceName,
        category,
        scope,
        levelId,
        ceilingHeight: 2.7,
        floorElevation: 0.0,
        coverType: 'descubierto',
        boundaryVertexIds: [v1.id, v2.id, v3.id, v4.id],
        wallIds: [w1.id, w2.id, w3.id, w4.id]
      };

      set((state) => ({
        project: {
          ...state.project,
          vertices: [...state.project.vertices, v1, v2, v3, v4],
          walls: [...state.project.walls, w1, w2, w3, w4],
          spaces: [...state.project.spaces, newSpace],
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: { type: 'space', id: spaceId }
      }));

      return spaceId;
    },

    deleteSpace: (spaceId) => {
      const { project, selectedEntity, selectedEntities } = get();
      const result = deleteSpaceFromProject(spaceId, project);
      const nextProject = {
        ...result.project,
        fieldPhotos: pruneFieldPhotosForTarget(result.project.fieldPhotos, 'space', spaceId)
      };
      set({
        project: nextProject,
        selectedEntity: selectedEntity?.id === spaceId ? null : selectedEntity,
        selectedEntities: selectedEntities.filter(
          (e) => e.id !== spaceId && !result.deletedWallIds.includes(e.id)
        )
      });
      get().autoDetectSpaces();
    },

    applySchematicDrafts: ({ drafts, anchorOffset, generatePresumedConduits }) => {
      const { project } = get();
      const result = materializeSchematicIntoProject({
        project,
        levelId: project.activeLevelId,
        drafts,
        anchorOffset,
        generatePresumedConduits
      });
      if (result.spacesCreated === 0 && result.outletsCreated === 0) {
        return { spacesCreated: 0, outletsCreated: 0, conduitsCreated: 0 };
      }
      set({
        project: result.project,
        selectedEntity: null,
        selectedEntities: []
      });
      return {
        spacesCreated: result.spacesCreated,
        outletsCreated: result.outletsCreated,
        conduitsCreated: result.conduitsCreated
      };
    },

    addDimensionLine: (dimension) =>
      set((state) => ({
        project: {
          ...state.project,
          dimensions: [...(state.project.dimensions || []), dimension],
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: { type: 'dimension', id: dimension.id }
      })),

    updateDimensionLine: (dimensionId, updates) =>
      set((state) => ({
        project: {
          ...state.project,
          dimensions: (state.project.dimensions || []).map((d) =>
            d.id === dimensionId ? { ...d, ...updates } : d
          ),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        }
      })),

    deleteDimensionLine: (dimensionId) =>
      set((state) => ({
        project: {
          ...state.project,
          dimensions: (state.project.dimensions || []).filter((d) => d.id !== dimensionId),
          meta: { ...state.project.meta, updatedAt: Date.now() }
        },
        selectedEntity: state.selectedEntity?.id === dimensionId ? null : state.selectedEntity,
        selectedEntities: state.selectedEntities.filter((e) => e.id !== dimensionId)
      }))
  };
}
