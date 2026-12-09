/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: VerticalPortal.ts
 * Portales Verticales: Escaleras, Ascensores y Plenos / Montantes Técnicas.
 * Elementos que comparten huella (X, Y) a través de dos o más niveles
 * y sirven de referencia arquitectónica y de canalización vertical (montantes).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { Vector2D } from './Wall';
import type { Level } from './Level';

export type VerticalPortalType = 'stairs' | 'elevator' | 'shaft';

export type StairsShape = 'straight' | 'L' | 'U';
export type StairsDirection = 'up' | 'down';
export type ElevatorDoorType = 'telescopic' | 'central' | 'manual';
export type PortalSide = 'south' | 'north' | 'east' | 'west';

export interface StairsParameters {
  shape: StairsShape;
  direction: StairsDirection;
  treadsCount: number;        // Cantidad de escalones / pedadas
  riserHeight: number;        // Alzada aproximada en metros (ej: 0.175)
  treadDepth: number;         // Pedada en metros (ej: 0.26)
  hasHandrail: boolean;
}

export interface ElevatorParameters {
  capacityKg: number;         // Capacidad en kg (ej: 450 kg = 6 personas)
  motorPowerKW: number;       // Potencia nominal del motor en kW para fuerza motriz
  hasMachineRoomAbove: boolean; // Sala de máquinas superior
  doorType: ElevatorDoorType;
  doorSide?: PortalSide;      // Lado de acceso al palier (default: 'south')
  doorWidthM?: number;        // Luz libre de puerta de palier en metros (default: 0.80)
}

export interface ShaftParameters {
  hasBusbar?: boolean;        // ¿Posee barra blindada / montante principal?
  conduitNotes?: string;      // Descripción técnica de montantes (ej: "2xØ25mm + PAT")
}

export interface VerticalPortal {
  id: string;
  name: string;               // Ej: "Escalera Principal", "Ascensor 1", "Pleno Eléctrico"
  type: VerticalPortalType;
  baseLevelId: string;        // Nivel inferior donde nace
  targetLevelId: string;      // Nivel superior al que llega
  servedLevelIds?: string[];  // Lista explícita opcional de niveles servidos (si se omite, se infiere por cota Z)
  x: number;                  // Coordenada X del centro de la huella en metros
  y: number;                  // Coordenada Y del centro de la huella en metros
  width: number;              // Ancho de la huella en metros (eje local X)
  length: number;             // Largo de la huella en metros (eje local Y)
  rotationDeg: number;        // Rotación en grados [0, 360)
  notes?: string;             // Notas libres de relevamiento
  stairsConfig?: StairsParameters;
  elevatorConfig?: ElevatorParameters;
  shaftConfig?: ShaftParameters;
}

// ─── CATÁLOGOS Y PRESETS CENTRALIZADOS (CERO HARDCODING EN VISTAS) ──────────

export interface VerticalPortalTypeOption {
  readonly id: VerticalPortalType;
  readonly label: string;
  readonly shortLabel: string;
  readonly defaultName: string;
  readonly defaultWidthM: number;
  readonly defaultLengthM: number;
}

export const VERTICAL_PORTAL_TYPE_OPTIONS: readonly VerticalPortalTypeOption[] = [
  {
    id: 'stairs',
    label: 'Escalera',
    shortLabel: 'Escalera',
    defaultName: 'Escalera Principal',
    defaultWidthM: 1.0,
    defaultLengthM: 2.8
  },
  {
    id: 'elevator',
    label: 'Ascensor / Montacargas',
    shortLabel: 'Ascensor',
    defaultName: 'Ascensor 1',
    defaultWidthM: 1.6,
    defaultLengthM: 1.6
  },
  {
    id: 'shaft',
    label: 'Pleno / Montante Eléctrica',
    shortLabel: 'Pleno',
    defaultName: 'Pleno Técnico',
    defaultWidthM: 0.6,
    defaultLengthM: 0.4
  }
] as const;

export const STAIRS_SHAPE_OPTIONS: readonly { readonly id: StairsShape; readonly label: string }[] = [
  { id: 'straight', label: 'Recta' },
  { id: 'L', label: 'En L' },
  { id: 'U', label: 'En U' }
] as const;

export const STAIRS_DIRECTION_OPTIONS: readonly { readonly id: StairsDirection; readonly label: string }[] = [
  { id: 'up', label: 'Sube (↑)' },
  { id: 'down', label: 'Baja (↓)' }
] as const;

export const ELEVATOR_DOOR_TYPE_OPTIONS: readonly { readonly id: ElevatorDoorType; readonly label: string }[] = [
  { id: 'telescopic', label: 'Telescópica' },
  { id: 'central', label: 'Central' },
  { id: 'manual', label: 'Manual' }
] as const;

export const DEFAULT_ELEVATOR_DOOR_WIDTH_M = 0.80;
export const ELEVATOR_DOOR_MIN_WIDTH_M = 0.55;
export const ELEVATOR_DOOR_JAMB_MARGIN_M = 0.16;
export const ELEVATOR_DOOR_WIDTH_PRESETS: readonly number[] = [0.70, 0.80, 0.90, 1.10] as const;

export const PORTAL_SIDE_OPTIONS: readonly { readonly id: PortalSide; readonly label: string }[] = [
  { id: 'south', label: 'Sur' },
  { id: 'north', label: 'Norte' },
  { id: 'east', label: 'Este' },
  { id: 'west', label: 'Oeste' }
] as const;

export interface VerticalPortalPreset {
  readonly label: string;
  readonly width: number;
  readonly length: number;
  readonly stairsShape?: StairsShape;
}

export const VERTICAL_PORTAL_PRESETS: Record<VerticalPortalType, readonly VerticalPortalPreset[]> = {
  stairs: [
    { label: 'Recta 1.00 × 2.80m', width: 1.0, length: 2.8, stairsShape: 'straight' },
    { label: 'Recta 1.20 × 3.20m', width: 1.2, length: 3.2, stairsShape: 'straight' },
    { label: 'En L 2.00 × 2.40m', width: 2.0, length: 2.4, stairsShape: 'L' },
    { label: 'En U 2.20 × 2.80m', width: 2.2, length: 2.8, stairsShape: 'U' }
  ],
  elevator: [
    { label: '4 pers. 1.40 × 1.40m', width: 1.4, length: 1.4 },
    { label: '6 pers. 1.60 × 1.60m', width: 1.6, length: 1.6 },
    { label: '8 pers. 1.80 × 2.00m', width: 1.8, length: 2.0 },
    { label: 'Camillero 1.80 × 2.50m', width: 1.8, length: 2.5 }
  ],
  shaft: [
    { label: '40 × 40 cm', width: 0.4, length: 0.4 },
    { label: '60 × 40 cm', width: 0.6, length: 0.4 },
    { label: '80 × 50 cm', width: 0.8, length: 0.5 },
    { label: '1.00 × 0.60 m', width: 1.0, length: 0.6 }
  ]
} as const;

/**
 * Crea una plantilla por defecto lista para insertar en el plano.
 */
export function createDefaultVerticalPortal(params: {
  type: VerticalPortalType;
  baseLevelId: string;
  targetLevelId?: string;
  x: number;
  y: number;
  existingCount?: number;
}): Omit<VerticalPortal, 'id'> {
  const { type, baseLevelId, targetLevelId, x, y, existingCount = 0 } = params;
  const opt = VERTICAL_PORTAL_TYPE_OPTIONS.find((o) => o.id === type) ?? VERTICAL_PORTAL_TYPE_OPTIONS[0];
  const suffix = existingCount > 0 ? ` ${existingCount + 1}` : '';

  const base: Omit<VerticalPortal, 'id'> = {
    name: `${opt.shortLabel}${suffix || (type === 'stairs' ? ' Principal' : ' 1')}`,
    type,
    baseLevelId,
    targetLevelId: targetLevelId || baseLevelId,
    x: Number(x.toFixed(3)),
    y: Number(y.toFixed(3)),
    width: opt.defaultWidthM,
    length: opt.defaultLengthM,
    rotationDeg: 0
  };

  if (type === 'stairs') {
    base.stairsConfig = {
      shape: 'straight',
      direction: 'up',
      treadsCount: 16,
      riserHeight: 0.175,
      treadDepth: 0.26,
      hasHandrail: true
    };
  } else if (type === 'elevator') {
    base.elevatorConfig = {
      capacityKg: 450,
      motorPowerKW: 5.5,
      hasMachineRoomAbove: true,
      doorType: 'telescopic',
      doorSide: 'south',
      doorWidthM: DEFAULT_ELEVATOR_DOOR_WIDTH_M
    };
  } else {
    base.shaftConfig = {
      hasBusbar: false,
      conduitNotes: ''
    };
  }

  return base;
}

// ─── VISIBILIDAD Y PROYECCIÓN MULTINIVEL ────────────────────────────────────

export type PortalLevelRole = 'base' | 'intermediate' | 'top' | 'single';

export interface PortalLevelVisibility {
  visible: boolean;
  role: PortalLevelRole;
}

/**
 * Determina si un portal vertical debe proyectarse en el nivel indicado y qué rol
 * cumple en esa planta (arranque, intermedio, llegada o planta única).
 */
export function isPortalVisibleOnLevel(
  portal: VerticalPortal,
  levelId: string,
  levels: readonly Level[]
): PortalLevelVisibility {
  if (portal.servedLevelIds && portal.servedLevelIds.length > 0) {
    if (!portal.servedLevelIds.includes(levelId)) {
      return { visible: false, role: 'base' };
    }
    if (portal.servedLevelIds.length === 1) {
      return { visible: true, role: 'single' };
    }
    const servedLevels = levels
      .filter((l) => portal.servedLevelIds!.includes(l.id))
      .sort((a, b) => a.elevationZ - b.elevationZ);
    if (servedLevels.length <= 1) {
      return { visible: true, role: 'single' };
    }
    if (servedLevels[0].id === levelId) return { visible: true, role: 'base' };
    if (servedLevels[servedLevels.length - 1].id === levelId) return { visible: true, role: 'top' };
    return { visible: true, role: 'intermediate' };
  }

  if (portal.baseLevelId === portal.targetLevelId) {
    return { visible: portal.baseLevelId === levelId, role: 'single' };
  }

  if (portal.baseLevelId === levelId) return { visible: true, role: 'base' };
  if (portal.targetLevelId === levelId) return { visible: true, role: 'top' };

  const baseLvl = levels.find((l) => l.id === portal.baseLevelId);
  const targetLvl = levels.find((l) => l.id === portal.targetLevelId);
  const currLvl = levels.find((l) => l.id === levelId);

  if (!baseLvl || !targetLvl || !currLvl) {
    return { visible: false, role: 'base' };
  }

  const minZ = Math.min(baseLvl.elevationZ, targetLvl.elevationZ);
  const maxZ = Math.max(baseLvl.elevationZ, targetLvl.elevationZ);

  if (currLvl.elevationZ > minZ && currLvl.elevationZ < maxZ) {
    return { visible: true, role: 'intermediate' };
  }

  return { visible: false, role: 'base' };
}

function formatLevelShortTag(level: Level): string {
  const trimmed = level.name.trim();
  const lower = trimmed.toLowerCase();
  if (lower.includes('planta baja') || lower === 'pb') return 'PB';
  if (lower.includes('planta alta') || lower === 'pa') return 'PA';
  if (lower.includes('subsuelo') || lower.includes('sotano') || lower.includes('sótano')) return 'SS';
  const pisoMatch = trimmed.match(/piso\s*(\d+)/i);
  if (pisoMatch) return `P${pisoMatch[1]}`;
  return trimmed.length <= 6 ? trimmed : trimmed.slice(0, 6);
}

/**
 * Resume textualmente el rango de niveles vinculados (ej: "PB → P1" o "3 niveles").
 */
export function getPortalLevelsBadge(portal: VerticalPortal, levels: readonly Level[]): string {
  if (portal.servedLevelIds && portal.servedLevelIds.length > 1) {
    const sorted = levels
      .filter((l) => portal.servedLevelIds!.includes(l.id))
      .sort((a, b) => a.elevationZ - b.elevationZ);
    if (sorted.length >= 2) {
      return `${formatLevelShortTag(sorted[0])} → ${formatLevelShortTag(sorted[sorted.length - 1])}`;
    }
  }
  const base = levels.find((l) => l.id === portal.baseLevelId);
  const target = levels.find((l) => l.id === portal.targetLevelId);
  if (base && target && base.id !== target.id) {
    return `${formatLevelShortTag(base)} → ${formatLevelShortTag(target)}`;
  }
  return base ? formatLevelShortTag(base) : 'Nivel';
}

// ─── GEOMETRÍA PURA EN PLANTA (WORLD & LOCAL) ───────────────────────────────

export interface LocalLine2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Transforma un punto en coordenadas locales del portal (centrado en 0,0) a coordenadas de planta.
 */
export function portalLocalToWorld(portal: Pick<VerticalPortal, 'x' | 'y' | 'rotationDeg'>, local: Vector2D): Vector2D {
  const rad = ((portal.rotationDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: Number((portal.x + local.x * cos - local.y * sin).toFixed(3)),
    y: Number((portal.y + local.x * sin + local.y * cos).toFixed(3))
  };
}

/**
 * Retorna los 4 vértices del contorno exterior de la huella del portal en coordenadas de planta.
 */
export function getVerticalPortalPolygon(portal: Pick<VerticalPortal, 'x' | 'y' | 'width' | 'length' | 'rotationDeg'>): Vector2D[] {
  const hw = portal.width / 2;
  const hl = portal.length / 2;
  const localCorners: Vector2D[] = [
    { x: -hw, y: -hl },
    { x: hw, y: -hl },
    { x: hw, y: hl },
    { x: -hw, y: hl }
  ];
  return localCorners.map((c) => portalLocalToWorld(portal, c));
}

export interface StairsRenderGeometry {
  treads: LocalLine2D[];
  dividerLine?: LocalLine2D;
  walkPath: Vector2D[];
  arrowHead: [Vector2D, Vector2D, Vector2D]; // [leftWing, tip, rightWing]
  cutLine?: LocalLine2D;
  directionLabel: string;
}

/**
 * Calcula las líneas de pedadas, descanso, línea de marcha con flecha y línea
 * de corte oblicua normalizada IRAM en coordenadas locales del portal (metros).
 */
export function computeStairsRenderGeometry(
  portal: Pick<VerticalPortal, 'width' | 'length' | 'stairsConfig'>
): StairsRenderGeometry {
  const w = Math.max(0.5, portal.width);
  const l = Math.max(0.8, portal.length);
  const hw = w / 2;
  const hl = l / 2;
  const cfg = portal.stairsConfig ?? {
    shape: 'straight',
    direction: 'up',
    treadsCount: 14,
    riserHeight: 0.175,
    treadDepth: 0.26,
    hasHandrail: true
  };
  const treads: LocalLine2D[] = [];
  const count = Math.max(4, Math.min(36, Math.round(cfg.treadsCount || 14)));
  const isUp = cfg.direction !== 'down';
  let dividerLine: LocalLine2D | undefined;
  let walkPath: Vector2D[] = [];

  if (cfg.shape === 'U') {
    const landingDepth = Math.min(l * 0.35, w * 0.48);
    const flightLen = Math.max(0.4, l - landingDepth);
    const perFlight = Math.max(2, Math.floor(count / 2));
    const step = flightLen / perFlight;
    const yLanding = -hl + landingDepth;

    // División central entre tramos de ida y vuelta
    dividerLine = { x1: 0, y1: yLanding, x2: 0, y2: hl };

    // Tramo izquierdo (ida) y tramo derecho (vuelta)
    for (let i = 0; i <= perFlight; i++) {
      const y = hl - i * step;
      treads.push({ x1: -hw, y1: y, x2: 0, y2: y });
      treads.push({ x1: 0, y1: y, x2: hw, y2: y });
    }

    const pStart: Vector2D = { x: -hw / 2, y: hl - step * 0.5 };
    const pTurn1: Vector2D = { x: -hw / 2, y: -hl + landingDepth * 0.5 };
    const pTurn2: Vector2D = { x: hw / 2, y: -hl + landingDepth * 0.5 };
    const pEnd: Vector2D = { x: hw / 2, y: hl - step * 0.5 };
    walkPath = isUp ? [pStart, pTurn1, pTurn2, pEnd] : [pEnd, pTurn2, pTurn1, pStart];
  } else if (cfg.shape === 'L') {
    const landingSize = Math.min(w * 0.45, l * 0.4);
    const flight1Steps = Math.max(2, Math.round(count * 0.6));
    const flight2Steps = Math.max(2, count - flight1Steps);
    const yLanding = -hl + landingSize;
    const xLanding = -hw + landingSize;

    // Tramo vertical (inferior izquierdo -> descanso superior izquierdo)
    const stepY = (hl - yLanding) / flight1Steps;
    for (let i = 0; i <= flight1Steps; i++) {
      const y = hl - i * stepY;
      treads.push({ x1: -hw, y1: y, x2: xLanding, y2: y });
    }
    // Tramo horizontal superior (descanso -> extremo derecho)
    const stepX = (hw - xLanding) / flight2Steps;
    for (let i = 0; i <= flight2Steps; i++) {
      const x = xLanding + i * stepX;
      treads.push({ x1: x, y1: -hl, x2: x, y2: yLanding });
    }

    const pStart: Vector2D = { x: (-hw + xLanding) / 2, y: hl - stepY * 0.5 };
    const pCorner: Vector2D = { x: (-hw + xLanding) / 2, y: (-hl + yLanding) / 2 };
    const pEnd: Vector2D = { x: hw - stepX * 0.5, y: (-hl + yLanding) / 2 };
    walkPath = isUp ? [pStart, pCorner, pEnd] : [pEnd, pCorner, pStart];
  } else {
    // Escalera recta clásica
    const step = l / count;
    for (let i = 1; i < count; i++) {
      const y = hl - i * step;
      treads.push({ x1: -hw, y1: y, x2: hw, y2: y });
    }
    const pBottom: Vector2D = { x: 0, y: hl - l * 0.1 };
    const pTop: Vector2D = { x: 0, y: -hl + l * 0.1 };
    walkPath = isUp ? [pBottom, pTop] : [pTop, pBottom];
  }

  // Punta de flecha en el último segmento de la línea de marcha
  const prev = walkPath[walkPath.length - 2] ?? { x: 0, y: 0 };
  const tip = walkPath[walkPath.length - 1] ?? { x: 0, y: -hl * 0.5 };
  const dx = tip.x - prev.x;
  const dy = tip.y - prev.y;
  const segLen = Math.hypot(dx, dy) || 1;
  const ux = dx / segLen;
  const uy = dy / segLen;
  const arrowSize = Math.min(0.24, Math.min(w, l) * 0.22);

  const arrowHead: [Vector2D, Vector2D, Vector2D] = [
    { x: tip.x - ux * arrowSize - uy * arrowSize * 0.65, y: tip.y - uy * arrowSize + ux * arrowSize * 0.65 },
    tip,
    { x: tip.x - ux * arrowSize + uy * arrowSize * 0.65, y: tip.y - uy * arrowSize - ux * arrowSize * 0.65 }
  ];

  // Línea de corte diagonal IRAM para escalera recta
  const cutLine: LocalLine2D | undefined =
    cfg.shape === 'straight'
      ? { x1: -hw, y1: hl * 0.12, x2: hw, y2: -hl * 0.12 }
      : undefined;

  return {
    treads,
    dividerLine,
    walkPath,
    arrowHead,
    cutLine,
    directionLabel: isUp ? 'SUBE' : 'BAJA'
  };
}

export interface ElevatorDoorSwingArc {
  start: Vector2D;
  end: Vector2D;
  radius: number;
  sweepFlag: 0 | 1;
  sampledPoints: Vector2D[];
}

export interface ElevatorRenderGeometry {
  crossDiagonals: [LocalLine2D, LocalLine2D];
  doorLine: LocalLine2D;
  doorCutLine: LocalLine2D;
  doorJambs: [LocalLine2D, LocalLine2D];
  doorLeaves: LocalLine2D[];
  doorArrows: LocalLine2D[];
  doorSwingArc?: ElevatorDoorSwingArc;
  doorLeafTick?: LocalLine2D;
  doorWidthM: number;
  doorType: ElevatorDoorType;
}

/**
 * Calcula la representación arquitectónica normalizada del hueco de ascensor
 * (cruz diagonal de pasadizo + vano de puerta con jambas, hojas corredizas o
 * batientes según tipología y flechas/arco de barrido en el palier).
 */
export function computeElevatorRenderGeometry(
  portal: Pick<VerticalPortal, 'width' | 'length' | 'elevatorConfig'>
): ElevatorRenderGeometry {
  const w = Math.max(0.4, portal.width);
  const l = Math.max(0.4, portal.length);
  const hw = w / 2;
  const hl = l / 2;
  const side: PortalSide = portal.elevatorConfig?.doorSide ?? 'south';
  const doorType: ElevatorDoorType = portal.elevatorConfig?.doorType ?? 'telescopic';

  const crossDiagonals: [LocalLine2D, LocalLine2D] = [
    { x1: -hw, y1: -hl, x2: hw, y2: hl },
    { x1: hw, y1: -hl, x2: -hw, y2: hl }
  ];

  // Base local dextrógira (det = +1) sobre la cara de acceso:
  // u recorre el vano [-hd, +hd], v apunta hacia el palier exterior (> 0).
  let origin: Vector2D;
  let tangent: Vector2D;
  let outward: Vector2D;
  let sideSpan: number;

  if (side === 'north') {
    origin = { x: 0, y: -hl };
    tangent = { x: -1, y: 0 };
    outward = { x: 0, y: -1 };
    sideSpan = w;
  } else if (side === 'east') {
    origin = { x: hw, y: 0 };
    tangent = { x: 0, y: -1 };
    outward = { x: 1, y: 0 };
    sideSpan = l;
  } else if (side === 'west') {
    origin = { x: -hw, y: 0 };
    tangent = { x: 0, y: 1 };
    outward = { x: -1, y: 0 };
    sideSpan = l;
  } else {
    origin = { x: 0, y: hl };
    tangent = { x: 1, y: 0 };
    outward = { x: 0, y: 1 };
    sideSpan = w;
  }

  const maxDoorWidth = Math.max(0.32, sideSpan - ELEVATOR_DOOR_JAMB_MARGIN_M);
  const minDoorWidth = Math.min(ELEVATOR_DOOR_MIN_WIDTH_M, maxDoorWidth);
  const requestedWidth = portal.elevatorConfig?.doorWidthM ?? DEFAULT_ELEVATOR_DOOR_WIDTH_M;
  const doorWidthM = Number(Math.min(maxDoorWidth, Math.max(minDoorWidth, requestedWidth)).toFixed(3));
  const hd = doorWidthM / 2;

  const toLocal = (u: number, v: number): Vector2D => ({
    x: Number((origin.x + tangent.x * u + outward.x * v).toFixed(4)),
    y: Number((origin.y + tangent.y * u + outward.y * v).toFixed(4))
  });
  const makeLine = (u1: number, v1: number, u2: number, v2: number): LocalLine2D => {
    const a = toLocal(u1, v1);
    const b = toLocal(u2, v2);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };

  const doorCutLine = makeLine(-hd, 0, hd, 0);
  const doorLine = doorCutLine;
  const doorJambs: [LocalLine2D, LocalLine2D] = [
    makeLine(-hd, -0.045, -hd, 0.055),
    makeLine(hd, -0.045, hd, 0.055)
  ];

  const doorLeaves: LocalLine2D[] = [];
  const doorArrows: LocalLine2D[] = [];
  let doorSwingArc: ElevatorDoorSwingArc | undefined;
  let doorLeafTick: LocalLine2D | undefined;

  if (doorType === 'manual') {
    // Puerta batiente de palier: abre 90° hacia afuera del pasadizo
    doorLeaves.push(makeLine(-hd, 0, -hd, doorWidthM));
    const arcSegments = 8;
    const sampledPoints: Vector2D[] = [];
    for (let i = 0; i <= arcSegments; i++) {
      const theta = (Math.PI / 2) * (i / arcSegments);
      sampledPoints.push(toLocal(-hd + doorWidthM * Math.cos(theta), doorWidthM * Math.sin(theta)));
    }
    doorSwingArc = {
      start: sampledPoints[0],
      end: sampledPoints[sampledPoints.length - 1],
      radius: doorWidthM,
      sweepFlag: 1,
      sampledPoints
    };
  } else if (doorType === 'central') {
    // Puerta corrediza bipartita de apertura central (2 hojas encontradas)
    const gap = Math.min(0.015, doorWidthM * 0.04);
    doorLeaves.push(makeLine(-hd, 0.02, -gap, 0.02));
    doorLeaves.push(makeLine(gap, 0.02, hd, 0.02));
    doorLeafTick = makeLine(-hd * 0.5, 0.08, hd * 0.5, 0.08);

    const arrowV = 0.13;
    const arrowInner = Math.min(0.06, hd * 0.2);
    const arrowOuter = hd * 0.68;
    const headLen = Math.min(0.065, doorWidthM * 0.1);
    const headHalf = headLen * 0.58;

    // Flecha izquierda (←)
    doorArrows.push(makeLine(-arrowInner, arrowV, -arrowOuter, arrowV));
    doorArrows.push(makeLine(-arrowOuter + headLen, arrowV - headHalf, -arrowOuter, arrowV));
    doorArrows.push(makeLine(-arrowOuter + headLen, arrowV + headHalf, -arrowOuter, arrowV));
    // Flecha derecha (→)
    doorArrows.push(makeLine(arrowInner, arrowV, arrowOuter, arrowV));
    doorArrows.push(makeLine(arrowOuter - headLen, arrowV - headHalf, arrowOuter, arrowV));
    doorArrows.push(makeLine(arrowOuter - headLen, arrowV + headHalf, arrowOuter, arrowV));
  } else {
    // Puerta telescópica (2 hojas paralelas deslizantes superpuestas hacia un costado)
    const overlap = hd * 0.16;
    doorLeaves.push(makeLine(-hd, 0.032, overlap, 0.032));
    doorLeaves.push(makeLine(-overlap, -0.022, hd, -0.022));
    doorLeafTick = makeLine(-hd * 0.5, 0.08, hd * 0.5, 0.08);

    const arrowV = 0.13;
    const arrowSpan = hd * 0.62;
    const headLen = Math.min(0.07, doorWidthM * 0.11);
    const headHalf = headLen * 0.58;

    doorArrows.push(makeLine(-arrowSpan, arrowV, arrowSpan, arrowV));
    doorArrows.push(makeLine(arrowSpan - headLen, arrowV - headHalf, arrowSpan, arrowV));
    doorArrows.push(makeLine(arrowSpan - headLen, arrowV + headHalf, arrowSpan, arrowV));
  }

  return {
    crossDiagonals,
    doorLine,
    doorCutLine,
    doorJambs,
    doorLeaves,
    doorArrows,
    doorSwingArc,
    doorLeafTick,
    doorWidthM,
    doorType
  };
}
