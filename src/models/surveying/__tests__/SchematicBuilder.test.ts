import { describe, it, expect, beforeEach } from 'vitest';
import { createEmptyProject } from '../../architecture/BuildingProject';
import { createDefaultLevel } from '../../architecture/Level';
import {
  solveSchematicLayout,
  pickBestAttachSideForNewRoom,
  materializeSchematicIntoProject,
  type SchematicRoomDraft
} from '../SchematicBuilder';
import { useProjectStore } from '../../../viewmodels/useProjectStore';

describe('SchematicBuilder — Planilla Generadora de Esquemas', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('calcula luces interiores exactas y arista compartida al apoyar Cocina al Este del Living', () => {
    const drafts: SchematicRoomDraft[] = [
      {
        id: 'r1',
        name: 'Living',
        category: 'living',
        widthM: 4.0,
        lengthM: 5.0,
        wallThicknessM: 0.15,
        parentRoomId: null,
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0
      },
      {
        id: 'r2',
        name: 'Cocina',
        category: 'cocina',
        widthM: 2.8,
        lengthM: 3.5,
        wallThicknessM: 0.15,
        parentRoomId: 'r1',
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0,
        addDoor: true
      }
    ];

    const layout = solveSchematicLayout(drafts);
    expect(layout.rooms).toHaveLength(2);
    const living = layout.rooms[0];
    const cocina = layout.rooms[1];

    // Eje Living: [0, 4.15] x [0, 5.15] -> luz interior 4.00 x 5.00
    expect(living.x).toBe(0);
    expect(living.axisWidthM).toBe(4.15);
    expect(living.axisLengthM).toBe(5.15);

    // Eje Cocina comparte exactamente x = 4.15 (muro medianero único)
    expect(cocina.x).toBe(4.15);
    expect(cocina.y).toBe(0);
    expect(cocina.axisWidthM).toBe(2.95);
    expect(cocina.axisLengthM).toBe(3.65);

    // Segmento compartido vertical de largo 3.65 m
    expect(cocina.sharedSegmentWithParent).not.toBeNull();
    expect(cocina.sharedSegmentWithParent?.orientation).toBe('vertical');
    expect(cocina.sharedSegmentWithParent?.lengthM).toBeCloseTo(3.65, 2);
    expect(layout.totalInnerAreaM2).toBeCloseTo(4.0 * 5.0 + 2.8 * 3.5, 2);
  });

  it('soporta alineaciones center, end y desfasajes offsetM en los 4 lados cardinales', () => {
    const drafts: SchematicRoomDraft[] = [
      {
        id: 'root',
        name: 'Hall',
        category: 'living',
        widthM: 4.0,
        lengthM: 4.0,
        wallThicknessM: 0.2,
        parentRoomId: null,
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0
      },
      {
        id: 'south-center',
        name: 'Patio',
        category: 'patio',
        widthM: 2.0,
        lengthM: 2.0,
        wallThicknessM: 0.2,
        parentRoomId: 'root',
        attachSide: 'south',
        alignment: 'center',
        offsetM: 0.5
      },
      {
        id: 'west-end',
        name: 'Baño',
        category: 'bano',
        widthM: 1.8,
        lengthM: 2.0,
        wallThicknessM: 0.2,
        parentRoomId: 'root',
        attachSide: 'west',
        alignment: 'end',
        offsetM: -0.2
      }
    ];

    const layout = solveSchematicLayout(drafts);
    const root = layout.rooms[0]; // [0, 4.2] x [0, 4.2]
    const southCenter = layout.rooms[1]; // axis 2.2 x 2.2
    const westEnd = layout.rooms[2]; // axis 2.0 x 2.2

    // Center: 0 + (4.2 - 2.2)/2 + 0.5 = 1.5
    expect(southCenter.x).toBeCloseTo(1.5, 3);
    expect(southCenter.y).toBeCloseTo(4.2, 3);

    // West + End: x = -2.0, y = 0 + 4.2 - 2.2 - 0.2 = 1.8
    expect(westEnd.x).toBeCloseTo(-2.0, 3);
    expect(westEnd.y).toBeCloseTo(1.8, 3);
    expect(root.axisWidthM).toBe(4.2);
  });

  it('resuelve de forma segura referencias circulares sin bucle infinito', () => {
    const drafts: SchematicRoomDraft[] = [
      {
        id: 'a',
        name: 'A',
        category: 'living',
        widthM: 3,
        lengthM: 3,
        parentRoomId: 'b',
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0
      },
      {
        id: 'b',
        name: 'B',
        category: 'cocina',
        widthM: 3,
        lengthM: 3,
        parentRoomId: 'a',
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0
      }
    ];

    const layout = solveSchematicLayout(drafts);
    expect(layout.rooms).toHaveLength(2);
    expect(layout.rooms[0].parentRoomId).toBeNull();
    expect(layout.rooms[1].parentRoomId).toBe('a');
  });

  it('materializa muros únicos subdivididos en T, puertas, bocas rápidas y cañerías presuntas sin afectar otros niveles', () => {
    const project = createEmptyProject('Casa Visita');
    project.levels.push(createDefaultLevel('level-2', 'Planta Alta', 2.8));
    project.spaces.push({
      id: 'space-pa-1',
      name: 'Dormitorio PA',
      category: 'dormitorio',
      levelId: 'level-2',
      ceilingHeight: 2.7,
      floorElevation: 2.8,
      boundaryVertexIds: [],
      wallIds: []
    });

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
          { symbolId: 'sym-planta-toma', count: 2 },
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
          { symbolId: 'sym-planta-toma', count: 2 }
        ]
      }
    ];

    const res = materializeSchematicIntoProject({
      project,
      levelId: 'level-1',
      drafts,
      generatePresumedConduits: true
    });

    // 2 recintos detectados en PB + 1 preservado en PA
    expect(res.spacesCreated).toBe(2);
    expect(res.project.spaces.some((s) => s.id === 'space-pa-1')).toBe(true);
    expect(res.project.spaces.some((s) => s.name === 'Living' && s.levelId === 'level-1')).toBe(true);
    expect(res.project.spaces.some((s) => s.name === 'Cocina' && s.levelId === 'level-1')).toBe(true);

    // Muros sin duplicados (el tramo medianero compartido es 1 único segmento, y la pared derecha del Living se parte en T en y=3.65)
    const pbWalls = res.project.walls.filter((w) => w.levelId === 'level-1');
    const edgeSet = new Set(
      pbWalls.map((w) =>
        w.startVertexId < w.endVertexId
          ? `${w.startVertexId}--${w.endVertexId}`
          : `${w.endVertexId}--${w.startVertexId}`
      )
    );
    expect(edgeSet.size).toBe(pbWalls.length);

    // Puerta automática entre Living y Cocina
    expect(res.project.openings.filter((o) => o.type === 'door')).toHaveLength(1);

    // 6 bocas de consumo sembradas (2 techo + 4 tomas) + tablero ubicado en plano
    expect(res.outletsCreated).toBe(6);
    expect(res.project.panels.some((p) => p.isPlaced !== false && p.levelId === 'level-1')).toBe(true);

    // Cañerías presuntas generadas automáticamente
    expect(res.conduitsCreated).toBeGreaterThan(0);
    expect(res.project.conduits.every((c) => c.verificationStatus === 'presumed')).toBe(true);
  });

  it('integra applySchematicDrafts con el store y soporta Undo/Redo', () => {
    const store = useProjectStore.getState();
    const res = store.applySchematicDrafts({
      drafts: [
        {
          id: 'r1',
          name: 'Local Comercial',
          category: 'otro',
          widthM: 5.0,
          lengthM: 6.0,
          parentRoomId: null,
          attachSide: 'east',
          alignment: 'start',
          offsetM: 0,
          quickOutlets: [{ symbolId: 'sym-planta-boca-techo', count: 2 }]
        }
      ],
      generatePresumedConduits: true
    });

    expect(res.spacesCreated).toBe(1);
    expect(res.outletsCreated).toBe(2);
    expect(useProjectStore.getState().project.spaces).toHaveLength(1);
    expect(useProjectStore.getState().canUndo).toBe(true);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.spaces).toHaveLength(0);
  });

  it('detecta superposiciones en solveSchematicLayout y elige automáticamente un lado libre con pickBestAttachSideForNewRoom', () => {
    const drafts: SchematicRoomDraft[] = [
      {
        id: 'r1',
        name: 'Living',
        category: 'living',
        widthM: 4.0,
        lengthM: 4.0,
        wallThicknessM: 0.15,
        parentRoomId: null,
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0
      },
      {
        id: 'r2',
        name: 'Cocina',
        category: 'cocina',
        widthM: 3.0,
        lengthM: 3.0,
        wallThicknessM: 0.15,
        parentRoomId: 'r1',
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0
      }
    ];

    // Sin superposición inicialmente
    const cleanLayout = solveSchematicLayout(drafts);
    expect(cleanLayout.overlaps).toHaveLength(0);

    // Como el lado 'east' de Living ya está ocupado por Cocina, auto-side debe elegir 'south'
    const autoSide = pickBestAttachSideForNewRoom({
      drafts,
      parentRoomId: 'r1',
      widthM: 2.0,
      lengthM: 2.0,
      wallThicknessM: 0.15
    });
    expect(autoSide).toBe('south');

    // Si el usuario fuerza manualmente 'east' (para un recorte en L intencional), overlaps lo informa sin bloquear
    const overlappedLayout = solveSchematicLayout([
      ...drafts,
      {
        id: 'r3',
        name: 'Baño',
        category: 'bano',
        widthM: 2.0,
        lengthM: 2.0,
        wallThicknessM: 0.15,
        parentRoomId: 'r1',
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0
      }
    ]);
    expect(overlappedLayout.overlaps).toHaveLength(1);
    expect(overlappedLayout.overlaps[0].roomAName).toBe('Cocina');
    expect(overlappedLayout.overlaps[0].roomBName).toBe('Baño');
    expect(overlappedLayout.overlaps[0].overlapAreaM2).toBeGreaterThan(4.0);
  });
});
