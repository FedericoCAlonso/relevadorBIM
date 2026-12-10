/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PRUEBAS UNITARIAS: FieldPhoto.test.ts
 * Cobertura del modelo de evidencia fotográfica de campo, compresión/métricas,
 * agrupación para anexo de memoria, migración y limpieza en cascada en store.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  computeConstrainedPhotoDimensions,
  estimateDataUrlByteSize,
  formatPhotoByteSize,
  getFieldPhotosForTarget,
  pruneFieldPhotosForTarget,
  groupFieldPhotosForReport,
  type FieldPhotoAttachment
} from '../FieldPhoto';
import { createEmptyProject } from '../../architecture/BuildingProject';
import { migrateLoadedProject } from '../../architecture/projectMigration';
import { useProjectStore } from '../../../viewmodels/useProjectStore';

function makePhoto(overrides: Partial<FieldPhotoAttachment> = {}): FieldPhotoAttachment {
  return {
    id: overrides.id ?? 'photo-1',
    targetType: overrides.targetType ?? 'electrical_element',
    targetId: overrides.targetId ?? 'el-1',
    levelId: overrides.levelId ?? 'level-pb',
    caption: overrides.caption ?? 'Interior de caja',
    imageDataUrl: overrides.imageDataUrl ?? 'data:image/jpeg;base64,AAAA',
    thumbnailDataUrl: overrides.thumbnailDataUrl ?? 'data:image/jpeg;base64,AA==',
    mimeType: overrides.mimeType ?? 'image/jpeg',
    widthPx: overrides.widthPx ?? 1280,
    heightPx: overrides.heightPx ?? 960,
    sizeBytes: overrides.sizeBytes ?? 120_000,
    createdAt: overrides.createdAt ?? 1000
  };
}

describe('Modelo de Evidencia Fotográfica de Campo (FieldPhoto)', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject();
  });

  it('calcula dimensiones escaladas preservando relación de aspecto sin agrandar fotos chicas', () => {
    expect(computeConstrainedPhotoDimensions(4000, 3000, 1280)).toEqual({
      widthPx: 1280,
      heightPx: 960
    });
    expect(computeConstrainedPhotoDimensions(2000, 4000, 1280)).toEqual({
      widthPx: 640,
      heightPx: 1280
    });
    expect(computeConstrainedPhotoDimensions(800, 600, 1280)).toEqual({
      widthPx: 800,
      heightPx: 600
    });
  });

  it('estima tamaño en bytes de DataURL base64 y formatea legiblemente', () => {
    const base64 = 'A'.repeat(4000);
    const bytes = estimateDataUrlByteSize(`data:image/jpeg;base64,${base64}`);
    expect(bytes).toBe(3000);
    expect(formatPhotoByteSize(3000)).toBe('3 KB');
    expect(formatPhotoByteSize(2 * 1024 * 1024)).toBe('2.00 MB');
  });

  it('filtra y elimina fotos por entidad destino preservando otras entidades', () => {
    const photos: FieldPhotoAttachment[] = [
      makePhoto({ id: 'p1', targetType: 'electrical_element', targetId: 'el-1', createdAt: 200 }),
      makePhoto({ id: 'p2', targetType: 'electrical_element', targetId: 'el-1', createdAt: 100 }),
      makePhoto({ id: 'p3', targetType: 'panel', targetId: 'pan-1', createdAt: 300 })
    ];

    const forEl1 = getFieldPhotosForTarget(photos, 'electrical_element', 'el-1');
    expect(forEl1.map((p) => p.id)).toEqual(['p2', 'p1']);

    const pruned = pruneFieldPhotosForTarget(photos, 'electrical_element', 'el-1');
    expect(pruned.map((p) => p.id)).toEqual(['p3']);
  });

  it('agrupa fotografías para el anexo de memoria ordenando Tableros, Ambientes y Bocas', () => {
    const project = createEmptyProject('Obra Test Fotos');
    const levelId = project.activeLevelId;
    const panelId = project.panels[0].id;

    project.spaces.push({
      id: 'space-cocina',
      levelId,
      name: 'Cocina',
      category: 'cocina',
      wallIds: [],
      boundaryVertexIds: [],
      floorElevation: 0,
      ceilingHeight: 2.7
    });
    project.electricalElements.push({
      id: 'el-tug-1',
      levelId,
      spaceId: 'space-cocina',
      symbolId: 'sym-planta-toma',
      placement: 'wall',
      x: 1,
      y: 1,
      heightZ: 0.4,
      rotation: 0,
      label: 'TUG1'
    });
    project.fieldPhotos = [
      makePhoto({ id: 'pboca', targetType: 'electrical_element', targetId: 'el-tug-1', levelId }),
      makePhoto({ id: 'pspace', targetType: 'space', targetId: 'space-cocina', levelId }),
      makePhoto({ id: 'ppanel', targetType: 'panel', targetId: panelId, levelId })
    ];

    const groups = groupFieldPhotosForReport(project);
    expect(groups.map((g) => g.targetType)).toEqual(['panel', 'space', 'electrical_element']);
    expect(groups[0].targetLabel).toContain('Tablero');
    expect(groups[1].targetLabel).toBe('Cocina');
    expect(groups[2].targetLabel).toBe('Boca TUG1');
  });

  it('inicializa fieldPhotos vacío al migrar un proyecto legacy sin esa propiedad', () => {
    const legacy = createEmptyProject('Legacy');
    delete legacy.fieldPhotos;
    const migrated = migrateLoadedProject(legacy);
    expect(Array.isArray(migrated.fieldPhotos)).toBe(true);
    expect(migrated.fieldPhotos).toHaveLength(0);
  });

  it('soporta CRUD en el store y limpieza en cascada al eliminar boca, tablero o ambiente', () => {
    const store = useProjectStore.getState();
    const levelId = store.project.activeLevelId;
    const basePanelId = store.project.panels[0].id;

    // Agregar segundo tablero para poder borrar uno
    store.addPanel({
      id: 'pan-sec-1',
      name: 'TS Planta Alta',
      type: 'seccional',
      levelId,
      spaceId: 'espacio-principal',
      x: 2,
      y: 2,
      heightZ: 1.4,
      symbolId: 'sym-planta-ts',
      isThreePhase: false,
      mainBreakerAmperageA: 25,
      mainDifferentialAmperageA: 40,
      hasEarthBar: true,
      incomings: []
    });

    // Agregar una boca eléctrica
    store.addElectricalElement({
      id: 'el-cam-1',
      levelId,
      spaceId: 'espacio-principal',
      symbolId: 'sym-planta-boca-techo',
      placement: 'ceiling',
      x: 1,
      y: 1,
      heightZ: 2.7,
      rotation: 0,
      label: 'B1'
    });

    const photoElId = store.addFieldPhoto({
      targetType: 'electrical_element',
      targetId: 'el-cam-1',
      levelId,
      caption: 'Inicial',
      imageDataUrl: 'data:image/jpeg;base64,AAAA',
      thumbnailDataUrl: 'data:image/jpeg;base64,AA==',
      mimeType: 'image/jpeg',
      widthPx: 800,
      heightPx: 600,
      sizeBytes: 50_000
    });

    const photoPanelId = store.addFieldPhoto({
      targetType: 'panel',
      targetId: 'pan-sec-1',
      levelId,
      caption: 'Frente abierto',
      imageDataUrl: 'data:image/jpeg;base64,BBBB',
      thumbnailDataUrl: 'data:image/jpeg;base64,BB==',
      mimeType: 'image/jpeg',
      widthPx: 800,
      heightPx: 600,
      sizeBytes: 60_000
    });

    const photoBasePanelId = store.addFieldPhoto({
      targetType: 'panel',
      targetId: basePanelId,
      levelId,
      caption: 'TP principal',
      imageDataUrl: 'data:image/jpeg;base64,CCCC',
      thumbnailDataUrl: 'data:image/jpeg;base64,CC==',
      mimeType: 'image/jpeg',
      widthPx: 800,
      heightPx: 600,
      sizeBytes: 55_000
    });

    store.updateFieldPhotoCaption(photoElId, 'Caja octogonal techo');
    expect(
      useProjectStore.getState().project.fieldPhotos?.find((p) => p.id === photoElId)?.caption
    ).toBe('Caja octogonal techo');

    // Al eliminar la boca, se limpian automáticamente sus fotos
    store.deleteElectricalElement('el-cam-1');
    expect(
      useProjectStore.getState().project.fieldPhotos?.some((p) => p.id === photoElId)
    ).toBe(false);

    // Al eliminar el tablero seccional, se limpian sus fotos pero se conserva la del principal
    store.deletePanel('pan-sec-1');
    const remainingIds = useProjectStore.getState().project.fieldPhotos?.map((p) => p.id) || [];
    expect(remainingIds).not.toContain(photoPanelId);
    expect(remainingIds).toContain(photoBasePanelId);

    // Borrado directo de foto
    store.deleteFieldPhoto(photoBasePanelId);
    expect(useProjectStore.getState().project.fieldPhotos).toHaveLength(0);
  });
});
