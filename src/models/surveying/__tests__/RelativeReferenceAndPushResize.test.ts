import { describe, it, expect, beforeEach } from 'vitest';
import { createEmptyProject } from '../../architecture/BuildingProject';
import {
  getSpaceOrthogonalDimensions,
  resizeSpaceOrthogonal
} from '../../architecture/SpaceOrthogonalResize';
import { materializeSchematicIntoProject, type SchematicRoomDraft } from '../SchematicBuilder';
import {
  resolveNearestReferenceAnchor,
  applyRelativeReferencePosition
} from '../RelativeReferenceEngine';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import { useRelativeReferenceStore } from '../../../viewmodels/useRelativeReferenceStore';

describe('Empuje de Vecinos (SpaceOrthogonalResize) y Referencias Arbitrarias (RelativeReferenceEngine)', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
    useRelativeReferenceStore.getState().cancel();
  });

  it('empuja ambientes vecinos y sus bocas rígidamente al redimensionar con propagation=push_neighbors', () => {
    const baseProject = createEmptyProject('Esquema Empuje');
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
        lengthM: 4.0,
        wallThicknessM: 0.15,
        parentRoomId: 'r1',
        attachSide: 'east',
        alignment: 'start',
        offsetM: 0,
        quickOutlets: [{ symbolId: 'sym-planta-boca-techo', count: 1 }]
      }
    ];

    const { project } = materializeSchematicIntoProject({
      project: baseProject,
      levelId: 'level-1',
      drafts
    });

    const living = project.spaces.find((s) => s.name === 'Living')!;
    const cocina = project.spaces.find((s) => s.name === 'Cocina')!;
    const cocinaDimsBefore = getSpaceOrthogonalDimensions(cocina, project);
    const livingDimsBefore = getSpaceOrthogonalDimensions(living, project);
    const cocinaLightBefore = project.electricalElements.find((e) => e.spaceId === cocina.id)!;

    // Ensanchar Living en +0.60 m hacia +X con empuje de vecinos
    const resized = resizeSpaceOrthogonal({
      spaceId: living.id,
      project,
      axis: 'width',
      newDimensionM: Number((livingDimsBefore.widthM + 0.6).toFixed(3)),
      direction: 'positive',
      propagation: 'push_neighbors'
    });

    const livingAfter = resized.spaces.find((s) => s.id === living.id)!;
    const cocinaAfter = resized.spaces.find((s) => s.id === cocina.id)!;
    const livingDimsAfter = getSpaceOrthogonalDimensions(livingAfter, resized);
    const cocinaDimsAfter = getSpaceOrthogonalDimensions(cocinaAfter, resized);
    const cocinaLightAfter = resized.electricalElements.find((e) => e.id === cocinaLightBefore.id)!;

    expect(livingDimsAfter.widthM).toBeCloseTo(livingDimsBefore.widthM + 0.6, 2);
    // Cocina mantiene su ancho intacto y se traslada +0.60 m en X
    expect(cocinaDimsAfter.widthM).toBeCloseTo(cocinaDimsBefore.widthM, 2);
    expect(cocinaDimsAfter.minX).toBeCloseTo(cocinaDimsBefore.minX + 0.6, 2);
    expect(cocinaDimsAfter.maxX).toBeCloseTo(cocinaDimsBefore.maxX + 0.6, 2);
    // La boca de techo dentro de Cocina acompañó el traslado
    expect(cocinaLightAfter.x).toBeCloseTo(cocinaLightBefore.x + 0.6, 2);
  });

  it('imanta referencias arbitrarias a vértice o jamba cercana y ubica una boca en pared con precisión', () => {
    const project = createEmptyProject('Ref Boca');
    const lvl = project.activeLevelId;
    project.panels = [];
    project.vertices = [
      { id: 'v1', x: 0, y: 0 },
      { id: 'v2', x: 5, y: 0 }
    ];
    project.walls = [
      {
        id: 'w1',
        levelId: lvl,
        startVertexId: 'v1',
        endVertexId: 'v2',
        thickness: 0.15,
        height: 2.7
      }
    ];
    project.openings = [
      {
        id: 'op1',
        wallId: 'w1',
        type: 'door',
        width: 0.8,
        height: 2.05,
        sill: 0,
        distanceAlongWall: 1.0,
        swing: 'left_in'
      }
    ];
    project.electricalElements = [
      {
        id: 'el1',
        levelId: lvl,
        spaceId: 'espacio-principal',
        x: 3.5,
        y: 0.075,
        heightZ: 0.3,
        wallId: 'w1',
        wallOffset: 3.5,
        symbolId: 'sym-planta-toma',
        placement: 'wall'
      }
    ];

    // Clic cerca del vértice v1 (0, 0) => imanta a esquina de muro
    const cornerAnchor = resolveNearestReferenceAnchor({
      worldPos: { x: 0.08, y: 0.05 },
      project,
      excludeTarget: { type: 'electrical_element', id: 'el1' }
    });
    expect(cornerAnchor.kind).toBe('vertex');
    expect(cornerAnchor.point).toEqual({ x: 0, y: 0 });

    // Ubicar la boca exactamente a 2.25 m desde v1 a lo largo del muro
    const moved = applyRelativeReferencePosition({
      project,
      target: { type: 'electrical_element', id: 'el1' },
      anchorPoint: cornerAnchor.point,
      targetDistanceM: 2.25,
      axisMode: 'along_wall'
    });

    const movedEl = moved.electricalElements.find((e) => e.id === 'el1')!;
    expect(movedEl.x).toBeCloseTo(2.25, 2);
    expect(movedEl.wallOffset).toBeCloseTo(2.25, 2);
    expect(movedEl.y).toBeCloseTo(0.075, 3);
  });

  it('ubica una abertura a distancia exacta desde una esquina y soporta flujo completo con useRelativeReferenceStore + Undo', () => {
    const store = useProjectStore.getState();
    store.applySchematicDrafts({
      drafts: [
        {
          id: 'r1',
          name: 'Oficina',
          category: 'otro',
          widthM: 4.0,
          lengthM: 3.0,
          wallThicknessM: 0.2,
          parentRoomId: null,
          attachSide: 'east',
          alignment: 'start',
          offsetM: 0,
          quickOutlets: [{ symbolId: 'sym-planta-boca-techo', count: 1 }]
        }
      ]
    });

    const light = useProjectStore.getState().project.electricalElements[0];
    const initialX = light.x;

    const refStore = useRelativeReferenceStore.getState();
    refStore.startForTarget({ type: 'electrical_element', id: light.id });
    expect(useRelativeReferenceStore.getState().isActive).toBe(true);

    // Tocar cerca de la esquina (0, 0)
    useRelativeReferenceStore.getState().pickAnchorAtWorldPoint({ x: 0.05, y: 0.05 });
    expect(useRelativeReferenceStore.getState().anchor?.kind).toBe('vertex');

    useRelativeReferenceStore.getState().setAxisMode('x');
    useRelativeReferenceStore.getState().setDistanceInput('1.50');
    const applied = useRelativeReferenceStore.getState().confirmApply();
    expect(applied).toBe(true);
    expect(useRelativeReferenceStore.getState().isActive).toBe(false);

    const movedLight = useProjectStore.getState().project.electricalElements.find((e) => e.id === light.id)!;
    expect(movedLight.x).toBeCloseTo(1.5, 2);

    // Undo restaura la posición original
    useProjectStore.getState().undo();
    const undoneLight = useProjectStore.getState().project.electricalElements.find((e) => e.id === light.id)!;
    expect(undoneLight.x).toBeCloseTo(initialX, 2);
  });
});
