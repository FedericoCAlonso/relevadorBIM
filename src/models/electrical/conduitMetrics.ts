/**
 * ═══════════════════════════════════════════════════════════════════════════
 * conduitMetrics.ts — Responsabilidad Única:
 * Cómputo Métrico 3D de Cañerías, Desniveles Verticales y Transiciones BIM.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type {
  Conduit,
  SpatialElectricalNode,
  ConduitRoutingPlane,
  ConduitWaypoint,
  ConduitElevationRoute
} from './ElectricalModel';
import type { Level } from '../architecture/Level';
import { routeLengthBreakdown } from '../architecture/conduitElevationRoute';
import { AEA_CALCULATION_CONSTANTS, calculateConduitUsefulArea } from './electricalStandards';
import { ARCHITECTURAL_SPACE_CONFIG, DEFAULT_UNDERGROUND_DEPTH_M } from '../../config';

export { calculateConduitUsefulArea };

export interface ConduitLengthBreakdown {
  dx: number;
  dy: number;
  distPlantaHorizontal: number; // Distancia real en planta según vía de tendido y waypoints
  distPlantaOrthogonal: number; // Mantenido para retrocompatibilidad con tests existentes
  dzLocal: number;              // Desniveles verticales locales (subidas + bajadas de pared)
  dzNiveles: number;           // Si atraviesa losas entre niveles
  additionalLengthM: number;   // Metros adicionales restantes (montante / pase)
  totalLengthM: number;        // (distPlanta + dzLocal + dzNiveles + additionalLengthM) * 1.10
}

/**
 * Calcula la longitud 3D real de una cañería entre dos nodos espaciales.
 * Contempla la distancia en planta (ortogonal en pared o diagonal en losa de techo/contrapiso),
 * las subidas y bajadas de pared hacia la losa o contrapiso, waypoints intermedios y montantes multinivel.
 */
export function getConduitLengthBreakdown(params: {
  fromElement: SpatialElectricalNode;
  toElement: SpatialElectricalNode;
  levelsMap: Map<string, Level>;
  isOrthogonalRouting?: boolean;
  routingPlane?: ConduitRoutingPlane;
  ceilingHeightM?: number;
  undergroundDepthM?: number;
  /** Desnivel de piso terminado del ambiente origen respecto a la planta (m). */
  fromFloorElevationM?: number;
  /** Desnivel de piso terminado del ambiente destino respecto a la planta (m). */
  toFloorElevationM?: number;
  waypoints?: ConduitWaypoint[];
  elevationRoute?: ConduitElevationRoute;
  additionalLengthM?: number;
}): ConduitLengthBreakdown {
  const {
    fromElement,
    toElement,
    levelsMap,
    isOrthogonalRouting = true,
    routingPlane = 'wall',
    ceilingHeightM = ARCHITECTURAL_SPACE_CONFIG.DEFAULT_CEILING_HEIGHT_M,
    undergroundDepthM = DEFAULT_UNDERGROUND_DEPTH_M,
    fromFloorElevationM = 0,
    toFloorElevationM = 0,
    waypoints = [],
    elevationRoute,
    additionalLengthM = 0
  } = params;

  const dx = Math.abs(toElement.x - fromElement.x);
  const dy = Math.abs(toElement.y - fromElement.y);

  let distPlantaHorizontal = 0;
  let dzLocal = 0;

  if (elevationRoute && elevationRoute.points.length >= 2) {
    const routeBreakdown = routeLengthBreakdown(elevationRoute.points);
    distPlantaHorizontal = routeBreakdown.horizontalM;
    dzLocal = routeBreakdown.verticalM;
  } else {
    // 1. Distancia en planta horizontal según vía de tendido
    const allPoints: Array<{ x: number; y: number }> = [
      { x: fromElement.x, y: fromElement.y },
      ...(waypoints || []).map((w) => ({ x: w.x, y: w.y })),
      { x: toElement.x, y: toElement.y }
    ];

    for (let i = 0; i < allPoints.length - 1; i++) {
      const segDx = Math.abs(allPoints[i + 1].x - allPoints[i].x);
      const segDy = Math.abs(allPoints[i + 1].y - allPoints[i].y);

      if (routingPlane === 'ceiling_slab' || routingPlane === 'floor_slab' || routingPlane === 'underground') {
        distPlantaHorizontal += Math.hypot(segDx, segDy);
      } else {
        distPlantaHorizontal += isOrthogonalRouting ? segDx + segDy : Math.hypot(segDx, segDy);
      }
    }

    // 2. Desniveles verticales locales (subidas y bajadas por pared / zanja subterránea)
    // Contempla el desnivel de piso terminado (NPT) propio de cada ambiente cuando difieren
    const fromAbsZ = fromElement.heightZ + fromFloorElevationM;
    const toAbsZ = toElement.heightZ + toFloorElevationM;
    const floorStepM = Math.abs(toFloorElevationM - fromFloorElevationM);

    if (routingPlane === 'ceiling_slab') {
      const slabZ = Math.max(ceilingHeightM, fromAbsZ, toAbsZ);
      const subidaOrigen = Math.max(0, slabZ - fromAbsZ);
      const bajadaDestino = Math.max(0, slabZ - toAbsZ);
      dzLocal = subidaOrigen + bajadaDestino;
    } else if (routingPlane === 'floor_slab') {
      dzLocal = Math.max(0, fromElement.heightZ) + Math.max(0, toElement.heightZ) + floorStepM;
    } else if (routingPlane === 'underground') {
      const trenchDepth = Math.max(0, undergroundDepthM);
      dzLocal =
        (Math.max(0, fromElement.heightZ) + trenchDepth) +
        (Math.max(0, toElement.heightZ) + trenchDepth) +
        floorStepM;
    } else {
      const sameWall =
        Boolean(fromElement.wallId) &&
        fromElement.wallId === toElement.wallId &&
        fromElement.levelId === toElement.levelId;
      const distPlanta = Math.hypot(toElement.x - fromElement.x, toElement.y - fromElement.y);
      if (sameWall && distPlanta > 0.30) {
        const zBridge = Math.max(fromAbsZ, toAbsZ, ceilingHeightM - 0.20);
        dzLocal = Math.max(0, zBridge - fromAbsZ) + Math.max(0, zBridge - toAbsZ);
      } else {
        dzLocal = Math.abs(toAbsZ - fromAbsZ);
      }
    }

    // Sumar desniveles explícitos en waypoints intermedios si existen
    if (waypoints && waypoints.length > 0) {
      for (const wp of waypoints) {
        if (typeof wp.dzLocal === 'number' && wp.dzLocal > 0) {
          dzLocal += wp.dzLocal;
        }
      }
    }
  }

  // 3. Desnivel entre plantas si es montante vertical que atraviesa losas entre niveles
  let dzNiveles = 0;
  if (fromElement.levelId !== toElement.levelId) {
    const lvlFrom = levelsMap.get(fromElement.levelId);
    const lvlTo = levelsMap.get(toElement.levelId);
    if (lvlFrom && lvlTo) {
      dzNiveles = Math.abs(lvlTo.elevationZ - lvlFrom.elevationZ);
    }
  }

  const extraM = Math.max(0, additionalLengthM || 0);
  const rawSum = distPlantaHorizontal + dzLocal + dzNiveles + extraM;
  const totalLengthM = Number((rawSum * AEA_CALCULATION_CONSTANTS.CONDUIT_CURVE_MARGIN_FACTOR).toFixed(2));

  return {
    dx: Number(dx.toFixed(2)),
    dy: Number(dy.toFixed(2)),
    distPlantaHorizontal: Number(distPlantaHorizontal.toFixed(2)),
    distPlantaOrthogonal: Number(distPlantaHorizontal.toFixed(2)),
    dzLocal: Number(dzLocal.toFixed(2)),
    dzNiveles: Number(dzNiveles.toFixed(2)),
    additionalLengthM: Number(extraM.toFixed(2)),
    totalLengthM
  };
}

export function calculateConduitRealLength(params: {
  fromElement: SpatialElectricalNode;
  toElement: SpatialElectricalNode;
  levelsMap: Map<string, Level>;
  isOrthogonalRouting?: boolean;
  routingPlane?: ConduitRoutingPlane;
  ceilingHeightM?: number;
  undergroundDepthM?: number;
  fromFloorElevationM?: number;
  toFloorElevationM?: number;
  waypoints?: ConduitWaypoint[];
  elevationRoute?: ConduitElevationRoute;
  additionalLengthM?: number;
}): number {
  return getConduitLengthBreakdown(params).totalLengthM;
}

/**
 * Determina la altura libre real de cielorraso para un tramo de cañería,
 * consultando primero el ambiente de origen/destino, luego el nivel (altura entre pisos - losa)
 * y por último la altura estándar del catálogo arquitectónico.
 */
export function resolveConduitCeilingHeightM(params: {
  fromElement: SpatialElectricalNode;
  toElement: SpatialElectricalNode;
  levelsMap: Map<string, Level>;
  spaces?: Array<{ id: string; ceilingHeight?: number }>;
}): number {
  const { fromElement, toElement, levelsMap, spaces } = params;
  if (spaces && spaces.length > 0) {
    const fromSpace = spaces.find((s) => s.id === fromElement.spaceId);
    if (fromSpace?.ceilingHeight && fromSpace.ceilingHeight > 0) {
      return fromSpace.ceilingHeight;
    }
    const toSpace = spaces.find((s) => s.id === toElement.spaceId);
    if (toSpace?.ceilingHeight && toSpace.ceilingHeight > 0) {
      return toSpace.ceilingHeight;
    }
  }
  const lvl = levelsMap.get(fromElement.levelId) ?? levelsMap.get(toElement.levelId);
  if (lvl && lvl.floorToFloorHeight > 0) {
    const clearHeight = lvl.floorToFloorHeight - (lvl.slabThickness || 0);
    if (clearHeight > 0.5) return Number(clearHeight.toFixed(2));
  }
  return ARCHITECTURAL_SPACE_CONFIG.DEFAULT_CEILING_HEIGHT_M;
}

/**
 * Fuente única de verdad para obtener la longitud efectiva de un tramo de cañería
 * (compartida por lienzo CAD, memoria de cálculo, cómputo de materiales y puente cotizador).
 * Respeta `manualLengthM`, `additionalLengthM`, altura real de cielorraso, `waypoints` y `elevationRoute`.
 */
export function resolveConduitEffectiveLengthM(params: {
  conduit: Pick<
    Conduit,
    'manualLengthM' | 'additionalLengthM' | 'routingPlane' | 'undergroundDepthM' | 'waypoints' | 'elevationRoute'
  >;
  fromElement: SpatialElectricalNode | null | undefined;
  toElement: SpatialElectricalNode | null | undefined;
  levelsMap: Map<string, Level>;
  spaces?: Array<{ id: string; ceilingHeight?: number; floorElevation?: number }>;
  ceilingHeightM?: number;
  isOrthogonalRouting?: boolean;
}): number {
  const {
    conduit,
    fromElement,
    toElement,
    levelsMap,
    spaces,
    ceilingHeightM,
    isOrthogonalRouting = true
  } = params;

  if (typeof conduit.manualLengthM === 'number' && conduit.manualLengthM > 0) {
    return Number(conduit.manualLengthM.toFixed(2));
  }

  if (!fromElement || !toElement) {
    return 0;
  }

  const resolvedCeiling =
    typeof ceilingHeightM === 'number' && ceilingHeightM > 0
      ? ceilingHeightM
      : resolveConduitCeilingHeightM({ fromElement, toElement, levelsMap, spaces });

  const fromFloorElevationM =
    spaces?.find((s) => s.id === fromElement.spaceId)?.floorElevation ?? 0;
  const toFloorElevationM =
    spaces?.find((s) => s.id === toElement.spaceId)?.floorElevation ?? 0;

  return calculateConduitRealLength({
    fromElement,
    toElement,
    levelsMap,
    isOrthogonalRouting,
    routingPlane: conduit.routingPlane,
    ceilingHeightM: resolvedCeiling,
    undergroundDepthM: conduit.undergroundDepthM,
    fromFloorElevationM,
    toFloorElevationM,
    waypoints: conduit.waypoints,
    elevationRoute: conduit.elevationRoute,
    additionalLengthM: conduit.additionalLengthM
  });
}

export interface ConduitVerticalTransition {
  hasTransition: boolean;
  dzLocal: number;
  fromType: 'none' | 'subida' | 'bajada';
  toType: 'none' | 'subida' | 'bajada';
  glyphTextFrom?: string;
  glyphTextTo?: string;
}

/**
 * Analiza el desnivel vertical entre dos bocas eléctricas y genera las cotas
 * y glifos normalizados IRAM/AEA de subida (▲) o bajada (▼).
 */
export function getConduitVerticalTransitions(
  fromHeightZ: number,
  toHeightZ: number,
  thresholdM: number = 0.30,
  routingPlane: ConduitRoutingPlane = 'wall',
  ceilingHeightM: number = 2.70
): ConduitVerticalTransition {
  if (routingPlane === 'ceiling_slab') {
    const subidaOrigen = ceilingHeightM - fromHeightZ;
    const bajadaDestino = ceilingHeightM - toHeightZ;
    const hasFrom = subidaOrigen >= thresholdM;
    const hasTo = bajadaDestino >= thresholdM;

    return {
      hasTransition: hasFrom || hasTo,
      dzLocal: Number((Math.max(0, subidaOrigen) + Math.max(0, bajadaDestino)).toFixed(2)),
      fromType: hasFrom ? 'subida' : 'none',
      toType: hasTo ? 'bajada' : 'none',
      glyphTextFrom: hasFrom ? `▲ S. ${subidaOrigen.toFixed(2)}m` : undefined,
      glyphTextTo: hasTo ? `▼ B. ${bajadaDestino.toFixed(2)}m` : undefined
    };
  }

  if (routingPlane === 'floor_slab') {
    const bajadaOrigen = fromHeightZ;
    const subidaDestino = toHeightZ;
    const hasFrom = bajadaOrigen >= thresholdM;
    const hasTo = subidaDestino >= thresholdM;

    return {
      hasTransition: hasFrom || hasTo,
      dzLocal: Number((Math.max(0, bajadaOrigen) + Math.max(0, subidaDestino)).toFixed(2)),
      fromType: hasFrom ? 'bajada' : 'none',
      toType: hasTo ? 'subida' : 'none',
      glyphTextFrom: hasFrom ? `▼ B. ${bajadaOrigen.toFixed(2)}m` : undefined,
      glyphTextTo: hasTo ? `▲ S. ${subidaDestino.toFixed(2)}m` : undefined
    };
  }

  if (routingPlane === 'underground') {
    const trenchDepth = DEFAULT_UNDERGROUND_DEPTH_M;
    const bajadaOrigen = Math.max(0, fromHeightZ) + trenchDepth;
    const subidaDestino = Math.max(0, toHeightZ) + trenchDepth;
    return {
      hasTransition: true,
      dzLocal: Number((bajadaOrigen + subidaDestino).toFixed(2)),
      fromType: 'bajada',
      toType: 'subida',
      glyphTextFrom: `▼ Zanja ${bajadaOrigen.toFixed(2)}m`,
      glyphTextTo: `▲ Sube ${subidaDestino.toFixed(2)}m`
    };
  }

  // Vía de tendido por pared ('wall') a cota directa:
  const dz = Math.abs(fromHeightZ - toHeightZ);
  if (dz < thresholdM) {
    return {
      hasTransition: false,
      dzLocal: 0,
      fromType: 'none',
      toType: 'none'
    };
  }

  const dzRounded = Number(dz.toFixed(2));

  if (fromHeightZ > toHeightZ) {
    return {
      hasTransition: true,
      dzLocal: dzRounded,
      fromType: 'none',
      toType: 'bajada',
      glyphTextTo: `▼ B. ${dzRounded.toFixed(2)}m`
    };
  } else {
    return {
      hasTransition: true,
      dzLocal: dzRounded,
      fromType: 'none',
      toType: 'subida',
      glyphTextTo: `▲ S. ${dzRounded.toFixed(2)}m`
    };
  }
}
