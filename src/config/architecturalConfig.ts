/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CONFIG: architecturalConfig.ts
 * Parámetros Constructivos, Espesores de Muros, Aberturas y Ambientes.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { OpeningType, OpeningSwing } from '../models/architecture/Opening';
import type { SpaceCoverType, SpaceCategory, SpaceScope } from '../models/architecture/Space';
import type { WallType, WallJustification } from '../models/architecture/Wall';

export const ARCHITECTURAL_WALL_CONFIG = {
  DEFAULT_THICKNESS_M: 0.15,
  THICKNESS_PRESETS: [0.10, 0.15, 0.20, 0.30] as const,
  DEFAULT_HEIGHT_M: 2.70,
  DEFAULT_LOW_WALL_HEIGHT_M: 1.00,
  DEFAULT_RAILING_HEIGHT_M: 0.90,
  TEE_DEFAULT_OFFSET_M: 1.50,
  TEE_DEFAULT_LENGTH_M: 2.50
} as const;

export interface WallTypeOption {
  readonly id: WallType;
  readonly label: string;
}

export const WALL_TYPE_OPTIONS: readonly WallTypeOption[] = [
  { id: 'standard', label: 'Estándar' },
  { id: 'low_wall', label: 'Muro Bajo' },
  { id: 'railing', label: 'Baranda' },
  { id: 'separator', label: 'Límite Virtual (Separador)' }
] as const;

export interface WallJustificationOption {
  readonly id: WallJustification;
  readonly label: string;
  readonly title: string;
}

export const WALL_JUSTIFICATION_OPTIONS: readonly WallJustificationOption[] = [
  {
    id: 'interior',
    label: 'Cara Int.',
    title: 'Medida tomada sobre la cara interior (luz libre de habitación)'
  },
  {
    id: 'center',
    label: 'Eje Medio',
    title: 'Medida entre ejes medios de muro'
  },
  {
    id: 'exterior',
    label: 'Cara Ext.',
    title: 'Medida tomada sobre la cara exterior (fachada o medianera)'
  }
] as const;

export const ARCHITECTURAL_OPENING_CONFIG = {
  DOOR_DEFAULT_WIDTH_M: 0.80,
  DOOR_DEFAULT_HEIGHT_M: 2.05,
  WINDOW_DEFAULT_WIDTH_M: 1.20,
  WINDOW_DEFAULT_HEIGHT_M: 1.10,
  WINDOW_DEFAULT_SILL_M: 0.90,
  PASSAGE_DEFAULT_WIDTH_M: 0.90,
  PASSAGE_DEFAULT_HEIGHT_M: 2.05,
  DEFAULT_OFFSET_M: 0.60,
  WIDTH_PRESETS: [0.70, 0.80, 0.90, 1.20, 1.50] as const,
  SILL_PRESETS: [0.80, 0.90, 1.00, 1.10] as const
} as const;

export interface OpeningTypeOption {
  readonly id: OpeningType;
  readonly label: string;
  readonly defaultWidthM: number;
}

export const OPENING_TYPE_OPTIONS: readonly OpeningTypeOption[] = [
  { id: 'door', label: 'Puerta', defaultWidthM: 0.80 },
  { id: 'window', label: 'Ventana', defaultWidthM: 1.20 },
  { id: 'passage', label: 'Vano Libre', defaultWidthM: 0.90 }
] as const;

export interface OpeningSwingOption {
  readonly id: OpeningSwing;
  readonly label: string;
}

export const OPENING_SWING_OPTIONS: readonly OpeningSwingOption[] = [
  { id: 'left_in', label: 'Izquierda (Hacia Adentro)' },
  { id: 'right_in', label: 'Derecha (Hacia Adentro)' },
  { id: 'left_out', label: 'Izquierda (Hacia Afuera)' },
  { id: 'right_out', label: 'Derecha (Hacia Afuera)' },
  { id: 'double', label: 'Doble Hoja' },
  { id: 'sliding', label: 'Corrediza' },
  { id: 'none', label: 'Sin Batiente / Fijo' }
] as const;

export interface DoorQuadrantSwingOption {
  readonly id: OpeningSwing;
  readonly shortLabel: string;
  readonly arrowLabel: string;
}

export const DOOR_QUADRANT_SWING_OPTIONS: readonly DoorQuadrantSwingOption[] = [
  { id: 'left_in', shortLabel: 'Izq/Ad', arrowLabel: '↶ Izq. Int.' },
  { id: 'right_in', shortLabel: 'Der/Ad', arrowLabel: '↷ Der. Int.' },
  { id: 'left_out', shortLabel: 'Izq/Af', arrowLabel: '↶ Izq. Ext.' },
  { id: 'right_out', shortLabel: 'Der/Af', arrowLabel: '↷ Der. Ext.' }
] as const;

export const ARCHITECTURAL_SPACE_CONFIG = {
  DEFAULT_CEILING_HEIGHT_M: 2.70,
  CEILING_HEIGHT_PRESETS: [2.40, 2.60, 2.70, 3.00, 3.50] as const,
  DEFAULT_OVERHANG_DEPTH_M: 1.50,
  OVERHANG_DEPTH_PRESETS: [1.00, 1.20, 1.50, 2.00, 2.50] as const,
  MINIMUM_DETECTABLE_AREA_M2: 0.05
} as const;

export const ARCHITECTURAL_SPACE_STYLES = {
  COVERED: {
    fill: 'rgba(241, 245, 249, 0.75)',
    stroke: 'none',
    strokeWidth: 0,
    strokeDasharray: undefined as string | undefined
  },
  SEMI_COVERED: {
    fillUnderRoof: 'rgba(224, 242, 254, 0.70)',
    fillUncovered: 'url(#hatch-open-air)',
    stroke: '#0284c7',
    strokeWidth: 1.5,
    strokeDasharray: '8 3 2 3',
    lineStroke: '#0284c7',
    lineDasharray: '8 3 2 3'
  },
  OPEN_AIR: {
    fill: 'url(#hatch-open-air)',
    stroke: '#d97706',
    strokeWidth: 1.2,
    strokeDasharray: '6 4'
  },
  VOID: {
    fill: 'rgba(255, 255, 255, 0.4)',
    stroke: '#94a3b8',
    strokeWidth: 1,
    strokeDasharray: '4 3'
  },
  SHAFT: {
    fill: 'rgba(203, 213, 225, 0.45)',
    stroke: '#64748b',
    strokeWidth: 1,
    strokeDasharray: undefined as string | undefined
  }
} as const;

export interface SpaceCoverTypeOption {
  readonly id: SpaceCoverType;
  readonly label: string;
  readonly shortLabel: string;
  readonly defaultCategory: SpaceCategory;
  readonly defaultIP: 'IP20' | 'IP44' | 'IP65';
  readonly aeaAreaFactor: number;
  readonly description: string;
}

export const SPACE_COVER_TYPE_OPTIONS: readonly SpaceCoverTypeOption[] = [
  {
    id: 'cubierto',
    label: 'Cubierto (Interior / Habitable)',
    shortLabel: 'Cubierto',
    defaultCategory: 'living',
    defaultIP: 'IP20',
    aeaAreaFactor: 1.0,
    description: 'Losa o techo completo. 100% computable para superficie límite AEA 771.'
  },
  {
    id: 'semicubierto',
    label: 'Semicubierto (Galería / Balcón / Alero)',
    shortLabel: 'Semicubierto',
    defaultCategory: 'balcon',
    defaultIP: 'IP44',
    aeaAreaFactor: 0.5,
    description: 'Techo o alero abierto al exterior. 50% computable para superficie límite AEA 771.'
  },
  {
    id: 'descubierto',
    label: 'Descubierto (Patio / Terraza / Jardín)',
    shortLabel: 'Descubierto',
    defaultCategory: 'exterior',
    defaultIP: 'IP65',
    aeaAreaFactor: 0.0,
    description: 'A cielo abierto sin cubierta. 0% computable para superficie límite AEA 771.'
  },
  {
    id: 'vacio',
    label: 'Vacío / Aire y Luz / Pleno',
    shortLabel: 'Vacío',
    defaultCategory: 'aire_luz',
    defaultIP: 'IP20',
    aeaAreaFactor: 0.0,
    description: 'Hueco de losa o patio de aire y luz. 0% computable.'
  }
] as const;

export interface SpaceScopeOption {
  readonly id: SpaceScope;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export const SPACE_SCOPE_OPTIONS: readonly SpaceScopeOption[] = [
  {
    id: 'privado',
    label: 'Privado (Unidad Funcional)',
    shortLabel: 'Privado',
    description: 'Ambiente de uso exclusivo de la vivienda o unidad funcional.'
  },
  {
    id: 'comun',
    label: 'Común (Consorcio / PH)',
    shortLabel: 'Común',
    description: 'Espacio compartido: patio común, jardín, palier, hall o servicios generales.'
  }
] as const;

export interface ExteriorZonePreset {
  readonly id: string;
  readonly label: string;
  readonly defaultName: string;
  readonly category: SpaceCategory;
  readonly scope: SpaceScope;
  readonly boundaryWallType: WallType;
  readonly widthM: number;
  readonly lengthM: number;
}

export const EXTERIOR_ZONE_PRESETS: readonly ExteriorZonePreset[] = [
  {
    id: 'patio_comun',
    label: 'Patio / Jardín Común',
    defaultName: 'Patio Común',
    category: 'jardin',
    scope: 'comun',
    boundaryWallType: 'separator',
    widthM: 5.0,
    lengthM: 4.0
  },
  {
    id: 'jardin_privado',
    label: 'Jardín / Fondo Privado',
    defaultName: 'Jardín',
    category: 'jardin',
    scope: 'privado',
    boundaryWallType: 'separator',
    widthM: 4.0,
    lengthM: 3.5
  },
  {
    id: 'patio_reja',
    label: 'Retiro / Patio con Reja',
    defaultName: 'Patio Frente',
    category: 'patio',
    scope: 'comun',
    boundaryWallType: 'railing',
    widthM: 4.0,
    lengthM: 2.5
  }
] as const;

export type SchematicAttachSide = 'north' | 'east' | 'south' | 'west';
export type SchematicAlignment = 'start' | 'center' | 'end';

export interface SchematicSizePreset {
  readonly id: string;
  readonly label: string;
  readonly widthM: number;
  readonly lengthM: number;
}

export const SCHEMATIC_SIZE_PRESETS: readonly SchematicSizePreset[] = [
  { id: 'chico', label: 'Chico 2×2', widthM: 2.0, lengthM: 2.0 },
  { id: 'medio', label: 'Medio 3×3', widthM: 3.0, lengthM: 3.0 },
  { id: 'grande', label: 'Grande 4×5', widthM: 4.0, lengthM: 5.0 },
  { id: 'pasillo', label: 'Pasillo 1.1×4', widthM: 1.1, lengthM: 4.0 }
] as const;

export interface SchematicRoomTemplate {
  readonly id: string;
  readonly label: string;
  readonly defaultName: string;
  readonly category: SpaceCategory;
  readonly widthM: number;
  readonly lengthM: number;
  readonly defaultOutlets: readonly { readonly symbolId: string; readonly count: number }[];
}

export const SCHEMATIC_ROOM_TEMPLATES: readonly SchematicRoomTemplate[] = [
  {
    id: 'living',
    label: 'Living',
    defaultName: 'Living',
    category: 'living',
    widthM: 4.0,
    lengthM: 5.0,
    defaultOutlets: [
      { symbolId: 'sym-planta-boca-techo', count: 1 },
      { symbolId: 'sym-planta-toma', count: 3 },
      { symbolId: 'sym-planta-llave-1', count: 1 }
    ]
  },
  {
    id: 'cocina',
    label: 'Cocina',
    defaultName: 'Cocina',
    category: 'cocina',
    widthM: 2.8,
    lengthM: 3.5,
    defaultOutlets: [
      { symbolId: 'sym-planta-boca-techo', count: 1 },
      { symbolId: 'sym-planta-toma', count: 3 },
      { symbolId: 'sym-planta-llave-1', count: 1 }
    ]
  },
  {
    id: 'dormitorio',
    label: 'Dormitorio',
    defaultName: 'Dormitorio',
    category: 'dormitorio',
    widthM: 3.2,
    lengthM: 3.4,
    defaultOutlets: [
      { symbolId: 'sym-planta-boca-techo', count: 1 },
      { symbolId: 'sym-planta-toma', count: 2 },
      { symbolId: 'sym-planta-llave-1', count: 1 }
    ]
  },
  {
    id: 'bano',
    label: 'Baño',
    defaultName: 'Baño',
    category: 'bano',
    widthM: 1.8,
    lengthM: 2.2,
    defaultOutlets: [
      { symbolId: 'sym-planta-boca-techo', count: 1 },
      { symbolId: 'sym-planta-toma', count: 1 },
      { symbolId: 'sym-planta-llave-1', count: 1 }
    ]
  },
  {
    id: 'pasillo',
    label: 'Pasillo',
    defaultName: 'Pasillo',
    category: 'pasillo',
    widthM: 1.1,
    lengthM: 4.0,
    defaultOutlets: [
      { symbolId: 'sym-planta-boca-techo', count: 1 },
      { symbolId: 'sym-planta-llave-1', count: 1 }
    ]
  },
  {
    id: 'cochera',
    label: 'Cochera',
    defaultName: 'Cochera',
    category: 'cochera',
    widthM: 3.0,
    lengthM: 5.5,
    defaultOutlets: [
      { symbolId: 'sym-planta-boca-techo', count: 1 },
      { symbolId: 'sym-planta-toma', count: 1 },
      { symbolId: 'sym-planta-llave-1', count: 1 }
    ]
  },
  {
    id: 'lavadero',
    label: 'Lavadero',
    defaultName: 'Lavadero',
    category: 'lavadero',
    widthM: 1.8,
    lengthM: 2.0,
    defaultOutlets: [
      { symbolId: 'sym-planta-boca-techo', count: 1 },
      { symbolId: 'sym-planta-toma', count: 2 },
      { symbolId: 'sym-planta-llave-1', count: 1 }
    ]
  },
  {
    id: 'otro',
    label: 'Local / Otro',
    defaultName: 'Ambiente',
    category: 'otro',
    widthM: 3.5,
    lengthM: 3.5,
    defaultOutlets: [
      { symbolId: 'sym-planta-boca-techo', count: 1 },
      { symbolId: 'sym-planta-toma', count: 2 }
    ]
  }
] as const;

export interface SchematicAttachSideOption {
  readonly id: SchematicAttachSide;
  readonly label: string;
  readonly arrow: string;
}

export const SCHEMATIC_ATTACH_SIDE_OPTIONS: readonly SchematicAttachSideOption[] = [
  { id: 'north', label: 'Norte', arrow: '↑' },
  { id: 'east', label: 'Este', arrow: '→' },
  { id: 'south', label: 'Sur', arrow: '↓' },
  { id: 'west', label: 'Oeste', arrow: '←' }
] as const;

export interface SchematicAlignmentOption {
  readonly id: SchematicAlignment;
  readonly label: string;
}

export const SCHEMATIC_ALIGNMENT_OPTIONS: readonly SchematicAlignmentOption[] = [
  { id: 'start', label: 'Inicio' },
  { id: 'center', label: 'Centro' },
  { id: 'end', label: 'Fin' }
] as const;

export interface SchematicQuickOutletOption {
  readonly symbolId: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly placement: 'ceiling' | 'wall';
  readonly defaultHeightZ: number;
  readonly defaultPrefix: string;
  readonly preferredCircuitType: 'IUG' | 'TUG' | 'TUE' | null;
  readonly isPanel?: boolean;
}

export const SCHEMATIC_QUICK_OUTLET_OPTIONS: readonly SchematicQuickOutletOption[] = [
  {
    symbolId: 'sym-planta-boca-techo',
    label: 'Boca Techo',
    shortLabel: 'Techo',
    placement: 'ceiling',
    defaultHeightZ: 2.7,
    defaultPrefix: 'B',
    preferredCircuitType: 'IUG'
  },
  {
    symbolId: 'sym-planta-toma',
    label: 'Tomacorriente',
    shortLabel: 'Toma',
    placement: 'wall',
    defaultHeightZ: 0.3,
    defaultPrefix: 'TUG',
    preferredCircuitType: 'TUG'
  },
  {
    symbolId: 'sym-planta-llave-1',
    label: 'Llave 1P',
    shortLabel: 'Llave',
    placement: 'wall',
    defaultHeightZ: 1.1,
    defaultPrefix: 'I',
    preferredCircuitType: 'IUG'
  },
  {
    symbolId: 'sym-planta-boca-pared',
    label: 'Aplique Pared',
    shortLabel: 'Aplique',
    placement: 'wall',
    defaultHeightZ: 2.1,
    defaultPrefix: 'A',
    preferredCircuitType: 'IUG'
  },
  {
    symbolId: 'sym-planta-caja-pase',
    label: 'Caja de Pase',
    shortLabel: 'Pase',
    placement: 'wall',
    defaultHeightZ: 2.2,
    defaultPrefix: 'CP',
    preferredCircuitType: null
  },
  {
    symbolId: 'sym-planta-tp',
    label: 'Tablero TP',
    shortLabel: 'Tablero',
    placement: 'wall',
    defaultHeightZ: 1.4,
    defaultPrefix: 'TP',
    preferredCircuitType: null,
    isPanel: true
  }
] as const;

export const SCHEMATIC_BUILDER_DEFAULTS = {
  MIN_ROOM_DIM_M: 0.6,
  MAX_ROOM_DIM_M: 50.0,
  MIN_SHARED_EDGE_FOR_DOOR_M: 0.9,
  DEFAULT_DOOR_WIDTH_M: 0.8,
  DEFAULT_DOOR_HEIGHT_M: 2.05,
  ROOT_GAP_X_M: 1.0,
  WALL_OUTLET_EDGE_MARGIN_M: 0.35
} as const;
