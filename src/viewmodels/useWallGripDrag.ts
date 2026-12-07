/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIEWMODEL: useWallGripDrag.ts
 * Hook reactivo para gestión de Arrastre de Extremos de Muro (CAD Smart Grips).
 * Orquesta PointerEvents (Mouse y Touch), cálculo de Snap, Smart Guides,
 * offset táctil y confirmación atómica en useProjectStore.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { useProjectStore } from './useProjectStore';
import { cloneProject } from './store/historySlice';
import type { BuildingProject } from '../models/architecture/BuildingProject';
import { findWallDragSnap, type WallSnapResult } from '../models/architecture/WallSnapEngine';
import type { Vector2D } from '../models/architecture/Wall';
import { CAD_WALL_STYLES } from '../config/appCadConfig';

export interface ActiveWallDragState {
  wallId: string | null;
  draggedVertexId: string;
  draggedEnd?: 'start' | 'end';
  detachOnDrag: boolean;
  fixedVertexPos: Vector2D;
  oldLength: number;
  pointerType: string;
  touchClientPos?: { x: number; y: number };
  currentPointWorld?: Vector2D;
  currentLengthM?: number;
  currentAngleDeg?: number;
  snapLabel?: string;
}

export function useWallGripDrag(params: {
  zoom: number;
  panOffset: { x: number; y: number };
  containerRect?: DOMRect | null;
  containerRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const { zoom, panOffset, containerRef } = params;

  const {
    project,
    updateVertexPosition,
    splitSharedVertexForWall,
    commitWallVertexDrag,
    setSelectedEntity,
    setSelectedWallAnchorMode,
    setActiveAnchorVertexId
  } = useProjectStore();

  const [activeDrag, setActiveDrag] = useState<ActiveWallDragState | null>(null);
  const [activeSnapResult, setActiveSnapResult] = useState<WallSnapResult | null>(null);
  const [isOrthoMode, setIsOrthoMode] = useState(false);
  const toggleOrthoMode = useCallback(() => setIsOrthoMode((v) => !v), []);

  const activeDragRef = useRef<ActiveWallDragState | null>(null);
  const snapResultRef = useRef<WallSnapResult | null>(null);
  const lastSnapTypeRef = useRef<string>('none');
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const hasMovedFarRef = useRef(false);
  const initialVertexIdRef = useRef<string | null>(null);
  const dragInitialProjectRef = useRef<BuildingProject | null>(null);

  useEffect(() => {
    activeDragRef.current = activeDrag;
  }, [activeDrag]);

  useEffect(() => {
    snapResultRef.current = activeSnapResult;
  }, [activeSnapResult]);

  /**
   * Inicia el arrastre de una manija de extremo de muro (vStart o vEnd).
   * Por defecto mueve el nodo unido con todas sus paredes conectadas;
   * con Alt presionado despega únicamente este muro del nodo compartido.
   */
  const handleGripPointerDown = useCallback(
    (
      e: React.PointerEvent,
      wallId: string,
      draggedEnd: 'start' | 'end',
      vertexId: string
    ) => {
      e.stopPropagation();
      e.preventDefault();

      setSelectedEntity({ type: 'wall', id: wallId });

      const wall = project.walls.find((w) => w.id === wallId);
      if (!wall) return;

      const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
      const vStart = verticesMap.get(wall.startVertexId);
      const vEnd = verticesMap.get(wall.endVertexId);
      const targetVertex = verticesMap.get(vertexId);
      if (!vStart || !vEnd || !targetVertex) return;

      const detachOnDrag = Boolean(e.altKey);

      // Si el nodo está fijado con candado y no se pidió despegar con Alt, solo marcarlo activo
      if (targetVertex.isPinned && !detachOnDrag) {
        setActiveAnchorVertexId(vertexId);
        return;
      }

      try {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
      } catch {
        // Fallback silencioso en entornos de prueba o navegadores antiguos
      }

      const oldLength = Math.hypot(vEnd.x - vStart.x, vEnd.y - vStart.y);
      const fixedVertexPos = draggedEnd === 'start' ? { x: vEnd.x, y: vEnd.y } : { x: vStart.x, y: vStart.y };
      const currentPos = draggedEnd === 'start' ? { x: vStart.x, y: vStart.y } : { x: vEnd.x, y: vEnd.y };

      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
      hasMovedFarRef.current = false;
      initialVertexIdRef.current = vertexId;
      dragInitialProjectRef.current = cloneProject(project);

      const state: ActiveWallDragState = {
        wallId,
        draggedVertexId: vertexId,
        draggedEnd,
        detachOnDrag,
        fixedVertexPos,
        oldLength,
        pointerType: e.pointerType || 'mouse',
        touchClientPos: { x: e.clientX, y: e.clientY },
        currentPointWorld: currentPos,
        currentLengthM: oldLength,
        currentAngleDeg: 0
      };

      activeDragRef.current = state;
      snapResultRef.current = null;
      lastSnapTypeRef.current = 'none';
      setActiveDrag(state);
      setActiveSnapResult(null);
    },
    [project, setSelectedEntity, setActiveAnchorVertexId]
  );

  /**
   * Inicia el arrastre directo de cualquier nodo (vértice) del plano.
   * Mueve todas las paredes conectadas al nodo preservando los ambientes cerrados.
   */
  const handleVertexPointerDown = useCallback(
    (e: React.PointerEvent, vertexId: string) => {
      e.stopPropagation();
      e.preventDefault();

      const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
      const targetVertex = verticesMap.get(vertexId);
      if (!targetVertex) return;

      // Nodo fijado manualmente: solo seleccionarlo (para permitir destrabar desde su pill)
      if (targetVertex.isPinned) {
        setActiveAnchorVertexId(vertexId);
        return;
      }

      try {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
      } catch {
        // Fallback silencioso en entornos de prueba
      }

      const incidentWall = project.walls.find(
        (w) =>
          w.levelId === project.activeLevelId &&
          (w.startVertexId === vertexId || w.endVertexId === vertexId)
      );
      let fixedVertexPos: Vector2D = { x: targetVertex.x, y: targetVertex.y };
      let oldLength = 0;
      if (incidentWall) {
        const oppId =
          incidentWall.startVertexId === vertexId
            ? incidentWall.endVertexId
            : incidentWall.startVertexId;
        const opp = verticesMap.get(oppId);
        if (opp) {
          fixedVertexPos = { x: opp.x, y: opp.y };
          oldLength = Math.hypot(targetVertex.x - opp.x, targetVertex.y - opp.y);
        }
      }

      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
      hasMovedFarRef.current = false;
      initialVertexIdRef.current = vertexId;
      dragInitialProjectRef.current = cloneProject(project);

      const state: ActiveWallDragState = {
        wallId: null,
        draggedVertexId: vertexId,
        detachOnDrag: false,
        fixedVertexPos,
        oldLength,
        pointerType: e.pointerType || 'mouse',
        touchClientPos: { x: e.clientX, y: e.clientY },
        currentPointWorld: { x: targetVertex.x, y: targetVertex.y },
        currentLengthM: oldLength,
        currentAngleDeg: 0
      };

      activeDragRef.current = state;
      snapResultRef.current = null;
      lastSnapTypeRef.current = 'none';
      setActiveDrag(state);
      setActiveSnapResult(null);
    },
    [project, setActiveAnchorVertexId]
  );

  /**
   * Procesa el movimiento del puntero, aplicando offset ergonómico táctil y evaluando el snap.
   */
  const handleGripPointerMove = useCallback(
    (e: React.PointerEvent, containerElement?: HTMLElement | null) => {
      const drag = activeDragRef.current;
      const targetContainer = containerElement || containerRef?.current;
      if (!drag || !targetContainer) return;

      if (!hasMovedFarRef.current && pointerDownPosRef.current) {
        const moveDist = Math.hypot(
          e.clientX - pointerDownPosRef.current.x,
          e.clientY - pointerDownPosRef.current.y
        );
        if (moveDist < 4) {
          return;
        }
        hasMovedFarRef.current = true;
        // Solo despegar el vértice compartido si el usuario lo solicitó explícitamente (Alt + arrastrar)
        if (drag.detachOnDrag && drag.wallId) {
          const newVertexId = splitSharedVertexForWall(drag.wallId, drag.draggedVertexId, {
            skipHistory: true
          });
          drag.draggedVertexId = newVertexId;
        }
      }

      e.stopPropagation();
      e.preventDefault();

      const rect = targetContainer.getBoundingClientRect();
      const rawTouchX = e.clientX;
      const rawTouchY = e.clientY;
      let targetClientX = rawTouchX;
      let targetClientY = rawTouchY;

      // En dispositivos touch (dedo), elevamos el punto métrico para que la yema no tape el vértice
      if (drag.pointerType === 'touch') {
        targetClientY -= CAD_WALL_STYLES.gripTouchElevationOffsetPx;
      }

      // Convertir coordenadas de pantalla a coordenadas del mundo (metros)
      const worldX = (targetClientX - rect.left - panOffset.x) / zoom;
      const worldY = (targetClientY - rect.top - panOffset.y) / zoom;
      const rawPoint: Vector2D = { x: worldX, y: worldY };

      const isShift = 'shiftKey' in e ? Boolean((e as React.PointerEvent).shiftKey) : false;
      const effectiveOrtho = isOrthoMode || isShift;

      const activeLevelWalls = project.walls.filter((w) => w.levelId === project.activeLevelId);
      const activeLevelVertexIds = new Set<string>([drag.draggedVertexId]);
      for (const w of activeLevelWalls) {
        activeLevelVertexIds.add(w.startVertexId);
        activeLevelVertexIds.add(w.endVertexId);
      }
      const activeLevelVertices = project.vertices.filter((v) => activeLevelVertexIds.has(v.id));

      // Evaluar snap magnético (vértices, empalmes en T, smart guides, polar/orto)
      const snapResult = findWallDragSnap({
        point: rawPoint,
        fixedPoint: drag.fixedVertexPos,
        draggedWallId: drag.wallId ?? undefined,
        draggedVertexId: drag.draggedVertexId,
        allWalls: activeLevelWalls,
        allVertices: activeLevelVertices,
        options: {
          orthoMode: effectiveOrtho
        }
      });

      const snapped = snapResult.snappedPoint;
      const dx = snapped.x - drag.fixedVertexPos.x;
      const dy = snapped.y - drag.fixedVertexPos.y;
      const currentLengthM = Math.hypot(dx, dy);
      let currentAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (currentAngleDeg < 0) currentAngleDeg += 360;

      let snapLabel: string | undefined;
      if (snapResult.targetType === 'vertex') snapLabel = 'Empalme Vértice';
      else if (snapResult.targetType === 'wall_slide') snapLabel = 'Deslizar en Muro';
      else if (snapResult.targetType === 'smart_guide') snapLabel = 'Guía Inteligente';
      else if (snapResult.targetType === 'polar_angle') snapLabel = 'Ángulo Orto/Polar';
      else if (snapResult.targetType === 'grid') snapLabel = 'Grilla';

      // Feedback háptico en tiempo real al entrar en una zona de snap magnético
      if (
        snapResult.targetType !== 'none' &&
        lastSnapTypeRef.current !== snapResult.targetType &&
        typeof navigator !== 'undefined' &&
        navigator.vibrate
      ) {
        navigator.vibrate(8);
      }
      lastSnapTypeRef.current = snapResult.targetType;

      snapResultRef.current = snapResult;
      setActiveSnapResult(snapResult);

      setActiveDrag((prev) =>
        prev
          ? {
              ...prev,
              touchClientPos: { x: rawTouchX, y: rawTouchY },
              currentPointWorld: snapped,
              currentLengthM,
              currentAngleDeg,
              snapLabel
            }
          : null
      );

      // Actualizar posición en tiempo real a 60 fps sin clonar Undo ni persistir en disco
      updateVertexPosition(drag.draggedVertexId, snapResult.snappedPoint, { skipHistory: true });
    },
    [
      zoom,
      panOffset,
      project.walls,
      project.vertices,
      project.activeLevelId,
      updateVertexPosition,
      splitSharedVertexForWall,
      containerRef,
      isOrthoMode
    ]
  );

  /**
   * Finaliza el arrastre consolidando los cambios de forma atómica en el store.
   */
  const handleGripPointerUp = useCallback(
    (e: React.PointerEvent) => {
      const drag = activeDragRef.current;
      if (!drag) return;

      e.stopPropagation();
      try {
        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
      } catch {
        // Ignorar
      }

      if (!hasMovedFarRef.current) {
        // Fue un toque/clic sin arrastre: activar este nodo y (si venía de un muro) su referencia de edición
        setActiveAnchorVertexId(drag.draggedVertexId);
        if (drag.wallId && drag.draggedEnd) {
          setSelectedWallAnchorMode(drag.draggedEnd);
        }
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(10);
        }
        lastSnapTypeRef.current = 'none';
        dragInitialProjectRef.current = null;
        setActiveDrag(null);
        setActiveSnapResult(null);
        return;
      }

      const snap = snapResultRef.current;
      const finalPos = snap ? snap.snappedPoint : drag.currentPointWorld ?? drag.fixedVertexPos;
      const mergeWithVertexId = snap?.targetType === 'vertex' ? snap.targetVertexId : undefined;

      // Si encajó con éxito en un vértice o muro, disparar micro-vibración háptica final
      if (snap && snap.targetType !== 'none' && typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(12);
      }

      const initialSnapshot = dragInitialProjectRef.current ?? undefined;
      dragInitialProjectRef.current = null;

      commitWallVertexDrag({
        wallId: drag.wallId,
        draggedVertexId: drag.draggedVertexId,
        newPos: finalPos,
        mergeWithVertexId,
        draggedEnd: drag.draggedEnd,
        oldLength: drag.oldLength,
        initialProjectSnapshot: initialSnapshot
      });

      lastSnapTypeRef.current = 'none';
      setActiveDrag(null);
      setActiveSnapResult(null);
    },
    [commitWallVertexDrag, setSelectedWallAnchorMode, setActiveAnchorVertexId]
  );

  // Referencias estables para listeners globales (evita re-suscribir en cada frame a 60 fps)
  const handleMoveRef = useRef(handleGripPointerMove);
  const handleUpRef = useRef(handleGripPointerUp);
  useEffect(() => {
    handleMoveRef.current = handleGripPointerMove;
    handleUpRef.current = handleGripPointerUp;
  }, [handleGripPointerMove, handleGripPointerUp]);

  const isDragging = activeDrag !== null;

  // Listener global de ventana durante arrastre para evitar que pérdidas de captura en táctil interrumpan el gesto
  useEffect(() => {
    if (!isDragging) return;
    const onWindowPointerMove = (e: PointerEvent) => {
      handleMoveRef.current(e as unknown as React.PointerEvent);
    };
    const onWindowPointerUp = (e: PointerEvent) => {
      handleUpRef.current(e as unknown as React.PointerEvent);
    };

    window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);

    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerUp);
    };
  }, [isDragging]);

  return {
    activeDrag,
    activeSnapResult,
    isOrthoMode,
    setIsOrthoMode,
    toggleOrthoMode,
    handleGripPointerDown,
    handleVertexPointerDown,
    handleGripPointerMove,
    handleGripPointerUp
  };
}
