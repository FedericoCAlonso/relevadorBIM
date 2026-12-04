import { describe, it, expect, beforeEach } from 'vitest';
import { isSpaceCommon, isSpaceOpenAir, type Space } from '../Space';
import { getSpaceInfoLabel, getSpaceSurfaceKind } from '../spaceRenderModel';
import {
  getConduitLengthBreakdown,
  getConduitVerticalTransitions,
  resolveConduitEffectiveLengthM
} from '../../electrical/conduitMetrics';
import { resolveConduitVisualSpec } from '../../electrical/electricalCanvasModel';
import { getPlantaSymbolCategories, getSymbolsByCategory } from '../../electrical/symbolsLib';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import { placeElectricalElementInStore } from '../../../viewmodels/useElectricalViewModel';
import { exportProjectToDxf } from '../../../services/dxfExportService';
import type { Level } from '../Level';

describe('Etapa 2 — Espacios Comunes, Patios/Jardines, Tendido Subterráneo y Símbolos Exteriores', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('1. Clasifica correctamente espacios comunes (scope/categoría), al aire libre y su rótulo informativo + DXF', () => {
    const commonGarden: Space = {
      id: 'sp-garden',
      name: 'Jardín Común',
      category: 'jardin',
      scope: 'comun',
      levelId: 'lvl-1',
      ceilingHeight: 2.7,
      floorElevation: 0,
      coverType: 'descubierto',
      boundaryVertexIds: [],
      wallIds: []
    };

    expect(isSpaceCommon(commonGarden)).toBe(true);
    expect(isSpaceOpenAir(commonGarden)).toBe(true);
    expect(getSpaceSurfaceKind(commonGarden)).toBe('open_air');
    expect(getSpaceInfoLabel(commonGarden, 'open_air', 20, null)).toContain('COMÚN ·');

    const palier: Space = {
      ...commonGarden,
      id: 'sp-palier',
      name: 'Palier',
      category: 'palier',
      scope: undefined,
      coverType: 'cubierto'
    };
    expect(isSpaceCommon(palier)).toBe(true);
  });

  it('2. useProjectStore.addExteriorZone crea un patio/jardín con límites virtuales, soporta Undo y exporta [COMUN] en DXF', () => {
    const store = useProjectStore.getState();
    const spaceId = store.addExteriorZone({
      name: 'Patio Común PB',
      category: 'jardin',
      scope: 'comun',
      boundaryWallType: 'separator',
      widthM: 5,
      lengthM: 4
    });

    const proj = useProjectStore.getState().project;
    expect(proj.spaces).toHaveLength(1);
    expect(proj.walls).toHaveLength(4);
    expect(proj.walls.every((w) => w.wallType === 'separator')).toBe(true);

    const created = proj.spaces.find((s) => s.id === spaceId)!;
    expect(created.name).toBe('Patio Común PB');
    expect(created.coverType).toBe('descubierto');
    expect(created.scope).toBe('comun');

    const dxf = exportProjectToDxf(proj);
    expect(dxf).toContain('Patio Común PB [COMUN]');

    // Undo revierte la creación atómicamente
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project.spaces).toHaveLength(0);
    expect(useProjectStore.getState().project.walls).toHaveLength(0);
  });

  it('3. Tendido subterráneo (underground) calcula bajada + zanja + subida con profundidad configurable y trazo discontinuo', () => {
    const levelsMap = new Map<string, Level>([
      ['lvl-1', { id: 'lvl-1', name: 'PB', order: 0, elevationZ: 0, floorToFloorHeight: 2.9, slabThickness: 0.2 }]
    ]);

    const pillar = { id: 'n1', levelId: 'lvl-1', spaceId: 'sp-1', x: 0, y: 0, heightZ: 1.4 };
    const lamp = { id: 'n2', levelId: 'lvl-1', spaceId: 'sp-1', x: 6, y: 8, heightZ: 2.2 };

    // Distancia horizontal directa = hypot(6, 8) = 10.0m
    // Profundidad zanja = 0.70m -> dzLocal = (1.4 + 0.7) + (2.2 + 0.7) = 2.1 + 2.9 = 5.0m
    // Total con 10% holgura = (10 + 5) * 1.10 = 16.50m
    const breakdown = getConduitLengthBreakdown({
      fromElement: pillar,
      toElement: lamp,
      levelsMap,
      routingPlane: 'underground',
      undergroundDepthM: 0.7
    });

    expect(breakdown.distPlantaHorizontal).toBeCloseTo(10.0, 2);
    expect(breakdown.dzLocal).toBeCloseTo(5.0, 2);
    expect(breakdown.totalLengthM).toBeCloseTo(16.5, 2);

    const effective = resolveConduitEffectiveLengthM({
      conduit: { routingPlane: 'underground', undergroundDepthM: 0.8 },
      fromElement: pillar,
      toElement: lamp,
      levelsMap
    });
    // Con zanja 0.80m -> dzLocal = 5.20 -> (10 + 5.20) * 1.10 = 16.72m
    expect(effective).toBeCloseTo(16.72, 2);

    const trans = getConduitVerticalTransitions(1.4, 2.2, 0.3, 'underground');
    expect(trans.hasTransition).toBe(true);
    expect(trans.fromType).toBe('bajada');
    expect(trans.toType).toBe('subida');

    const visual = resolveConduitVisualSpec(
      { material: 'pvc_rigido_metrico', diameterMM: 25, routingPlane: 'underground' },
      [],
      false
    );
    expect(visual.strokeDasharray).toBe('10 4 2 4');
    expect(visual.planeGlyph).toBe('⬇');
  });

  it('4. Símbolos de exterior y comunes están disponibles en catálogo de planta y se colocan sobre suelo sin requerir pared', () => {
    const categories = getPlantaSymbolCategories();
    expect(categories.some((c) => c.id === 'exteriores')).toBe(true);

    const exteriorSymbols = getSymbolsByCategory('exteriores');
    expect(exteriorSymbols.length).toBeGreaterThanOrEqual(5);
    expect(exteriorSymbols.map((s) => s.id)).toContain('sym-planta-farola-jardin');
    expect(exteriorSymbols.map((s) => s.id)).toContain('sym-planta-camara-piso');
    expect(exteriorSymbols.map((s) => s.id)).toContain('sym-planta-motor-porton');

    const camara = placeElectricalElementInStore({
      worldX: 2.5,
      worldY: 2.0,
      symbolId: 'sym-planta-camara-piso',
      autoConnectConduits: false
    });
    expect(camara).not.toBeNull();
    expect('placement' in camara! && camara.placement).toBe('floor');
    expect(camara!.heightZ).toBe(0);
    expect(camara!.wallId).toBeNull();

    const farola = placeElectricalElementInStore({
      worldX: 4.5,
      worldY: 2.0,
      symbolId: 'sym-planta-farola-jardin',
      autoConnectConduits: false
    });
    expect(farola).not.toBeNull();
    expect('placement' in farola! && farola.placement).toBe('floor');
    expect(farola!.heightZ).toBe(2.2);
  });
});
