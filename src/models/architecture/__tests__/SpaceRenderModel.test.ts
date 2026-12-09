import { describe, it, expect } from 'vitest';
import type { Space } from '../Space';
import { formatFloorElevationTag } from '../Space';
import {
  getSpaceSurfaceKind,
  getSpaceSurfaceStyle,
  getSpaceInfoLabel,
  getPolygonBounds
} from '../spaceRenderModel';
import { resolveConduitEffectiveLengthM } from '../../electrical/conduitMetrics';
import { createDefaultLevel } from '../Level';
import { ARCHITECTURAL_SPACE_STYLES } from '../../../config';

const makeSpace = (overrides: Partial<Space>): Space =>
  ({
    id: 's1',
    levelId: 'L1',
    name: 'Test',
    category: 'living',
    ceilingHeight: 2.7,
    ...overrides
  }) as Space;

describe('spaceRenderModel - clasificación visual de ambientes', () => {
  it('clasifica por tipo de cubierta y categoría con precedencia vacío > pleno > descubierto > semicubierto', () => {
    expect(getSpaceSurfaceKind(makeSpace({ coverType: 'vacio' }))).toBe('void');
    expect(getSpaceSurfaceKind(makeSpace({ category: 'pleno' }))).toBe('shaft');
    expect(getSpaceSurfaceKind(makeSpace({ coverType: 'descubierto' }))).toBe('open_air');
    expect(getSpaceSurfaceKind(makeSpace({ coverType: 'semicubierto' }))).toBe('semi_covered');
    expect(getSpaceSurfaceKind(makeSpace({ coverType: 'cubierto' }))).toBe('covered');
  });

  it('aplica el color propio del ambiente solo en cubiertos y semicubiertos', () => {
    expect(getSpaceSurfaceStyle('covered', '#abcdef').fill).toBe('#abcdef');
    expect(getSpaceSurfaceStyle('covered').fill).toBe(ARCHITECTURAL_SPACE_STYLES.COVERED.fill);
    expect(getSpaceSurfaceStyle('semi_covered', '#abcdef').fill).toBe('#abcdef');
    expect(getSpaceSurfaceStyle('open_air', '#abcdef').fill).toBe(ARCHITECTURAL_SPACE_STYLES.OPEN_AIR.fill);
    expect(getSpaceSurfaceStyle('void').stroke).toBe(ARCHITECTURAL_SPACE_STYLES.VOID.stroke);
  });

  it('genera rótulos informativos idénticos a los históricos', () => {
    const s = makeSpace({});
    expect(getSpaceInfoLabel(s, 'covered', 12, null)).toBe('12.00 m² · h: 2.70m');
    expect(getSpaceInfoLabel(s, 'void', 4, null)).toBe('4.00 m² · VACÍO / AIRE Y LUZ');
    expect(getSpaceInfoLabel(s, 'shaft', 1, null)).toBe('1.00 m² · PLENO TÉCNICO');
    expect(getSpaceInfoLabel(s, 'open_air', 10, null)).toBe('10.00 m² · DESCUBIERTO (A cielo abierto · 0% AEA)');
    expect(getSpaceInfoLabel(s, 'semi_covered', 10, null)).toBe('10.00 m² · SEMICUBIERTO · h: 2.70m (50% AEA: 5.00 m²)');
    expect(
      getSpaceInfoLabel(s, 'semi_covered', 10, { coveredAreaM2: 6, uncoveredAreaM2: 4, isPartial: true })
    ).toBe('10.00 m² · SEMICUBIERTO (Techado: 6.00 m² · 50% AEA: 3.00 m² | Libre: 4.00 m²)');
  });

  it('calcula la caja envolvente de un polígono', () => {
    expect(getPolygonBounds([{ x: 1, y: 5 }, { x: 4, y: 2 }, { x: 3, y: 9 }])).toEqual({ minX: 1, minY: 2, maxX: 4, maxY: 9 });
  });

  it('formatea NPT y lo incluye en el rótulo solo cuando floorElevation != 0', () => {
    expect(formatFloorElevationTag(0)).toBeNull();
    expect(formatFloorElevationTag(undefined)).toBeNull();
    expect(formatFloorElevationTag(-0.15)).toBe('NPT -0.15m');
    expect(formatFloorElevationTag(0.3)).toBe('NPT +0.30m');

    const patio = makeSpace({ coverType: 'descubierto', floorElevation: -0.15 });
    expect(getSpaceInfoLabel(patio, 'open_air', 10, null)).toBe(
      '10.00 m² · DESCUBIERTO (A cielo abierto · 0% AEA) · NPT -0.15m'
    );

    const livingElevado = makeSpace({ coverType: 'cubierto', floorElevation: 0.3 });
    expect(getSpaceInfoLabel(livingElevado, 'covered', 20, null)).toBe(
      '20.00 m² · h: 2.70m · NPT +0.30m'
    );
  });

  it('resolveConduitEffectiveLengthM incorpora el desnivel de piso (floorElevation) entre ambientes', () => {
    const level = createDefaultLevel('lvl-1', 'PB');
    const levelsMap = new Map([[level.id, level]]);
    const spaces = [
      { id: 'sp-interior', ceilingHeight: 2.7, floorElevation: 0.0 },
      { id: 'sp-patio', ceilingHeight: 2.7, floorElevation: -0.25 }
    ];

    const fromNode = {
      id: 'n1',
      levelId: 'lvl-1',
      spaceId: 'sp-interior',
      x: 0,
      y: 0,
      heightZ: 0.3
    };
    const toNode = {
      id: 'n2',
      levelId: 'lvl-1',
      spaceId: 'sp-patio',
      x: 2,
      y: 0,
      heightZ: 0.3
    };

    // En pared: misma altura relativa (0.30m), pero patio 0.25m más abajo -> dzLocal = 0.25m
    // Total = (2.0 + 0.25) * 1.10 = 2.48 m (vs 2.20 m sin desnivel)
    const wallLen = resolveConduitEffectiveLengthM({
      conduit: { routingPlane: 'wall' },
      fromElement: fromNode,
      toElement: toNode,
      levelsMap,
      spaces
    });
    expect(wallLen).toBeCloseTo(2.48, 2);

    // Por contrapiso ('floor_slab'): baja 0.30 + sube 0.30 + escalón 0.25 = 0.85m vertical
    // Total = (2.0 + 0.85) * 1.10 = 3.14 m
    const floorLen = resolveConduitEffectiveLengthM({
      conduit: { routingPlane: 'floor_slab' },
      fromElement: fromNode,
      toElement: toNode,
      levelsMap,
      spaces
    });
    expect(floorLen).toBeCloseTo(3.14, 2);

    // Por losa superior ('ceiling_slab'): n1 sube 2.70-0.30=2.40m, n2 baja 2.70-(0.30-0.25)=2.65m
    // Total = (2.0 + 2.40 + 2.65) * 1.10 = 7.76 m
    const ceilingLen = resolveConduitEffectiveLengthM({
      conduit: { routingPlane: 'ceiling_slab' },
      fromElement: fromNode,
      toElement: toNode,
      levelsMap,
      spaces
    });
    expect(ceilingLen).toBeCloseTo(7.76, 2);
  });
});
