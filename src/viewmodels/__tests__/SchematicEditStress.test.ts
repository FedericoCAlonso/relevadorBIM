import { describe, it, expect, beforeEach } from 'vitest';
import { useProjectStore } from '../useProjectStore';
import { findEnclosedCycles } from '../../models/architecture/planarCycleDetection';
import type { SchematicRoomDraft } from '../../models/surveying/SchematicBuilder';

describe('Regresión anti-bloqueo: mover ambientes y editar paredes (planarCycleDetection)', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  const create4RoomSchematic = () => {
    const drafts: SchematicRoomDraft[] = [
      {
        id: 'r1',
        name: 'Living',
        category: 'living',
        widthM: 4.0,
        lengthM: 5.0,
        parentRoomId: null,
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0,
        quickOutlets: [
          { symbolId: 'sym-planta-boca-techo', count: 1 },
          { symbolId: 'sym-planta-toma', count: 3 },
          { symbolId: 'sym-planta-tp', count: 1 }
        ]
      },
      {
        id: 'r2',
        name: 'Cocina',
        category: 'cocina',
        widthM: 2.8,
        lengthM: 3.5,
        parentRoomId: 'r1',
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0,
        addDoor: true,
        quickOutlets: [
          { symbolId: 'sym-planta-boca-techo', count: 1 },
          { symbolId: 'sym-planta-toma', count: 3 }
        ]
      },
      {
        id: 'r3',
        name: 'Pasillo',
        category: 'pasillo',
        widthM: 1.1,
        lengthM: 4.0,
        parentRoomId: 'r1',
        attachSide: 'south',
        alignment: 'start',
        offsetM: 0,
        addDoor: true
      },
      {
        id: 'r4',
        name: 'Dormitorio',
        category: 'dormitorio',
        widthM: 3.2,
        lengthM: 3.4,
        parentRoomId: 'r3',
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0,
        addDoor: true
      }
    ];
    useProjectStore.getState().applySchematicDrafts({
      drafts,
      generatePresumedConduits: true
    });
  };

  it('no entra en bucle infinito en findEnclosedCycles cuando dos vértices de segmentos distintos se atraen mutuamente dentro de CORNER_SNAP_TOLERANCE', () => {
    // Escenario que generaba un ciclo A -> B -> A en vertexRemap durante la detección de empalmes en T
    const vertices = new Map([
      ['vA', { x: 0, y: 0 }],
      ['vB', { x: 0.12, y: 0.05 }],
      ['vC', { x: 4, y: 0 }],
      ['vD', { x: 4, y: 3 }],
      ['vE', { x: 0, y: 3 }]
    ]);
    const walls = [
      { id: 'w1', startVertexId: 'vA', endVertexId: 'vC' },
      { id: 'w2', startVertexId: 'vC', endVertexId: 'vD' },
      { id: 'w3', startVertexId: 'vD', endVertexId: 'vE' },
      { id: 'w4', startVertexId: 'vE', endVertexId: 'vB' },
      { id: 'w5', startVertexId: 'vB', endVertexId: 'vC' }
    ];

    const t0 = Date.now();
    const cycles = findEnclosedCycles(walls, vertices);
    expect(Date.now() - t0).toBeLessThan(500);
    expect(cycles.length).toBeGreaterThanOrEqual(1);
  });

  it('mover un ambiente conectado con desplazamientos pequeños y grandes no bloquea', () => {
    create4RoomSchematic();
    const t0 = Date.now();

    // Desplazamientos pequeños dentro de la tolerancia de snap (0.10m - 0.20m) y desplazamientos mayores
    const cocina = useProjectStore.getState().project.spaces.find((s) => s.name === 'Cocina')!;
    useProjectStore.getState().moveSpace(cocina.id, { x: 0.12, y: 0.08 });

    const cocina2 = useProjectStore.getState().project.spaces.find((s) => s.name === 'Cocina')!;
    useProjectStore.getState().moveSpace(cocina2.id, { x: 0.5, y: 0.5 });

    const living = useProjectStore.getState().project.spaces.find((s) => s.name === 'Living')!;
    useProjectStore.getState().moveSpace(living.id, { x: -0.15, y: 0.1 });

    expect(Date.now() - t0).toBeLessThan(2000);
    expect(useProjectStore.getState().project.spaces.length).toBeGreaterThanOrEqual(4);
  });

  it('editar largo, rotar y redimensionar paredes/ambientes no bloquea', () => {
    create4RoomSchematic();
    const t0 = Date.now();

    const walls = useProjectStore.getState().project.walls;
    for (const w of walls.slice(0, 6)) {
      useProjectStore.getState().updateWallLength(w.id, 3.33, 'start');
    }

    const firstWall = useProjectStore.getState().project.walls[0];
    if (firstWall) {
      useProjectStore.getState().rotateWall(firstWall.id, 5);
      useProjectStore.getState().rotateWall(firstWall.id, -5);
    }

    const spaces = useProjectStore.getState().project.spaces;
    if (spaces[0]) {
      useProjectStore.getState().resizeSpaceOrthogonal({
        spaceId: spaces[0].id,
        axis: 'width',
        newDimensionM: 4.5,
        direction: 'positive',
        propagation: 'push_neighbors'
      });
    }

    expect(Date.now() - t0).toBeLessThan(2000);
  });
});
