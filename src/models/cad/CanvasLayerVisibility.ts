/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO DE DOMINIO PURO: CanvasLayerVisibility.ts
 * Responsabilidad Única (SRP):
 * Contrato tipado, metadatos declarativos, presets de visibilidad y funciones
 * puras para el control interactivo de capas del lienzo CAD/BIM (arquitectura,
 * ambientes, instalación eléctrica, cañerías, cotas, textos/rótulos y grilla).
 * ═══════════════════════════════════════════════════════════════════════════
 */

export type CanvasLayerKey =
  | 'architecture'
  | 'spaces'
  | 'electrical'
  | 'conduits'
  | 'dimensions'
  | 'labels'
  | 'grid';

export type CanvasLayerVisibility = Record<CanvasLayerKey, boolean>;

export type CanvasLayerPresetId = 'all' | 'electrical_only' | 'architecture_only' | 'clean_plan';

export interface CanvasLayerDefinition {
  readonly id: CanvasLayerKey;
  readonly label: string;
  readonly description: string;
}

export interface CanvasLayerPreset {
  readonly id: CanvasLayerPresetId;
  readonly label: string;
  readonly description: string;
  readonly visibility: Readonly<CanvasLayerVisibility>;
}

export const CANVAS_LAYER_DEFINITIONS: readonly CanvasLayerDefinition[] = [
  {
    id: 'architecture',
    label: 'Arquitectura',
    description: 'Muros, aberturas, vértices, vigas, columnas y portales'
  },
  {
    id: 'spaces',
    label: 'Ambientes',
    description: 'Superficies de recintos y proyecciones de alero'
  },
  {
    id: 'electrical',
    label: 'Instalación Eléctrica',
    description: 'Bocas, llaves, tomacorrientes y tableros'
  },
  {
    id: 'conduits',
    label: 'Cañerías',
    description: 'Trazados de canalizaciones y bajadas/subidas'
  },
  {
    id: 'dimensions',
    label: 'Cotas',
    description: 'Medidas de muros y cotas métricas libres'
  },
  {
    id: 'labels',
    label: 'Textos y Rótulos',
    description: 'Nombres de ambientes, etiquetas de bocas y referencias'
  },
  {
    id: 'grid',
    label: 'Grilla',
    description: 'Cuadrícula métrica de referencia del lienzo'
  }
] as const;

export const CANVAS_LAYER_PRESETS: readonly CanvasLayerPreset[] = [
  {
    id: 'all',
    label: 'Todo',
    description: 'Muestra todas las capas del plano',
    visibility: {
      architecture: true,
      spaces: true,
      electrical: true,
      conduits: true,
      dimensions: true,
      labels: true,
      grid: true
    }
  },
  {
    id: 'electrical_only',
    label: 'Eléctrica',
    description: 'Prioriza bocas, tableros y cañerías sobre muros sin cotas ni rellenos',
    visibility: {
      architecture: true,
      spaces: false,
      electrical: true,
      conduits: true,
      dimensions: false,
      labels: true,
      grid: true
    }
  },
  {
    id: 'architecture_only',
    label: 'Arquitectura',
    description: 'Oculta instalación eléctrica y cañerías para trabajar muros y ambientes',
    visibility: {
      architecture: true,
      spaces: true,
      electrical: false,
      conduits: false,
      dimensions: true,
      labels: true,
      grid: true
    }
  },
  {
    id: 'clean_plan',
    label: 'Limpio',
    description: 'Geometría y simbología sin textos, cotas ni cuadrícula',
    visibility: {
      architecture: true,
      spaces: true,
      electrical: true,
      conduits: true,
      dimensions: false,
      labels: false,
      grid: false
    }
  }
] as const;

/**
 * Crea la visibilidad por defecto (todas las capas encendidas).
 */
export function createDefaultLayerVisibility(): CanvasLayerVisibility {
  return {
    architecture: true,
    spaces: true,
    electrical: true,
    conduits: true,
    dimensions: true,
    labels: true,
    grid: true
  };
}

/**
 * Alterna el estado de visibilidad de una capa específica sin mutar el objeto origen.
 */
export function toggleCanvasLayerVisibility(
  current: CanvasLayerVisibility,
  layerId: CanvasLayerKey
): CanvasLayerVisibility {
  return {
    ...current,
    [layerId]: !current[layerId]
  };
}

/**
 * Establece explícitamente la visibilidad de una capa específica.
 */
export function setCanvasLayerVisibilityFlag(
  current: CanvasLayerVisibility,
  layerId: CanvasLayerKey,
  visible: boolean
): CanvasLayerVisibility {
  if (current[layerId] === visible) return current;
  return {
    ...current,
    [layerId]: visible
  };
}

/**
 * Devuelve una copia fresca de la configuración de visibilidad de un preset dado.
 */
export function resolveCanvasLayerPreset(presetId: CanvasLayerPresetId): CanvasLayerVisibility {
  const preset = CANVAS_LAYER_PRESETS.find((p) => p.id === presetId) ?? CANVAS_LAYER_PRESETS[0];
  return { ...preset.visibility };
}

/**
 * Cuenta cuántas capas están ocultas actualmente (incluyendo opcionalmente la lámina de fondo).
 */
export function countHiddenCanvasLayers(
  visibility: CanvasLayerVisibility,
  options?: { hasUnderlay?: boolean; isUnderlayVisible?: boolean }
): number {
  let hidden = 0;
  for (const def of CANVAS_LAYER_DEFINITIONS) {
    if (!visibility[def.id]) hidden += 1;
  }
  if (options?.hasUnderlay && options.isUnderlayVisible === false) {
    hidden += 1;
  }
  return hidden;
}

/**
 * Detecta si la visibilidad actual coincide exactamente con alguno de los presets rápidos.
 */
export function detectMatchingCanvasLayerPreset(
  visibility: CanvasLayerVisibility
): CanvasLayerPresetId | null {
  for (const preset of CANVAS_LAYER_PRESETS) {
    const matches = CANVAS_LAYER_DEFINITIONS.every(
      (def) => visibility[def.id] === preset.visibility[def.id]
    );
    if (matches) return preset.id;
  }
  return null;
}
