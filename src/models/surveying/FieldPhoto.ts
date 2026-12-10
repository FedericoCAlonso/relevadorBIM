/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO DE DOMINIO PURO: FieldPhoto.ts
 * Responsabilidad Única (SRP):
 * Entidad de evidencia fotográfica de campo vinculada a elementos del modelo
 * BIM (Bocas Eléctricas, Tableros y Ambientes), configuración centralizada
 * de compresión offline y utilidades puras de agrupación/resolución.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from '../architecture/BuildingProject';

export type FieldPhotoTargetType = 'electrical_element' | 'panel' | 'space';

export interface FieldPhotoAttachment {
  id: string;
  targetType: FieldPhotoTargetType;
  targetId: string;
  levelId: string;
  caption: string;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  mimeType: string;
  widthPx: number;
  heightPx: number;
  sizeBytes: number;
  createdAt: number;
}

export interface FieldPhotoTargetTypeMeta {
  readonly id: FieldPhotoTargetType;
  readonly label: string;
  readonly pluralLabel: string;
  readonly captionPlaceholder: string;
}

export const FIELD_PHOTO_TARGET_META: Readonly<Record<FieldPhotoTargetType, FieldPhotoTargetTypeMeta>> = {
  electrical_element: {
    id: 'electrical_element',
    label: 'Boca / Caja',
    pluralLabel: 'Bocas y Cajas',
    captionPlaceholder: 'Ej: Interior de caja, empalmes, módulos...'
  },
  panel: {
    id: 'panel',
    label: 'Tablero',
    pluralLabel: 'Tableros Eléctricos',
    captionPlaceholder: 'Ej: Frente abierto, térmicas, bornera PAT...'
  },
  space: {
    id: 'space',
    label: 'Ambiente',
    pluralLabel: 'Ambientes',
    captionPlaceholder: 'Ej: Vista general pared norte, cielorraso...'
  }
} as const;

export const FIELD_PHOTO_CAPTION_PRESETS: Readonly<Record<FieldPhotoTargetType, readonly string[]>> = {
  electrical_element: [
    'Interior de caja',
    'Empalmes / conductores',
    'Frente y bastidor',
    'Medición en bornera'
  ],
  panel: [
    'Frente cerrado',
    'Frente abierto (protecciones)',
    'Cableado interno / bornera PAT',
    'Etiquetado de circuitos'
  ],
  space: [
    'Vista general',
    'Pared / encuentro',
    'Cielorraso / pase',
    'Detalle constructivo'
  ]
} as const;

/**
 * Constantes centralizadas de compresión y límites para almacenamiento offline
 * en IndexedDB y respaldo portable JSON.
 */
export const FIELD_PHOTO_CONFIG = {
  MAX_FULL_DIMENSION_PX: 1280,
  FULL_JPEG_QUALITY: 0.78,
  MAX_THUMB_DIMENSION_PX: 240,
  THUMB_JPEG_QUALITY: 0.68,
  OUTPUT_MIME_TYPE: 'image/jpeg',
  MAX_PHOTOS_PER_TARGET: 12,
  ACCEPTED_IMAGE_MIME: 'image/*'
} as const;

export interface ResolvedFieldPhotoGroup {
  targetType: FieldPhotoTargetType;
  targetId: string;
  targetLabel: string;
  levelName: string;
  photos: FieldPhotoAttachment[];
}

/**
 * Calcula las dimensiones escaladas preservando estrictamente la relación de aspecto
 * dentro del límite máximo especificado en píxeles.
 */
export function computeConstrainedPhotoDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDimensionPx: number
): { widthPx: number; heightPx: number } {
  const safeW = Math.max(1, Math.round(naturalWidth));
  const safeH = Math.max(1, Math.round(naturalHeight));
  const maxDim = Math.max(1, Math.round(maxDimensionPx));

  const longest = Math.max(safeW, safeH);
  if (longest <= maxDim) {
    return { widthPx: safeW, heightPx: safeH };
  }

  const ratio = maxDim / longest;
  return {
    widthPx: Math.max(1, Math.round(safeW * ratio)),
    heightPx: Math.max(1, Math.round(safeH * ratio))
  };
}

/**
 * Estima el tamaño en bytes de un Data URL codificado en base64.
 */
export function estimateDataUrlByteSize(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const base64Length = dataUrl.length - commaIdx - 1;
  return Math.max(0, Math.floor((base64Length * 3) / 4));
}

/**
 * Formatea un tamaño en bytes en formato legible (KB / MB).
 */
export function formatPhotoByteSize(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return '0 KB';
  if (sizeBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  }
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Filtra las fotografías vinculadas a una entidad específica del proyecto.
 */
export function getFieldPhotosForTarget(
  photos: ReadonlyArray<FieldPhotoAttachment> | undefined,
  targetType: FieldPhotoTargetType,
  targetId: string
): FieldPhotoAttachment[] {
  if (!Array.isArray(photos) || photos.length === 0) return [];
  return photos
    .filter((p) => p.targetType === targetType && p.targetId === targetId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * Remueve las fotografías asociadas a una entidad eliminada (limpieza en cascada).
 */
export function pruneFieldPhotosForTarget(
  photos: ReadonlyArray<FieldPhotoAttachment> | undefined,
  targetType: FieldPhotoTargetType,
  targetId: string
): FieldPhotoAttachment[] {
  if (!Array.isArray(photos) || photos.length === 0) return [];
  return photos.filter((p) => !(p.targetType === targetType && p.targetId === targetId));
}

/**
 * Resuelve un nombre legible de destino (Ambiente, Tablero o Boca) para anexos y reportes.
 */
export function resolveFieldPhotoTargetLabel(
  project: BuildingProject,
  targetType: FieldPhotoTargetType,
  targetId: string
): string {
  if (targetType === 'panel') {
    const panel = project.panels.find((p) => p.id === targetId);
    return panel?.name || 'Tablero';
  }
  if (targetType === 'space') {
    const space = project.spaces.find((s) => s.id === targetId);
    return space?.name || 'Ambiente';
  }
  const el = project.electricalElements.find((e) => e.id === targetId);
  if (!el) return 'Boca Eléctrica';
  return el.label?.trim() ? `Boca ${el.label.trim()}` : 'Boca Eléctrica';
}

/**
 * Agrupa todas las fotografías de campo del proyecto por entidad destino
 * (Tableros primero, luego Ambientes y luego Bocas) para el anexo fotográfico.
 */
export function groupFieldPhotosForReport(project: BuildingProject): ResolvedFieldPhotoGroup[] {
  const photos = Array.isArray(project.fieldPhotos) ? project.fieldPhotos : [];
  if (photos.length === 0) return [];

  const levelNames = new Map(project.levels.map((l) => [l.id, l.name]));
  const grouped = new Map<string, ResolvedFieldPhotoGroup>();

  for (const photo of photos) {
    const key = `${photo.targetType}:${photo.targetId}`;
    let group = grouped.get(key);
    if (!group) {
      group = {
        targetType: photo.targetType,
        targetId: photo.targetId,
        targetLabel: resolveFieldPhotoTargetLabel(project, photo.targetType, photo.targetId),
        levelName: levelNames.get(photo.levelId) || 'Planta',
        photos: []
      };
      grouped.set(key, group);
    }
    group.photos.push(photo);
  }

  const orderWeight: Record<FieldPhotoTargetType, number> = {
    panel: 0,
    space: 1,
    electrical_element: 2
  };

  return Array.from(grouped.values())
    .map((g) => ({
      ...g,
      photos: [...g.photos].sort((a, b) => a.createdAt - b.createdAt)
    }))
    .sort((a, b) => {
      const diff = orderWeight[a.targetType] - orderWeight[b.targetType];
      if (diff !== 0) return diff;
      return a.targetLabel.localeCompare(b.targetLabel);
    });
}
