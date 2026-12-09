/**
 * ═══════════════════════════════════════════════════════════════════════════
 * SERVICIO: dxfExportService.ts
 * Generador de Archivos CAD DXF ASCII (AutoCAD / LibreCAD / QCAD).
 * Exporta muros, aberturas, ambientes, bocas eléctricas y cañerías en capas.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from '../models/architecture/BuildingProject';
import type { SpatialElectricalNode } from '../models/electrical/ElectricalModel';
import { resolveSpacePolygon, calculatePolygonArea, calculatePolygonCentroid, isSpaceCommon } from '../models/architecture/Space';
import {
  getVerticalPortalPolygon,
  computeStairsRenderGeometry,
  computeElevatorRenderGeometry,
  portalLocalToWorld,
  isPortalVisibleOnLevel
} from '../models/architecture/VerticalPortal';
import { getSymbolById } from '../models/electrical/symbolsLib';

/** Sanitiza textos DXF eliminando saltos de línea que romperían el formato par código/valor. */
function sanitizeDxfText(val: string | number): string {
  return String(val).replace(/[\r\n]+/g, ' ').trim();
}

export function exportProjectToDxf(project: BuildingProject): string {
  const lines: string[] = [];

  const add = (code: number | string, val: string | number) => {
    lines.push(String(code));
    lines.push(typeof val === 'number' ? String(val) : sanitizeDxfText(val));
  };

  // 1. SECCIÓN HEADER
  add(0, 'SECTION');
  add(2, 'HEADER');
  add(9, '$ACADVER');
  add(1, 'AC1009'); // AutoCAD Release 12 DXF (máxima compatibilidad)
  add(9, '$INSUNITS');
  add(70, 6); // 6 = Metros
  add(0, 'ENDSEC');

  // 2. SECCIÓN TABLES (Definición de Capas)
  add(0, 'SECTION');
  add(2, 'TABLES');
  add(0, 'TABLE');
  add(2, 'LAYER');
  add(70, 8);

  const defineLayer = (name: string, color: number) => {
    add(0, 'LAYER');
    add(2, name);
    add(70, 0);
    add(62, color); // Código de color ACI (AutoCAD Color Index)
    add(6, 'CONTINUOUS');
  };

  defineLayer('ARQ_MUROS', 7);            // 7 = Blanco / Negro
  defineLayer('ARQ_ABERTURAS', 4);        // 4 = Cian
  defineLayer('ARQ_AMBIENTES', 8);        // 8 = Gris
  defineLayer('ARQ_CIRCULACION_VERT', 6); // 6 = Magenta (Escaleras, Ascensores, Plenos)
  defineLayer('ELEC_TABLEROS', 3);        // 3 = Verde
  defineLayer('ELEC_BOCAS', 1);      // 1 = Rojo
  defineLayer('ELEC_CANERIAS', 30);  // 30 = Naranja
  defineLayer('COTAS_METRICAS', 2);  // 2 = Amarillo

  add(0, 'ENDTAB');
  add(0, 'ENDSEC');

  // 3. SECCIÓN ENTITIES
  add(0, 'SECTION');
  add(2, 'ENTITIES');

  const levelsMap = new Map((project.levels || []).map((l) => [l.id, l]));
  const getLevelElevation = (levelId?: string): number =>
    (levelId ? levelsMap.get(levelId)?.elevationZ : 0) ?? 0;

  const verticesMap = new Map(project.vertices.map((v) => [v.id, v]));
  const wallsMap = new Map(project.walls.map((w) => [w.id, w]));
  const nodesMap = new Map<string, SpatialElectricalNode>();
  project.electricalElements.forEach((e) => nodesMap.set(e.id, e));
  (project.panels || []).forEach((p) => nodesMap.set(p.id, p));

  // A. Exportar Muros en capa ARQ_MUROS (respetando cota Z del nivel)
  for (const wall of project.walls) {
    const v1 = verticesMap.get(wall.startVertexId);
    const v2 = verticesMap.get(wall.endVertexId);
    if (!v1 || !v2) continue;
    const zLevel = getLevelElevation(wall.levelId);

    // En DXF, el eje Y estándar es hacia arriba (invertimos Y para mantener la orientación del plano)
    add(0, 'LINE');
    add(8, 'ARQ_MUROS');
    add(10, v1.x);
    add(20, -v1.y);
    add(30, zLevel);
    add(11, v2.x);
    add(21, -v2.y);
    add(31, zLevel);
  }

  // A2. Exportar Aberturas (Puertas, Ventanas, Vanos) en capa ARQ_ABERTURAS
  for (const op of project.openings || []) {
    const hostWall = wallsMap.get(op.wallId);
    if (!hostWall) continue;
    const v1 = verticesMap.get(hostWall.startVertexId);
    const v2 = verticesMap.get(hostWall.endVertexId);
    if (!v1 || !v2) continue;

    const wallLen = Math.hypot(v2.x - v1.x, v2.y - v1.y);
    if (wallLen < 1e-4) continue;

    const ux = (v2.x - v1.x) / wallLen;
    const uy = (v2.y - v1.y) / wallLen;
    const startM = Math.max(0, Math.min(wallLen, op.distanceAlongWall));
    const endM = Math.max(startM, Math.min(wallLen, startM + op.width));

    const sx = Number((v1.x + ux * startM).toFixed(3));
    const sy = Number((v1.y + uy * startM).toFixed(3));
    const ex = Number((v1.x + ux * endM).toFixed(3));
    const ey = Number((v1.y + uy * endM).toFixed(3));
    const zBase = Number((getLevelElevation(hostWall.levelId) + (op.sill || 0)).toFixed(3));

    add(0, 'LINE');
    add(8, 'ARQ_ABERTURAS');
    add(10, sx);
    add(20, -sy);
    add(30, zBase);
    add(11, ex);
    add(21, -ey);
    add(31, zBase);

    const midX = Number(((sx + ex) / 2).toFixed(3));
    const midY = Number(((sy + ey) / 2).toFixed(3));
    const opTag = op.label || (op.type === 'door' ? 'P' : op.type === 'window' ? 'V' : 'Vano');
    add(0, 'TEXT');
    add(8, 'ARQ_ABERTURAS');
    add(10, midX);
    add(20, -midY + 0.08);
    add(30, zBase);
    add(40, 0.12);
    add(1, `${opTag} ${op.width.toFixed(2)}m`);
  }

  // B. Exportar Ambientes en capa ARQ_AMBIENTES
  for (const space of project.spaces) {
    const poly = resolveSpacePolygon(space, verticesMap);
    if (poly.length < 3) continue;

    const area = calculatePolygonArea(poly);
    const centroid = calculatePolygonCentroid(poly);
    const zLevel = getLevelElevation(space.levelId);

    add(0, 'TEXT');
    add(8, 'ARQ_AMBIENTES');
    add(10, centroid.x);
    add(20, -centroid.y);
    add(30, zLevel);
    add(40, 0.25); // Altura de texto en metros
    add(1, `${space.name}${isSpaceCommon(space) ? ' [COMUN]' : ''} (${area.toFixed(1)} m2)`);
  }

  // B2. Exportar Portales Verticales (Escaleras, Ascensores, Plenos) en capa ARQ_CIRCULACION_VERT
  for (const portal of project.verticalPortals || []) {
    const poly = getVerticalPortalPolygon(portal);
    if (poly.length < 4) continue;

    const targetLevels = (project.levels || []).filter(
      (lvl) => isPortalVisibleOnLevel(portal, lvl.id, project.levels).visible
    );
    const exportLevels = targetLevels.length > 0 ? targetLevels : [{ id: portal.baseLevelId, elevationZ: getLevelElevation(portal.baseLevelId) }];

    const addLocalLine = (x1: number, y1: number, x2: number, y2: number, z: number) => {
      const p1 = portalLocalToWorld(portal, { x: x1, y: y1 });
      const p2 = portalLocalToWorld(portal, { x: x2, y: y2 });
      add(0, 'LINE');
      add(8, 'ARQ_CIRCULACION_VERT');
      add(10, p1.x);
      add(20, -p1.y);
      add(30, z);
      add(11, p2.x);
      add(21, -p2.y);
      add(31, z);
    };

    for (const lvl of exportLevels) {
      const zLevel = lvl.elevationZ ?? 0;

      // Contorno rectangular rotado
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        add(0, 'LINE');
        add(8, 'ARQ_CIRCULACION_VERT');
        add(10, a.x);
        add(20, -a.y);
        add(30, zLevel);
        add(11, b.x);
        add(21, -b.y);
        add(31, zLevel);
      }

      if (portal.type === 'stairs') {
        const geom = computeStairsRenderGeometry(portal);
        for (const t of geom.treads) {
          addLocalLine(t.x1, t.y1, t.x2, t.y2, zLevel);
        }
        if (geom.dividerLine) {
          addLocalLine(geom.dividerLine.x1, geom.dividerLine.y1, geom.dividerLine.x2, geom.dividerLine.y2, zLevel);
        }
      } else if (portal.type === 'elevator') {
        const geom = computeElevatorRenderGeometry(portal);
        for (const d of geom.crossDiagonals) {
          addLocalLine(d.x1, d.y1, d.x2, d.y2, zLevel);
        }
        for (const jamb of geom.doorJambs) {
          addLocalLine(jamb.x1, jamb.y1, jamb.x2, jamb.y2, zLevel);
        }
        for (const leaf of geom.doorLeaves) {
          addLocalLine(leaf.x1, leaf.y1, leaf.x2, leaf.y2, zLevel);
        }
        for (const arrow of geom.doorArrows) {
          addLocalLine(arrow.x1, arrow.y1, arrow.x2, arrow.y2, zLevel);
        }
        if (geom.doorSwingArc && geom.doorSwingArc.sampledPoints.length >= 2) {
          for (let i = 0; i < geom.doorSwingArc.sampledPoints.length - 1; i++) {
            const pA = geom.doorSwingArc.sampledPoints[i];
            const pB = geom.doorSwingArc.sampledPoints[i + 1];
            addLocalLine(pA.x, pA.y, pB.x, pB.y, zLevel);
          }
        }
      } else {
        const hw = portal.width / 2;
        const hl = portal.length / 2;
        addLocalLine(-hw, -hl, hw, hl, zLevel);
        addLocalLine(hw, -hl, -hw, hl, zLevel);
      }

      add(0, 'TEXT');
      add(8, 'ARQ_CIRCULACION_VERT');
      add(10, portal.x);
      add(20, -portal.y);
      add(30, zLevel);
      add(40, 0.16);
      add(1, `${portal.name} (${portal.width.toFixed(2)}x${portal.length.toFixed(2)}m)`);
    }
  }

  // C. Exportar Bocas Eléctricas en capa ELEC_BOCAS
  for (const el of project.electricalElements) {
    if (el.isPanel) continue;
    const sym = getSymbolById(el.symbolId);
    const label = el.label || sym?.label || 'Boca';
    const zWorld = Number((getLevelElevation(el.levelId) + el.heightZ).toFixed(3));

    // Círculo representativo
    add(0, 'CIRCLE');
    add(8, 'ELEC_BOCAS');
    add(10, el.x);
    add(20, -el.y);
    add(30, zWorld);
    add(40, 0.12); // Radio en metros

    // Rótulo con altura
    add(0, 'TEXT');
    add(8, 'ELEC_BOCAS');
    add(10, el.x + 0.15);
    add(20, -el.y + 0.15);
    add(30, zWorld);
    add(40, 0.15);
    add(1, `${label} (h=${el.heightZ.toFixed(2)}m)`);
  }

  // C2. Exportar Tableros en capa ELEC_TABLEROS
  for (const p of project.panels || []) {
    if (p.isPlaced === false) continue;
    const zWorld = Number((getLevelElevation(p.levelId) + p.heightZ).toFixed(3));
    add(0, 'CIRCLE');
    add(8, 'ELEC_TABLEROS');
    add(10, p.x);
    add(20, -p.y);
    add(30, zWorld);
    add(40, 0.20); // Radio representativo para tablero

    add(0, 'TEXT');
    add(8, 'ELEC_TABLEROS');
    add(10, p.x + 0.25);
    add(20, -p.y + 0.25);
    add(30, zWorld);
    add(40, 0.18);
    add(1, `${p.name} (h=${p.heightZ.toFixed(2)}m)`);
  }

  // D. Exportar Cañerías en capa ELEC_CANERIAS (respetando waypoints intermedios y cota Z de nivel)
  for (const conduit of project.conduits) {
    const el1 = nodesMap.get(conduit.fromElementId);
    const el2 = nodesMap.get(conduit.toElementId);
    if (!el1 || !el2) continue;

    const z1 = Number((getLevelElevation(el1.levelId) + el1.heightZ).toFixed(3));
    const z2 = Number((getLevelElevation(el2.levelId) + el2.heightZ).toFixed(3));
    const zMid = Number(((z1 + z2) / 2).toFixed(3));

    const routePts: Array<{ x: number; y: number; z: number }> = [
      { x: el1.x, y: el1.y, z: z1 },
      ...(conduit.waypoints || []).map((wp) => ({ x: wp.x, y: wp.y, z: zMid })),
      { x: el2.x, y: el2.y, z: z2 }
    ];

    for (let i = 0; i < routePts.length - 1; i++) {
      const a = routePts[i];
      const b = routePts[i + 1];
      add(0, 'LINE');
      add(8, 'ELEC_CANERIAS');
      add(10, a.x);
      add(20, -a.y);
      add(30, a.z);
      add(11, b.x);
      add(21, -b.y);
      add(31, b.z);
    }

    // Texto de diámetro en el segmento central
    const midIdx = Math.floor((routePts.length - 1) / 2);
    const midX = (routePts[midIdx].x + routePts[midIdx + 1].x) / 2;
    const midY = (routePts[midIdx].y + routePts[midIdx + 1].y) / 2;
    const circLabel = conduit.circuitId
      ? project.circuits.find((c) => c.id === conduit.circuitId)?.name.split(' ')[0] || ''
      : '';

    add(0, 'TEXT');
    add(8, 'ELEC_CANERIAS');
    add(10, midX);
    add(20, -midY + 0.10);
    add(30, zMid);
    add(40, 0.12);
    add(1, `${circLabel ? `${circLabel} - ` : ''}D${conduit.diameterMM}mm`);
  }

  // F. Exportar Cotas Métricas Libres en capa COTAS_METRICAS
  for (const dim of project.dimensions || []) {
    const zLevel = getLevelElevation(dim.levelId);
    add(0, 'LINE');
    add(8, 'COTAS_METRICAS');
    add(10, dim.p1.x);
    add(20, -dim.p1.y);
    add(30, zLevel);
    add(11, dim.p2.x);
    add(21, -dim.p2.y);
    add(31, zLevel);

    const dist = Math.hypot(dim.p2.x - dim.p1.x, dim.p2.y - dim.p1.y);
    const midX = (dim.p1.x + dim.p2.x) / 2;
    const midY = (dim.p1.y + dim.p2.y) / 2;

    add(0, 'TEXT');
    add(8, 'COTAS_METRICAS');
    add(10, midX);
    add(20, -midY + 0.15);
    add(30, zLevel);
    add(40, 0.15);
    add(1, dim.label || `${dist.toFixed(2)} m`);
  }

  add(0, 'ENDSEC');
  add(0, 'EOF');

  return lines.join('\n');
}

export function downloadProjectDxf(project: BuildingProject): void {
  const dxfStr = exportProjectToDxf(project);
  const blob = new Blob([dxfStr], { type: 'application/dxf;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const sanitizedName = (project.meta.name || 'plano')
    .toLowerCase()
    .replace(/[^a-z0-9]/gi, '_')
    .slice(0, 30);

  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizedName}_${new Date().toISOString().slice(0, 10)}.dxf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
