import { describe, it, expect, beforeEach } from 'vitest';
import { useProjectStore } from '../useProjectStore';
import { cloneProject } from '../store/historySlice';
import { findWallDragSnap } from '../../models/architecture/WallSnapEngine';
import { calculatePolygonArea, resolveSpacePolygon } from '../../models/architecture/Space';

function createClosedRectRoom() {
  const store = useProjectStore.getState();
  // Rectángulo 4m x 3m: (0,0) -> (4,0) -> (4,3) -> (0,3) -> (0,0)
  const w1 = store.addWallFromAnchor({ startCoord: { x: 0, y: 0 }, lengthM: 4, angleDeg: 0 })!;
  const w2 = store.addWallFromAnchor({ startVertexId: w1.endVertexId, lengthM: 3, angleDeg: 90 })!;
  const w3 = store.addWallFromAnchor({ startVertexId: w2.endVertexId, lengthM: 4, angleDeg: 180 })!;
  const w4 = store.addWallFromAnchor({ startVertexId: w3.endVertexId, lengthM: 3, angleDeg: 270 })!;
  store.autoDetectSpaces();
  return { w1, w2, w3, w4 };
}

describe('VertexNodeEditing — Arrastre de nodos unidos, despegue/re-fusión y candado opcional', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('1. Mover un nodo compartido deforma todas las paredes conectadas manteniendo cerrado el ambiente y con 1 paso Undo', () => {
    const { w1, w2 } = createClosedRectRoom();
    let proj = useProjectStore.getState().project;
    expect(proj.spaces).toHaveLength(1);
    expect(proj.vertices).toHaveLength(4);

    // Todos los nodos inician movibles por defecto (sin candado)
    expect(proj.vertices.every((v) => !v.isPinned)).toBe(true);

    // Esquina superior derecha (4,0) compartida por w1 y w2
    const sharedCornerId = w1.endVertexId;
    expect(w2.wall.startVertexId).toBe(sharedCornerId);

    const preSnapshot = cloneProject(proj);
    const undoBefore = useProjectStore.getState().undoStack.length;

    // Simular arrastre directo del nodo unido a (6,0) (crea trapecio de bases 6m y 4m, altura 3m => 15 m²)
    useProjectStore.getState().updateVertexPosition(sharedCornerId, { x: 6, y: 0 }, { skipHistory: true });
    useProjectStore.getState().commitWallVertexDrag({
      wallId: null,
      draggedVertexId: sharedCornerId,
      newPos: { x: 6, y: 0 },
      initialProjectSnapshot: preSnapshot
    });

    proj = useProjectStore.getState().project;
    // Sigue habiendo exactamente 4 vértices y 1 ambiente cerrado (sin despegar paredes)
    expect(proj.vertices).toHaveLength(4);
    expect(proj.spaces).toHaveLength(1);
    expect(useProjectStore.getState().undoStack.length).toBe(undoBefore + 1);

    const movedW1 = proj.walls.find((w) => w.id === w1.wall.id)!;
    const movedW2 = proj.walls.find((w) => w.id === w2.wall.id)!;
    expect(movedW1.endVertexId).toBe(sharedCornerId);
    expect(movedW2.startVertexId).toBe(sharedCornerId);

    const vMap = new Map(proj.vertices.map((v) => [v.id, v]));
    const poly = resolveSpacePolygon(proj.spaces[0], vMap);
    expect(calculatePolygonArea(poly)).toBeCloseTo(15.0, 2);

    // Undo atómico restaura la esquina exacta en (4,0) y el área de 12 m²
    useProjectStore.getState().undo();
    const restored = useProjectStore.getState().project;
    const restoredCorner = restored.vertices.find((v) => v.id === sharedCornerId)!;
    expect(restoredCorner.x).toBeCloseTo(4, 2);
    expect(restoredCorner.y).toBeCloseTo(0, 2);
  });

  it('2. Despegar un extremo de pared crea 2 nodos separados y acercarlo por snap vuelve a fusionarlos en 1', () => {
    const { w1, w2 } = createClosedRectRoom();
    const sharedCornerId = w1.endVertexId;

    // Despegar el extremo de w1 del nodo compartido
    const detachedVertexId = useProjectStore.getState().detachWallEndpoint(w1.wall.id, sharedCornerId);
    expect(detachedVertexId).not.toBe(sharedCornerId);

    let proj = useProjectStore.getState().project;
    expect(proj.vertices).toHaveLength(5); // Ahora hay 2 nodos en esa esquina
    const updatedW1 = proj.walls.find((w) => w.id === w1.wall.id)!;
    const updatedW2 = proj.walls.find((w) => w.id === w2.wall.id)!;
    expect(updatedW1.endVertexId).toBe(detachedVertexId);
    expect(updatedW2.startVertexId).toBe(sharedCornerId); // w2 conserva el nodo original intacto
    expect(proj.spaces).toHaveLength(0); // El ambiente quedó abierto al despegar la pared

    // Arrastrar el nodo despegado cerca del nodo original (4,0): el snap debe capturar sharedCornerId
    const vStartW1 = proj.vertices.find((v) => v.id === updatedW1.startVertexId)!;
    const snap = findWallDragSnap({
      point: { x: 3.92, y: 0.05 },
      fixedPoint: { x: vStartW1.x, y: vStartW1.y },
      draggedWallId: updatedW1.id,
      draggedVertexId: detachedVertexId,
      allWalls: proj.walls,
      allVertices: proj.vertices
    });
    expect(snap.targetType).toBe('vertex');
    expect(snap.targetVertexId).toBe(sharedCornerId);

    // Confirmar el arrastre: los dos nodos vuelven a fusionarse en 1 y el recinto se cierra de nuevo
    useProjectStore.getState().commitWallVertexDrag({
      wallId: updatedW1.id,
      draggedVertexId: detachedVertexId,
      newPos: snap.snappedPoint,
      mergeWithVertexId: snap.targetVertexId,
      draggedEnd: 'end'
    });

    proj = useProjectStore.getState().project;
    expect(proj.vertices).toHaveLength(4);
    expect(proj.walls.find((w) => w.id === w1.wall.id)!.endVertexId).toBe(sharedCornerId);
    expect(proj.spaces).toHaveLength(1);
  });

  it('3. Candado opcional por nodo (toggleVertexPin): inmoviliza solo los nodos fijados y permite destrabarlos', () => {
    const { w1 } = createClosedRectRoom();
    const cornerId = w1.endVertexId;

    // Fijar el nodo con candado
    useProjectStore.getState().toggleVertexPin(cornerId);
    let corner = useProjectStore.getState().project.vertices.find((v) => v.id === cornerId)!;
    expect(corner.isPinned).toBe(true);

    // Intentar moverlo no debe alterar sus coordenadas
    useProjectStore.getState().updateVertexPosition(cornerId, { x: 8, y: 2 });
    useProjectStore.getState().commitWallVertexDrag({
      wallId: null,
      draggedVertexId: cornerId,
      newPos: { x: 8, y: 2 }
    });
    corner = useProjectStore.getState().project.vertices.find((v) => v.id === cornerId)!;
    expect(corner.x).toBeCloseTo(4, 2);
    expect(corner.y).toBeCloseTo(0, 2);

    // Destrabar el nodo y moverlo libremente
    useProjectStore.getState().toggleVertexPin(cornerId);
    corner = useProjectStore.getState().project.vertices.find((v) => v.id === cornerId)!;
    expect(corner.isPinned).toBe(false);

    useProjectStore.getState().updateVertexPosition(cornerId, { x: 5.5, y: 0 });
    corner = useProjectStore.getState().project.vertices.find((v) => v.id === cornerId)!;
    expect(corner.x).toBeCloseTo(5.5, 2);
  });

  it('4. findWallDragSnap al arrastrar un nodo compartido excluye todas las paredes incidentes en ese nodo', () => {
    const { w1 } = createClosedRectRoom();
    const proj = useProjectStore.getState().project;
    const sharedCornerId = w1.endVertexId; // (4,0) compartido por w1 y w2

    // Mover el punto cerca del cuerpo de w2 (ej: x=4.05, y=0.60): NO debe hacer wall_slide sobre su propia pared w2
    const snap = findWallDragSnap({
      point: { x: 4.05, y: 0.6 },
      fixedPoint: { x: 0, y: 0 },
      draggedVertexId: sharedCornerId,
      allWalls: proj.walls,
      allVertices: proj.vertices
    });

    expect(snap.targetType).not.toBe('wall_slide');
  });
});
