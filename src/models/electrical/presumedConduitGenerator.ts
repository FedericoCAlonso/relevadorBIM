/**
 * ═══════════════════════════════════════════════════════════════════════════
 * MODELO: presumedConduitGenerator.ts
 * Responsabilidad Única (SRP):
 * Generación y recálculo de canalizaciones presuntas (tentativas / estimadas)
 * para cotización rápida o documentación de hipótesis de relevamiento en campo.
 *
 * Principios:
 * - Función pura sin efectos colaterales ni dependencias de React/Zustand.
 * - Respeta intactos los tramos verificados existentes ('verified').
 * - Opera tanto en proyectos con arquitectura completa como en modo PDF-first
 *   sin muros dibujados.
 * - Agrupa por circuito (o bocas sin asignar) y construye un árbol de conexión
 *   de mínima distancia ortogonal ponderada desde el tablero hacia las bocas.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { BuildingProject } from '../architecture/BuildingProject';
import type {
  Circuit,
  Conduit,
  ConduitMaterial,
  ConduitRoutingMode,
  ConduitRoutingPlane,
  ConduitVerificationStatus,
  ConductorLine,
  ElectricalElement,
  Panel
} from './ElectricalModel';

type RoutableElectricalNode = ElectricalElement | Panel;
import {
  AEA_CONDUCTOR_COLORS,
  isConduitPresumed
} from './electricalStandards';
import { resolveDefaultRoutingPlane } from './conduitRouting';
import { deriveConduitConductors } from './electricalConductorDerivation';
import { DEFAULT_CONDUIT_DIAMETER_MM, DEFAULT_CONDUIT_MATERIAL } from '../../config';

export interface GeneratePresumedConduitsParams {
  project: BuildingProject;
  levelId?: string;
  circuitId?: string;
  /** Subconjunto explícito de bocas a conectar (ej. selección múltiple en lote). */
  targetElementIds?: ReadonlyArray<string>;
  /** Estado de certeza aplicado a los tramos generados (default: 'presumed'). */
  verificationStatus?: ConduitVerificationStatus;
  /** Si debe incluir el tablero distribuidor del circuito como nodo raíz (default: true). */
  connectToPanel?: boolean;
  defaultMaterial?: ConduitMaterial;
  defaultDiameterMM?: number;
  defaultRoutingMode?: ConduitRoutingMode;
  defaultRoutingPlane?: ConduitRoutingPlane;
  idPrefix?: string;
}

export interface PresumedConduitGenerationResult {
  newConduits: Conduit[];
  /** Tramos ya existentes del circuito que recibieron conductores de retorno propagados. */
  updatedExistingConduits: Conduit[];
  connectedNodeIds: string[];
  skippedAlreadyConnectedCount: number;
  propagatedReturnsCount: number;
}

const SAME_SPACE_WEIGHT_FACTOR = 0.75;
const CEILING_TO_SWITCH_BONUS_FACTOR = 0.72;
const SHARED_RETURN_REF_BONUS_FACTOR = 0.45;
const CROSS_SPACE_PENALTY_M = 0.8;

function isSwitchSymbol(symbolId?: string): boolean {
  if (!symbolId) return false;
  return symbolId.includes('interruptor') || symbolId.includes('llave');
}

function isCombinationSwitchSymbol(symbolId?: string): boolean {
  if (!symbolId) return false;
  return symbolId.includes('combinacion');
}

function isCeilingLightSymbol(symbolId?: string): boolean {
  if (!symbolId) return false;
  return symbolId.includes('techo') || symbolId.includes('ventilador');
}

/**
 * Parsea la referencia de efecto / retorno de una boca o llave (ej: "a", "a, b", "a/b")
 * devolviendo los códigos normalizados en minúscula sin duplicados.
 */
export function parseReturnRefs(returnRef?: string): string[] {
  if (!returnRef) return [];
  const tokens = returnRef
    .split(/[,;/+\s]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set(tokens));
}

function shareReturnRef(a: RoutableElectricalNode, b: RoutableElectricalNode): boolean {
  const aRef = 'returnRef' in a ? parseReturnRefs((a as ElectricalElement).returnRef) : [];
  const bRef = 'returnRef' in b ? parseReturnRefs((b as ElectricalElement).returnRef) : [];
  if (aRef.length === 0 || bRef.length === 0) return false;
  return aRef.some((ref) => bRef.includes(ref));
}

function isValidTargetElement(el: ElectricalElement, levelId: string): boolean {
  if (el.levelId !== levelId) return false;
  if (el.isTerminalReference || el.symbolId === 'sym-terminal-referencia') return false;
  if (el.isPanel) return false;
  return true;
}

function computeEdgeWeight(
  a: RoutableElectricalNode,
  b: RoutableElectricalNode,
  panelIds: ReadonlySet<string>
): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  const dz = Math.abs((a.heightZ ?? 1.2) - (b.heightZ ?? 1.2));
  let dist = dx + dy + dz * 0.5;

  const sameSpace =
    Boolean(a.spaceId) &&
    Boolean(b.spaceId) &&
    a.spaceId !== 'espacio-principal' &&
    a.spaceId === b.spaceId;

  if (sameSpace) {
    dist *= SAME_SPACE_WEIGHT_FACTOR;
  } else if (!panelIds.has(a.id) && !panelIds.has(b.id)) {
    dist += CROSS_SPACE_PENALTY_M;
  }

  const aSym = 'symbolId' in a ? (a as ElectricalElement).symbolId : undefined;
  const bSym = 'symbolId' in b ? (b as ElectricalElement).symbolId : undefined;
  const aIsSwitch = isSwitchSymbol(aSym);
  const bIsSwitch = isSwitchSymbol(bSym);

  if (
    sameSpace &&
    ((isCeilingLightSymbol(aSym) && bIsSwitch) ||
      (isCeilingLightSymbol(bSym) && aIsSwitch))
  ) {
    dist *= CEILING_TO_SWITCH_BONUS_FACTOR;
  }

  // Fuerte prioridad para vincular directamente un interruptor de efecto con su luminaria
  // o dos llaves de combinación con el mismo código de efecto (returnRef).
  if (
    (aIsSwitch !== bIsSwitch || (isCombinationSwitchSymbol(aSym) && isCombinationSwitchSymbol(bSym))) &&
    shareReturnRef(a, b)
  ) {
    dist *= SHARED_RETURN_REF_BONUS_FACTOR;
  }

  return dist;
}

function resolveAnchorPanelForGroup(
  circuit: Circuit | undefined,
  levelPanels: ReadonlyArray<Panel>,
  allPanels: ReadonlyArray<Panel>,
  groupNodes: ReadonlyArray<ElectricalElement>
): Panel | null {
  if (circuit?.panelId) {
    const exactInLevel = levelPanels.find((p) => p.id === circuit.panelId);
    if (exactInLevel) return exactInLevel;
  }

  if (levelPanels.length === 1) {
    return levelPanels[0];
  }

  if (levelPanels.length > 1 && groupNodes.length > 0) {
    const cx = groupNodes.reduce((acc, n) => acc + n.x, 0) / groupNodes.length;
    const cy = groupNodes.reduce((acc, n) => acc + n.y, 0) / groupNodes.length;
    let nearest = levelPanels[0];
    let bestDist = Infinity;
    for (const p of levelPanels) {
      const d = Math.abs(p.x - cx) + Math.abs(p.y - cy);
      if (d < bestDist) {
        bestDist = d;
        nearest = p;
      }
    }
    return nearest;
  }

  // Fallback si no hay tablero colocado en el nivel: no conectamos automáticamente a otro piso
  // para no inventar montantes entre losas sin indicación del usuario.
  void allPanels;
  return null;
}

/**
 * Union-Find simple para respetar componentes ya conectados por tramos existentes.
 */
class DisjointSet {
  private parent = new Map<string, string>();

  add(id: string): void {
    if (!this.parent.has(id)) {
      this.parent.set(id, id);
    }
  }

  find(id: string): string {
    this.add(id);
    let root = id;
    while (this.parent.get(root) !== root) {
      root = this.parent.get(root)!;
    }
    let cur = id;
    while (this.parent.get(cur) !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }

  union(a: string, b: string): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    this.parent.set(ra, rb);
    return true;
  }
}

/**
 * Busca el camino más corto de IDs de cañerías entre dos nodos en un grafo de conductos.
 */
function findShortestConduitPath(
  startNodeId: string,
  endNodeId: string,
  adjacency: Map<string, Array<{ nextNodeId: string; conduitId: string }>>
): string[] | null {
  if (startNodeId === endNodeId) return [];
  const visited = new Set<string>([startNodeId]);
  const queue: Array<{ nodeId: string; path: string[] }> = [{ nodeId: startNodeId, path: [] }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbors = adjacency.get(current.nodeId) || [];
    for (const edge of neighbors) {
      if (visited.has(edge.nextNodeId)) continue;
      const nextPath = [...current.path, edge.conduitId];
      if (edge.nextNodeId === endNodeId) {
        return nextPath;
      }
      visited.add(edge.nextNodeId);
      queue.push({ nodeId: edge.nextNodeId, path: nextPath });
    }
  }
  return null;
}

function insertReturnConductorIfMissing(
  conductors: ReadonlyArray<ConductorLine>,
  reference: string,
  sectionMM2: number,
  circuitId: string | undefined
): { nextConductors: ConductorLine[]; added: boolean } {
  const normRef = reference.trim().toLowerCase();
  const alreadyPresent = conductors.some(
    (c) =>
      c.role === 'retorno' &&
      (c.reference || '').trim().toLowerCase() === normRef &&
      (!circuitId || !c.circuitId || c.circuitId === circuitId)
  );
  if (alreadyPresent) {
    return { nextConductors: [...conductors], added: false };
  }

  const next = [...conductors];
  const newReturn: ConductorLine = {
    role: 'retorno',
    sectionMM2,
    color: AEA_CONDUCTOR_COLORS.retorno,
    reference,
    ...(circuitId ? { circuitId } : {})
  };

  // Insertar antes del conductor de protección PE si existe para mantener orden técnico AEA
  const peIndex = next.findIndex((c) => c.role === 'pe');
  if (peIndex >= 0) {
    next.splice(peIndex, 0, newReturn);
  } else {
    next.push(newReturn);
  }
  return { nextConductors: next, added: true };
}

/**
 * Propaga automáticamente los conductores de retorno de efecto (y puentes de combinación)
 * a lo largo de todos los tramos de cañería que conectan cada interruptor con las bocas
 * que comparten el mismo código `returnRef` dentro del mismo circuito.
 */
export function propagateSwitchReturnsOnConduits(params: {
  conduits: ReadonlyArray<Conduit>;
  elements: ReadonlyArray<ElectricalElement>;
  circuits: ReadonlyArray<Circuit>;
  levelId?: string;
  circuitId?: string | null;
}): {
  updatedConduits: Conduit[];
  modifiedConduitIds: Set<string>;
  addedReturnsCount: number;
} {
  const { conduits, elements, circuits, levelId, circuitId } = params;
  const circuitsMap = new Map(circuits.map((c) => [c.id, c]));

  const scopedElements = elements.filter((el) => {
    if (levelId && el.levelId !== levelId) return false;
    if (circuitId && el.circuitId !== circuitId) return false;
    return parseReturnRefs(el.returnRef).length > 0;
  });

  if (scopedElements.length < 2) {
    return {
      updatedConduits: [...conduits],
      modifiedConduitIds: new Set(),
      addedReturnsCount: 0
    };
  }

  const conduitsById = new Map<string, Conduit>(
    conduits.map((c) => [c.id, { ...c, conductors: [...c.conductors] }])
  );
  const modifiedConduitIds = new Set<string>();
  let addedReturnsCount = 0;

  // Agrupar por circuito para propagar retornos solo dentro de la misma red de circuito
  const UNASSIGNED = '__UNASSIGNED__';
  const elementsByCircuit = new Map<string, ElectricalElement[]>();
  for (const el of scopedElements) {
    const key = el.circuitId || UNASSIGNED;
    const list = elementsByCircuit.get(key) || [];
    list.push(el);
    elementsByCircuit.set(key, list);
  }

  for (const [cKey, groupEls] of elementsByCircuit.entries()) {
    const groupCircuitId = cKey === UNASSIGNED ? undefined : cKey;
    const circuit = groupCircuitId ? circuitsMap.get(groupCircuitId) : undefined;
    const wireSec = circuit?.wireSectionBaseMM2 || 1.5;

    // Grafo de adyacencia de cañerías del circuito en el nivel
    const adjacency = new Map<string, Array<{ nextNodeId: string; conduitId: string }>>();
    for (const c of conduitsById.values()) {
      if (levelId && c.fromLevelId !== levelId && c.toLevelId !== levelId) continue;
      if (groupCircuitId) {
        const carriesCircuit =
          c.circuitId === groupCircuitId || Boolean(c.circuitIds?.includes(groupCircuitId));
        if (!carriesCircuit) continue;
      }
      const fromList = adjacency.get(c.fromElementId) || [];
      fromList.push({ nextNodeId: c.toElementId, conduitId: c.id });
      adjacency.set(c.fromElementId, fromList);

      const toList = adjacency.get(c.toElementId) || [];
      toList.push({ nextNodeId: c.fromElementId, conduitId: c.id });
      adjacency.set(c.toElementId, toList);
    }

    const switches = groupEls.filter((el) => isSwitchSymbol(el.symbolId));
    const loads = groupEls.filter((el) => !isSwitchSymbol(el.symbolId));

    // 1. Propagación llave de efecto -> luminaria/carga con el mismo código returnRef
    for (const sw of switches) {
      const swRefs = parseReturnRefs(sw.returnRef);
      for (const load of loads) {
        const loadRefs = parseReturnRefs(load.returnRef);
        const sharedRefs = swRefs.filter((r) => loadRefs.includes(r));
        if (sharedRefs.length === 0) continue;

        const path = findShortestConduitPath(sw.id, load.id, adjacency);
        if (!path || path.length === 0) continue;

        for (const conduitId of path) {
          const cond = conduitsById.get(conduitId);
          if (!cond) continue;
          for (const ref of sharedRefs) {
            const { nextConductors, added } = insertReturnConductorIfMissing(
              cond.conductors,
              ref,
              wireSec,
              groupCircuitId
            );
            if (added) {
              cond.conductors = nextConductors;
              modifiedConduitIds.add(conduitId);
              addedReturnsCount += 1;
            }
          }
        }
      }
    }

    // 2. Propagación de puentes entre pares de llaves de combinación con el mismo código returnRef
    const comboSwitches = switches.filter((sw) => isCombinationSwitchSymbol(sw.symbolId));
    for (let i = 0; i < comboSwitches.length; i++) {
      for (let j = i + 1; j < comboSwitches.length; j++) {
        const swA = comboSwitches[i];
        const swB = comboSwitches[j];
        const refsA = parseReturnRefs(swA.returnRef);
        const refsB = parseReturnRefs(swB.returnRef);
        const sharedRefs = refsA.filter((r) => refsB.includes(r));
        if (sharedRefs.length === 0) continue;

        const path = findShortestConduitPath(swA.id, swB.id, adjacency);
        if (!path || path.length === 0) continue;

        for (const conduitId of path) {
          const cond = conduitsById.get(conduitId);
          if (!cond) continue;
          for (const ref of sharedRefs) {
            for (const travelerRef of [`${ref}1`, `${ref}2`]) {
              const { nextConductors, added } = insertReturnConductorIfMissing(
                cond.conductors,
                travelerRef,
                wireSec,
                groupCircuitId
              );
              if (added) {
                cond.conductors = nextConductors;
                modifiedConduitIds.add(conduitId);
                addedReturnsCount += 1;
              }
            }
          }
        }
      }
    }
  }

  return {
    updatedConduits: conduits.map((c) => conduitsById.get(c.id) ?? c),
    modifiedConduitIds,
    addedReturnsCount
  };
}

/**
 * Genera canalizaciones presuntas (o verificadas si se indica) para conectar las bocas
 * desconectadas del nivel (o de un circuito / subconjunto seleccionado), respetando
 * todos los tramos existentes y propagando retornos de efecto entre llaves y luminarias.
 */
export function generatePresumedConduits(
  params: GeneratePresumedConduitsParams
): PresumedConduitGenerationResult {
  const {
    project,
    levelId = project.activeLevelId,
    circuitId,
    targetElementIds,
    verificationStatus = 'presumed',
    connectToPanel = true,
    defaultMaterial = DEFAULT_CONDUIT_MATERIAL,
    defaultDiameterMM = DEFAULT_CONDUIT_DIAMETER_MM,
    defaultRoutingMode = 'orthogonal',
    defaultRoutingPlane = 'ceiling_slab',
    idPrefix = `cond-pres-${Date.now().toString(36)}`
  } = params;

  const targetIdSet = targetElementIds ? new Set(targetElementIds) : null;

  const levelElements = project.electricalElements.filter((el) => {
    if (!isValidTargetElement(el, levelId)) return false;
    if (circuitId && el.circuitId !== circuitId) return false;
    if (targetIdSet && !targetIdSet.has(el.id)) return false;
    return true;
  });

  if (levelElements.length === 0) {
    return {
      newConduits: [],
      updatedExistingConduits: [],
      connectedNodeIds: [],
      skippedAlreadyConnectedCount: 0,
      propagatedReturnsCount: 0
    };
  }

  const levelPanels = (project.panels || []).filter(
    (p) => p.levelId === levelId && p.isPlaced !== false
  );
  const panelIds = new Set(levelPanels.map((p) => p.id));

  // Agrupar bocas por circuito (manteniendo también las bocas sin circuito asignado)
  const UNASSIGNED_KEY = '__UNASSIGNED__';
  const groups = new Map<string, ElectricalElement[]>();
  for (const el of levelElements) {
    const key = el.circuitId || UNASSIGNED_KEY;
    const list = groups.get(key) || [];
    list.push(el);
    groups.set(key, list);
  }

  const circuitsMap = new Map((project.circuits || []).map((c) => [c.id, c]));

  // Registrar pares ya conectados en el nivel para evitar duplicar tramos
  const existingEdgeKeys = new Set<string>();
  const existingAdj = new DisjointSet();
  for (const c of project.conduits) {
    if (c.fromLevelId !== levelId && c.toLevelId !== levelId) continue;
    const edgeKey =
      c.fromElementId < c.toElementId
        ? `${c.fromElementId}::${c.toElementId}`
        : `${c.toElementId}::${c.fromElementId}`;
    existingEdgeKeys.add(edgeKey);
    existingAdj.union(c.fromElementId, c.toElementId);
  }

  const rawNewConduits: Conduit[] = [];
  const connectedNodeIds = new Set<string>();
  let skippedAlreadyConnectedCount = 0;
  let seqIndex = 0;

  for (const [groupKey, groupElements] of groups.entries()) {
    const resolvedCircuitId = groupKey === UNASSIGNED_KEY ? null : groupKey;
    const circuit = resolvedCircuitId ? circuitsMap.get(resolvedCircuitId) : undefined;
    const anchorPanel = connectToPanel
      ? resolveAnchorPanelForGroup(
          circuit,
          levelPanels,
          project.panels || [],
          groupElements
        )
      : null;

    const nodes: RoutableElectricalNode[] = anchorPanel
      ? [anchorPanel, ...groupElements]
      : [...groupElements];

    if (nodes.length < 2) continue;

    // Construimos un Union-Find local para el grupo precargado con los tramos existentes entre nodos del grupo
    const groupSet = new DisjointSet();
    const groupNodeIds = new Set(nodes.map((n) => n.id));
    for (const n of nodes) groupSet.add(n.id);

    for (const c of project.conduits) {
      if (groupNodeIds.has(c.fromElementId) && groupNodeIds.has(c.toElementId)) {
        const sameCircuit =
          !resolvedCircuitId ||
          c.circuitId === resolvedCircuitId ||
          Boolean(c.circuitIds?.includes(resolvedCircuitId));
        if (sameCircuit) {
          groupSet.union(c.fromElementId, c.toElementId);
        }
      }
    }

    // Evaluar todas las aristas candidatas y aplicar Kruskal sobre componentes desconectados
    const candidateEdges: Array<{
      from: RoutableElectricalNode;
      to: RoutableElectricalNode;
      weight: number;
    }> = [];

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        if (groupSet.find(a.id) === groupSet.find(b.id)) continue;
        const edgeKey = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`;
        if (existingEdgeKeys.has(edgeKey)) continue;

        candidateEdges.push({
          from: a,
          to: b,
          weight: computeEdgeWeight(a, b, panelIds)
        });
      }
    }

    candidateEdges.sort((e1, e2) => e1.weight - e2.weight);

    const initialComponents = new Set(nodes.map((n) => groupSet.find(n.id))).size;
    if (initialComponents <= 1) {
      skippedAlreadyConnectedCount += groupElements.length;
      continue;
    }

    const wireSec = circuit?.wireSectionBaseMM2 || 2.5;

    for (const edge of candidateEdges) {
      if (!groupSet.union(edge.from.id, edge.to.id)) continue;

      const edgeKey =
        edge.from.id < edge.to.id
          ? `${edge.from.id}::${edge.to.id}`
          : `${edge.to.id}::${edge.from.id}`;
      existingEdgeKeys.add(edgeKey);

      seqIndex += 1;
      const routingPlane = resolveDefaultRoutingPlane(
        edge.from,
        edge.to,
        defaultRoutingPlane
      );

      const baseConduit: Conduit = {
        id: `${idPrefix}-${seqIndex}`,
        circuitId: resolvedCircuitId,
        circuitIds: resolvedCircuitId ? [resolvedCircuitId] : [],
        fromElementId: edge.from.id,
        toElementId: edge.to.id,
        fromLevelId: levelId,
        toLevelId: levelId,
        diameterMM: defaultDiameterMM,
        material: defaultMaterial,
        isVerticalRiser: false,
        routingMode: defaultRoutingMode,
        routingPlane,
        verificationStatus,
        conductors: []
      };

      const derivedConductors = deriveConduitConductors({
        conduit: baseConduit,
        circuits: project.circuits || [],
        fromElement: edge.from,
        toElement: edge.to
      });

      const conductors =
        derivedConductors.length > 0
          ? derivedConductors
          : [
              { role: 'fase' as const, sectionMM2: wireSec, color: AEA_CONDUCTOR_COLORS.fase },
              { role: 'neutro' as const, sectionMM2: wireSec, color: AEA_CONDUCTOR_COLORS.neutro },
              { role: 'pe' as const, sectionMM2: wireSec, color: AEA_CONDUCTOR_COLORS.pe }
            ];

      rawNewConduits.push({
        ...baseConduit,
        conductors
      });

      connectedNodeIds.add(edge.from.id);
      connectedNodeIds.add(edge.to.id);
    }
  }

  // Propagar retornos de efecto (returnRef) a lo largo de la red de cañerías del circuito
  const combinedConduits = [...project.conduits, ...rawNewConduits];
  const propagated = propagateSwitchReturnsOnConduits({
    conduits: combinedConduits,
    elements: project.electricalElements,
    circuits: project.circuits || [],
    levelId,
    circuitId
  });

  const existingCount = project.conduits.length;
  const updatedExistingConduits = propagated.updatedConduits
    .slice(0, existingCount)
    .filter((c) => propagated.modifiedConduitIds.has(c.id));
  const newConduits = propagated.updatedConduits.slice(existingCount);

  return {
    newConduits,
    updatedExistingConduits,
    connectedNodeIds: Array.from(connectedNodeIds),
    skippedAlreadyConnectedCount,
    propagatedReturnsCount: propagated.addedReturnsCount
  };
}

/**
 * Recalcula únicamente las canalizaciones presuntas del alcance indicado (nivel y circuito opcional),
 * preservando intactos todos los tramos verificados y los tramos de otros niveles/circuitos.
 */
export function recalculatePresumedConduits(
  params: GeneratePresumedConduitsParams
): {
  keptConduits: Conduit[];
  generatedConduits: Conduit[];
  allConduits: Conduit[];
} {
  const levelId = params.levelId ?? params.project.activeLevelId;
  const { circuitId } = params;

  const keptConduits = params.project.conduits.filter((c) => {
    if (!isConduitPresumed(c)) return true;
    const inLevel = c.fromLevelId === levelId || c.toLevelId === levelId;
    if (!inLevel) return true;
    if (circuitId) {
      const matchesCircuit =
        c.circuitId === circuitId || Boolean(c.circuitIds?.includes(circuitId));
      return !matchesCircuit;
    }
    return false;
  });

  const projectWithoutTargetPresumed: BuildingProject = {
    ...params.project,
    conduits: keptConduits
  };

  const { newConduits } = generatePresumedConduits({
    ...params,
    project: projectWithoutTargetPresumed,
    levelId
  });

  return {
    keptConduits,
    generatedConduits: newConduits,
    allConduits: [...keptConduits, ...newConduits]
  };
}
