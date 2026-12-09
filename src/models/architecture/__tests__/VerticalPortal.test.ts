import { describe, it, expect, beforeEach } from 'vitest';
import {
  createDefaultVerticalPortal,
  isPortalVisibleOnLevel,
  getPortalLevelsBadge,
  getVerticalPortalPolygon,
  computeStairsRenderGeometry,
  computeElevatorRenderGeometry,
  type VerticalPortal
} from '../VerticalPortal';
import type { Level } from '../Level';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import { exportProjectToDxf } from '../../../services/dxfExportService';

const LEVELS: Level[] = [
  { id: 'lvl-pb', name: 'Planta Baja', order: 0, elevationZ: 0, floorToFloorHeight: 3.0, slabThickness: 0.2 },
  { id: 'lvl-p1', name: 'Piso 1', order: 1, elevationZ: 3.0, floorToFloorHeight: 3.0, slabThickness: 0.2 },
  { id: 'lvl-p2', name: 'Piso 2', order: 2, elevationZ: 6.0, floorToFloorHeight: 3.0, slabThickness: 0.2 }
];

describe('VerticalPortal — Escaleras, Ascensores y Plenos Multinivel', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('1. createDefaultVerticalPortal genera configuraciones coherentes para escalera, ascensor y pleno', () => {
    const stairs = createDefaultVerticalPortal({
      type: 'stairs',
      baseLevelId: 'lvl-pb',
      targetLevelId: 'lvl-p1',
      x: 2,
      y: 3
    });
    expect(stairs.type).toBe('stairs');
    expect(stairs.stairsConfig?.shape).toBe('straight');
    expect(stairs.width).toBeGreaterThan(0.8);

    const elev = createDefaultVerticalPortal({
      type: 'elevator',
      baseLevelId: 'lvl-pb',
      targetLevelId: 'lvl-p2',
      x: 5,
      y: 5
    });
    expect(elev.type).toBe('elevator');
    expect(elev.elevatorConfig?.motorPowerKW).toBeGreaterThan(0);

    const shaft = createDefaultVerticalPortal({
      type: 'shaft',
      baseLevelId: 'lvl-pb',
      targetLevelId: 'lvl-p2',
      x: 1,
      y: 1
    });
    expect(shaft.type).toBe('shaft');
    expect(shaft.width).toBeLessThan(1.0);
  });

  it('2. isPortalVisibleOnLevel proyecta automáticamente el portal en planta base, intermedias y llegada', () => {
    const elevator: VerticalPortal = {
      id: 'vp-1',
      ...createDefaultVerticalPortal({
        type: 'elevator',
        baseLevelId: 'lvl-pb',
        targetLevelId: 'lvl-p2',
        x: 3,
        y: 3
      })
    };

    expect(isPortalVisibleOnLevel(elevator, 'lvl-pb', LEVELS)).toEqual({ visible: true, role: 'base' });
    expect(isPortalVisibleOnLevel(elevator, 'lvl-p1', LEVELS)).toEqual({ visible: true, role: 'intermediate' });
    expect(isPortalVisibleOnLevel(elevator, 'lvl-p2', LEVELS)).toEqual({ visible: true, role: 'top' });
    expect(getPortalLevelsBadge(elevator, LEVELS)).toBe('PB → P2');

    // Con lista explícita servedLevelIds solo aparece en los niveles marcados
    const partial: VerticalPortal = { ...elevator, servedLevelIds: ['lvl-pb', 'lvl-p1'] };
    expect(isPortalVisibleOnLevel(partial, 'lvl-p2', LEVELS).visible).toBe(false);
    expect(getPortalLevelsBadge(partial, LEVELS)).toBe('PB → P1');
  });

  it('3. getVerticalPortalPolygon respeta el centro y la rotación en grados', () => {
    const portal: VerticalPortal = {
      id: 'vp-rot',
      ...createDefaultVerticalPortal({ type: 'stairs', baseLevelId: 'lvl-pb', x: 4, y: 2 }),
      width: 1.0,
      length: 3.0,
      rotationDeg: 90
    };

    const poly = getVerticalPortalPolygon(portal);
    expect(poly).toHaveLength(4);
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    // Al rotar 90°, el largo (3.0m) pasa a eje X y el ancho (1.0m) al eje Y
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(3.0, 2);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(1.0, 2);
  });

  it('4. computeStairsRenderGeometry genera pedadas, línea de marcha y flecha para recta, L y U', () => {
    const straight = computeStairsRenderGeometry({
      width: 1.0,
      length: 2.8,
      stairsConfig: { shape: 'straight', direction: 'up', treadsCount: 14, riserHeight: 0.175, treadDepth: 0.26, hasHandrail: true }
    });
    expect(straight.treads).toHaveLength(13);
    expect(straight.cutLine).toBeDefined();
    expect(straight.directionLabel).toBe('SUBE');

    const uStairs = computeStairsRenderGeometry({
      width: 2.2,
      length: 2.8,
      stairsConfig: { shape: 'U', direction: 'down', treadsCount: 16, riserHeight: 0.175, treadDepth: 0.26, hasHandrail: true }
    });
    expect(uStairs.dividerLine).toBeDefined();
    expect(uStairs.walkPath).toHaveLength(4);
    expect(uStairs.directionLabel).toBe('BAJA');

    const lStairs = computeStairsRenderGeometry({
      width: 2.0,
      length: 2.4,
      stairsConfig: { shape: 'L', direction: 'up', treadsCount: 12, riserHeight: 0.175, treadDepth: 0.26, hasHandrail: true }
    });
    expect(lStairs.walkPath).toHaveLength(3);
    expect(lStairs.treads.length).toBeGreaterThan(8);
  });

  it('5. computeElevatorRenderGeometry ubica la puerta en el lado configurado', () => {
    const south = computeElevatorRenderGeometry({
      width: 1.6,
      length: 1.6,
      elevatorConfig: { capacityKg: 450, motorPowerKW: 5.5, hasMachineRoomAbove: true, doorType: 'telescopic', doorSide: 'south' }
    });
    expect(south.doorLine.y1).toBeCloseTo(0.8, 2);

    const north = computeElevatorRenderGeometry({
      width: 1.6,
      length: 1.6,
      elevatorConfig: { capacityKg: 450, motorPowerKW: 5.5, hasMachineRoomAbove: true, doorType: 'central', doorSide: 'north' }
    });
    expect(north.doorLine.y1).toBeCloseTo(-0.8, 2);
  });

  it('6. Store CRUD (addVerticalPortal, updateVerticalPortal, deleteVerticalPortal) soporta Undo y exportación DXF', () => {
    const store = useProjectStore.getState();
    const baseLevelId = store.project.activeLevelId;

    const id = store.addVerticalPortal(
      createDefaultVerticalPortal({
        type: 'stairs',
        baseLevelId,
        targetLevelId: baseLevelId,
        x: 2.5,
        y: 3.0
      })
    );

    expect(useProjectStore.getState().project.verticalPortals).toHaveLength(1);
    expect(useProjectStore.getState().selectedEntity).toEqual({ type: 'vertical_portal', id });

    // Actualizar posición y rotación
    useProjectStore.getState().updateVerticalPortal(id, { x: 4.0, rotationDeg: 90 });
    const updated = useProjectStore.getState().project.verticalPortals[0];
    expect(updated.x).toBe(4.0);
    expect(updated.rotationDeg).toBe(90);

    // Verificar exportación DXF en capa ARQ_CIRCULACION_VERT
    const dxf = exportProjectToDxf(useProjectStore.getState().project);
    expect(dxf).toContain('ARQ_CIRCULACION_VERT');
    expect(dxf).toContain('Escalera Principal');

    // Eliminar y recuperar con Undo
    useProjectStore.getState().deleteVerticalPortal(id);
    expect(useProjectStore.getState().project.verticalPortals).toHaveLength(0);
    expect(useProjectStore.getState().selectedEntity).toBeNull();

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.verticalPortals).toHaveLength(1);
  });

  it('7. computeElevatorRenderGeometry genera puerta arquitectónica diferenciada (telescópica, central y manual batiente) y acota su ancho al hueco', () => {
    const telescopic = computeElevatorRenderGeometry({
      width: 1.6,
      length: 1.6,
      elevatorConfig: {
        capacityKg: 450,
        motorPowerKW: 5.5,
        hasMachineRoomAbove: true,
        doorType: 'telescopic',
        doorSide: 'south',
        doorWidthM: 0.8
      }
    });
    expect(telescopic.doorWidthM).toBeCloseTo(0.8, 3);
    expect(telescopic.doorJambs).toHaveLength(2);
    expect(telescopic.doorLeaves).toHaveLength(2);
    expect(telescopic.doorArrows).toHaveLength(3);
    expect(telescopic.doorSwingArc).toBeUndefined();

    const central = computeElevatorRenderGeometry({
      width: 1.6,
      length: 1.6,
      elevatorConfig: {
        capacityKg: 450,
        motorPowerKW: 5.5,
        hasMachineRoomAbove: true,
        doorType: 'central',
        doorSide: 'east',
        doorWidthM: 0.9
      }
    });
    expect(central.doorWidthM).toBeCloseTo(0.9, 3);
    expect(central.doorLeaves).toHaveLength(2);
    expect(central.doorArrows).toHaveLength(6);
    expect(central.doorCutLine.x1).toBeCloseTo(0.8, 3);
    expect(central.doorCutLine.x2).toBeCloseTo(0.8, 3);

    const manual = computeElevatorRenderGeometry({
      width: 1.6,
      length: 1.6,
      elevatorConfig: {
        capacityKg: 450,
        motorPowerKW: 5.5,
        hasMachineRoomAbove: true,
        doorType: 'manual',
        doorSide: 'west',
        doorWidthM: 0.8
      }
    });
    expect(manual.doorLeaves).toHaveLength(1);
    expect(manual.doorArrows).toHaveLength(0);
    expect(manual.doorSwingArc).toBeDefined();
    expect(manual.doorSwingArc?.sweepFlag).toBe(1);
    expect(manual.doorSwingArc?.sampledPoints).toHaveLength(9);
    // La hoja batiente abre hacia afuera del hueco (en lado oeste: x < -hw)
    expect(manual.doorLeaves[0].x2).toBeCloseTo(-1.6, 2);

    // Ancho solicitado mayor que la cara del pasadizo se recorta respetando jambas
    const clamped = computeElevatorRenderGeometry({
      width: 1.0,
      length: 1.4,
      elevatorConfig: {
        capacityKg: 300,
        motorPowerKW: 4,
        hasMachineRoomAbove: false,
        doorType: 'telescopic',
        doorSide: 'north',
        doorWidthM: 1.2
      }
    });
    expect(clamped.doorWidthM).toBeLessThanOrEqual(0.85);
    expect(clamped.doorWidthM).toBeGreaterThanOrEqual(0.55);
  });

  it('8. La exportación DXF incluye las jambas, hojas y arco de puerta del ascensor en ARQ_CIRCULACION_VERT', () => {
    const store = useProjectStore.getState();
    const baseLevelId = store.project.activeLevelId;
    store.addVerticalPortal({
      ...createDefaultVerticalPortal({
        type: 'elevator',
        baseLevelId,
        targetLevelId: baseLevelId,
        x: 3.0,
        y: 3.0
      }),
      elevatorConfig: {
        capacityKg: 450,
        motorPowerKW: 5.5,
        hasMachineRoomAbove: true,
        doorType: 'manual',
        doorSide: 'south',
        doorWidthM: 0.8
      }
    });

    const dxf = exportProjectToDxf(useProjectStore.getState().project);
    const portalLineMatches = dxf.match(/LINE\n8\nARQ_CIRCULACION_VERT/g) ?? [];
    // 4 bordes + 2 diagonales + 2 jambas + 1 hoja + 8 segmentos de arco = 17 líneas
    expect(portalLineMatches.length).toBeGreaterThanOrEqual(17);
  });
});
