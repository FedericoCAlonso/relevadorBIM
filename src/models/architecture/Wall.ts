/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: Wall.ts
 * Entidad de Muro Físico y Vértices de Edificio (BIM 2D).
 * Las paredes pertenecen al edificio, conectan vértices compartidos y
 * poseen espesor físico paramétrico y dos caras (izquierda/derecha).
 * ═══════════════════════════════════════════════════════════════════════════
 */

export interface WallVertex {
  id: string;
  x: number; // Coordenada X en metros en el plano global del edificio
  y: number; // Coordenada Y en metros en el plano global del edificio
  /** Si el usuario activó el candado manual para fijar este nodo como referencia de obra */
  isPinned?: boolean;
}

export interface WallFaceReference {
  wallId: string;
  face: 'left' | 'right';
  startOffset: number; // Distancia desde el vértice de inicio en metros
  endOffset: number;   // Distancia hasta donde se extiende este tramo
}

export interface WallPlacementSnap {
  wallId: string;
  wallOffset: number;
  rotationDeg: number;
  side: 'left' | 'right';
}

export type WallJustification = 'interior' | 'center' | 'exterior';

export type WallType = 'standard' | 'low_wall' | 'railing' | 'separator';

export interface Wall {
  id: string;
  levelId: string;           // ID del nivel/planta al que pertenece
  startVertexId: string;     // ID del vértice inicial
  endVertexId: string;       // ID del vértice final
  thickness: number;         // Espesor del muro en metros (ej: 0.10, 0.15, 0.20, 0.30)
  height: number;            // Altura libre en metros (default: 2.80)
  wallType?: WallType;       // Tipología física: 'standard' (hasta losa), 'low_wall' (antepecho/bajo), 'railing' (baranda/reja)
  justification?: WallJustification; // Alineación/justificación: 'interior' (cara luz libre), 'center' (eje medio), 'exterior' (filo exterior)
  leftSpaceId?: string | null;  // ID del ambiente que da a la cara izquierda
  rightSpaceId?: string | null; // ID del ambiente que da a la cara derecha
  isBearing?: boolean;       // ¿Es muro portante / medianera?
  description?: string;
}

/** Vector 2D en metros */
export interface Vector2D {
  x: number;
  y: number;
}

/** Segmento 2D definido por dos puntos */
export interface Segment2D {
  start: Vector2D;
  end: Vector2D;
}

// ─── UTILIDADES GEOMÉTRICAS PURAS DE MUROS ─────────────────────────────────

/**
 * Obtiene el vector director de un muro desde start hasta end.
 */
export function getWallVector(wall: Wall, vertices: Map<string, WallVertex>): Vector2D {
  const vStart = vertices.get(wall.startVertexId);
  const vEnd = vertices.get(wall.endVertexId);
  if (!vStart || !vEnd) return { x: 0, y: 0 };
  return { x: vEnd.x - vStart.x, y: vEnd.y - vStart.y };
}

/**
 * Calcula la longitud geométrica del eje del muro en metros.
 */
export function getWallLength(wall: Wall, vertices: Map<string, WallVertex>): number {
  const vec = getWallVector(wall, vertices);
  return Math.hypot(vec.x, vec.y);
}

/**
 * Calcula el ángulo del muro en radianes con respecto al eje X positivo.
 */
export function getWallAngleRad(wall: Wall, vertices: Map<string, WallVertex>): number {
  const vec = getWallVector(wall, vertices);
  return Math.atan2(vec.y, vec.x);
}

/**
 * Calcula el ángulo del muro en grados [0, 360).
 */
export function getWallAngleDeg(wall: Wall, vertices: Map<string, WallVertex>): number {
  let deg = (getWallAngleRad(wall, vertices) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

/**
 * Calcula el vector unitario normal a la izquierda del muro.
 */
export function getWallLeftNormal(wall: Wall, vertices: Map<string, WallVertex>): Vector2D {
  const len = getWallLength(wall, vertices);
  if (len === 0) return { x: 0, y: 1 };
  const vec = getWallVector(wall, vertices);
  // Rotación de 90° antihoraria: (-y/len, x/len)
  return { x: -vec.y / len, y: vec.x / len };
}

/**
 * Obtiene las dos caras físicas interiores/exteriores del muro offseteadas según su espesor y justificación.
 */
export function getWallFaces(
  wall: Wall,
  vertices: Map<string, WallVertex>
): { leftFace: Segment2D; rightFace: Segment2D } | null {
  const vStart = vertices.get(wall.startVertexId);
  const vEnd = vertices.get(wall.endVertexId);
  if (!vStart || !vEnd) return null;

  const normal = getWallLeftNormal(wall, vertices);
  const { leftOffset, rightOffset } = getWallSideOffsets(wall);

  return {
    leftFace: {
      start: { x: vStart.x + normal.x * leftOffset, y: vStart.y + normal.y * leftOffset },
      end: { x: vEnd.x + normal.x * leftOffset, y: vEnd.y + normal.y * leftOffset }
    },
    rightFace: {
      start: { x: vStart.x + normal.x * rightOffset, y: vStart.y + normal.y * rightOffset },
      end: { x: vEnd.x + normal.x * rightOffset, y: vEnd.y + normal.y * rightOffset }
    }
  };
}

/**
 * Obtiene el polígono de 4 vértices que representa el cuerpo con espesor del muro en 2D.
 */
export function getWallPolygon(wall: Wall, vertices: Map<string, WallVertex>): Vector2D[] | null {
  const faces = getWallFaces(wall, vertices);
  if (!faces) return null;

  // Recorrido horario/antihorario de las 4 esquinas del muro
  return [
    faces.leftFace.start,
    faces.leftFace.end,
    faces.rightFace.end,
    faces.rightFace.start
  ];
}

export interface WallSnapResult {
  wall: Wall;
  snappedPoint: Vector2D;
  distanceAlongWall: number;
  rotationDeg: number;
  side: 'left' | 'right';
}

/**
 * Realiza snap magnético de un punto 2D hacia la cara del muro más cercano,
 * calculando automáticamente la posición exacta sobre el paramento y el ángulo
 * de rotación para que el símbolo quede adosado y orientado hacia el ambiente.
 */
export function calculateWallSnap(
  point: Vector2D,
  walls: Wall[],
  vertices: Map<string, WallVertex>,
  snapToleranceM = 0.50
): WallSnapResult | null {
  let bestResult: WallSnapResult | null = null;
  let minDistance = snapToleranceM;

  for (const wall of walls) {
    const vStart = vertices.get(wall.startVertexId);
    const vEnd = vertices.get(wall.endVertexId);
    if (!vStart || !vEnd) continue;

    const dx = vEnd.x - vStart.x;
    const dy = vEnd.y - vStart.y;
    const len = Math.hypot(dx, dy);
    if (len <= 0.01) continue;

    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy; // Normal izquierda
    const ny = ux;

    const vx = point.x - vStart.x;
    const vy = point.y - vStart.y;

    // Proyección longitudinal a lo largo del muro
    const t = vx * ux + vy * uy;
    // Distancia perpendicular (con signo: >0 izquierda, <0 derecha)
    const distNormal = vx * nx + vy * ny;

    const { leftOffset, rightOffset } = getWallSideOffsets(wall);
    const dLeft = Math.abs(distNormal - leftOffset);
    const dRight = Math.abs(distNormal - rightOffset);
    const closestFaceDist = Math.min(dLeft, dRight);

    // Permitir snap si el cursor cae a lo largo del muro y dentro de la tolerancia de paramento
    if (t >= 0 && t <= len && closestFaceDist < minDistance) {
      minDistance = closestFaceDist;
      const side: 'left' | 'right' = dLeft <= dRight ? 'left' : 'right';
      const faceOffset = side === 'left' ? leftOffset : rightOffset;

      const snappedX = vStart.x + ux * t + nx * faceOffset;
      const snappedY = vStart.y + uy * t + ny * faceOffset;

      // Ángulo del muro
      const wallAngleDeg = (Math.atan2(uy, ux) * 180) / Math.PI;
      // Para que el símbolo se oriente apoyado en la pared y proyectando hacia el ambiente (fuera del muro):
      let rotationDeg = side === 'left' ? wallAngleDeg + 180 : wallAngleDeg;
      rotationDeg = (rotationDeg % 360 + 360) % 360;

      bestResult = {
        wall,
        snappedPoint: { x: Number(snappedX.toFixed(3)), y: Number(snappedY.toFixed(3)) },
        distanceAlongWall: Number(t.toFixed(3)),
        rotationDeg: Number(rotationDeg.toFixed(1)),
        side
      };
    }
  }

  return bestResult;
}

export interface VisibleFaceCompensationParams {
  hostWall: Wall;
  anchorVertexId: string;
  targetAngleDeg: number;
  measurementReference?: WallJustification;
  verticesMap: Map<string, WallVertex>;
}

/**
 * Calcula la compensación métrica necesaria (en metros) cuando se traza una nueva pared
 * desde un anclaje conectado a un muro existente, para que la cota ingresada coincida
 * exactamente con la cota medida (luz libre desde cara interior, eje a eje o cara exterior).
 */
export function calculateVisibleFaceCompensation({
  hostWall,
  targetAngleDeg,
  measurementReference = 'interior',
  verticesMap
}: VisibleFaceCompensationParams): number {
  const vStart = verticesMap.get(hostWall.startVertexId);
  const vEnd = verticesMap.get(hostWall.endVertexId);
  if (!vStart || !vEnd) return 0;

  const dx = vEnd.x - vStart.x;
  const dy = vEnd.y - vStart.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return 0;

  // Normal izquierda del muro anfitrión
  const nx = -dy / len;
  const ny = dx / len;

  // Vector unitario de la nueva pared
  const rad = (targetAngleDeg * Math.PI) / 180;
  const uxNew = Math.cos(rad);
  const uyNew = Math.sin(rad);

  // Componente de la nueva pared a lo largo de la normal izquierda del muro base
  const cn = uxNew * nx + uyNew * ny;

  // Si la nueva pared es paralela al muro base, no cruza su espesor
  if (Math.abs(cn) < 0.05) return 0;

  const { leftOffset, rightOffset } = getWallSideOffsets(hostWall);
  const axisOffset = (leftOffset + rightOffset) / 2;

  let targetOffset: number;
  if (measurementReference === 'center') {
    targetOffset = axisOffset;
  } else if (measurementReference === 'exterior') {
    // La cara exterior es la opuesta a la dirección hacia donde se proyecta la nueva pared
    targetOffset = cn > 0 ? rightOffset : leftOffset;
  } else {
    // 'interior' (por defecto): la cara vista en la dirección hacia donde se proyecta la nueva pared
    targetOffset = cn > 0 ? leftOffset : rightOffset;
  }

  // La distancia s a lo largo de uxNew/uyNew desde el vértice hasta el plano de referencia es:
  // (P(s) - V) · n = targetOffset => s * cn = targetOffset => s = targetOffset / cn
  return Number((targetOffset / cn).toFixed(3));
}


/**
 * Desplazamientos perpendiculares (m) de las caras izquierda y derecha respecto al eje de trazo,
 * según la justificación del muro.
 */
export function getWallSideOffsets(wall: Pick<Wall, 'thickness' | 'justification'>): {
  leftOffset: number;
  rightOffset: number;
} {
  const T = wall.thickness;
  const just = wall.justification ?? 'center';
  if (just === 'interior') return { leftOffset: 0, rightOffset: -T };
  if (just === 'exterior') return { leftOffset: T, rightOffset: 0 };
  return { leftOffset: T / 2, rightOffset: -T / 2 };
}

/**
 * Invierte la cara física de montaje (left <-> right) de una entidad adosada a un muro,
 * desplazándola perpendicularmente por el espesor del paramento y rotándola 180°.
 */
export function flipWallMountedNodeSide(
  node: { x: number; y: number; side?: 'left' | 'right' | 'interior' | 'exterior' | string; rotation?: number },
  wall: Wall,
  verticesMap: Map<string, WallVertex>
): { x: number; y: number; side: 'left' | 'right'; rotation: number } | null {
  const vStart = verticesMap.get(wall.startVertexId);
  const vEnd = verticesMap.get(wall.endVertexId);
  if (!vStart || !vEnd) return null;

  const dx = vEnd.x - vStart.x;
  const dy = vEnd.y - vStart.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return null;

  const nx = -dy / len;
  const ny = dx / len;
  const curSide = node.side === 'right' || node.side === 'exterior' ? 'right' : 'left';
  const newSide: 'left' | 'right' = curSide === 'left' ? 'right' : 'left';
  const mult = curSide === 'left' ? -1 : 1;
  const newX = node.x + mult * wall.thickness * nx;
  const newY = node.y + mult * wall.thickness * ny;
  const curRot = node.rotation || 0;

  return {
    x: Number(newX.toFixed(3)),
    y: Number(newY.toFixed(3)),
    side: newSide,
    rotation: (curRot + 180) % 360
  };
}
