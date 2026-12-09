/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIEWMODEL: useSurveyViewModel.ts
 * Orquestador de Relevamiento Móvil Optimizado para la Zona del Pulgar.
 * Maneja giros relativos (Derecha +90°, Izquierda -90°, Recto 0°) respecto
 * al muro anterior y encadenamiento continuo de anclajes.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useCallback, useMemo, useRef } from 'react';
import { useProjectStore } from './useProjectStore';
import { getWallAngleDeg, type WallJustification } from '../models/architecture/Wall';
import type { OpeningType, OpeningSwing } from '../models/architecture/Opening';
import {
  DEFAULT_CONDUIT_MATERIAL,
  DEFAULT_CONDUIT_DIAMETER_MM,
  AEA_CONDUCTOR_COLORS
} from '../models/electrical/electricalStandards';
import {
  getSpatialNodeCircuitId,
  type Conduit,
  type ConduitWaypoint,
  type ElectricalElement
} from '../models/electrical/ElectricalModel';
import { deriveConduitConductors } from '../models/electrical/electricalConductorDerivation';
import { resolveDefaultRoutingPlane } from '../models/electrical/conduitRouting';
import {
  getSpaceAnchorPresets,
  type SpaceAnchorPreset
} from '../models/architecture/SpaceMoveEngine';
import { ARCHITECTURAL_WALL_CONFIG } from '../config/architecturalConfig';
import { useElectricalSequenceStore } from './useElectricalViewModel';

export type RelativeTurnType = 'right' | 'left' | 'straight' | 'custom';

export function useSurveyViewModel() {
  const [relativeTurn, setRelativeTurn] = useState<RelativeTurnType>('right'); // Por defecto derecha (horario)
  const [customAngleDeg, setCustomAngleDeg] = useState<number>(45);
  const [currentDistanceInput, setCurrentDistanceInput] = useState<string>('3.50');
  const [wallJustification, setWallJustification] = useState<WallJustification>('interior'); // Por defecto cara interior (luz libre)
  const [wallThickness, setWallThickness] = useState<number>(ARCHITECTURAL_WALL_CONFIG.DEFAULT_THICKNESS_M);
  const [measurementOrigin, setMeasurementOrigin] = useState<'visible_face' | 'axis'>('visible_face');

  // Herramientas adicionales
  const [selectedSymbolId, setSelectedSymbolId] = useState<string | null>(null);
  const [isConnectingConduit, setIsConnectingConduit] = useState(false);
  const [pendingConduitStartId, setPendingConduitStartId] = useState<string | null>(null);
  const [pendingConduitWaypoints, setPendingConduitWaypoints] = useState<ConduitWaypoint[]>([]);
  const [editingConduitRouteId, setEditingConduitRouteId] = useState<string | null>(null);
  const [targetConduitIdToRedesign, setTargetConduitIdToRedesign] = useState<string | null>(null);

  // Modales contextuales para empalmes y aberturas
  const [showTeeModal, setShowTeeModal] = useState(false);
  const [showOpeningModal, setShowOpeningModal] = useState(false);

  const {
    project,
    activeAnchorVertexId,
    setActiveAnchorVertexId,
    setSelectedEntity,
    addWallFromAnchor,
    addBranchWallFromOffset,
    addOpeningReferenced,
    addElectricalElement,
    addConduit,
    updateConduit,
    updateSpace,
    moveSpace,
    addDimensionLine,
    setShowDimensions
  } = useProjectStore();

  const addConduitWaypoint = useCallback(
    (point: { x: number; y: number }) => {
      const pt = { x: Number(point.x.toFixed(3)), y: Number(point.y.toFixed(3)) };
      if (editingConduitRouteId) {
        const cond = project.conduits.find((c) => c.id === editingConduitRouteId);
        if (cond) {
          const nextWp = [...(cond.waypoints || []), pt];
          updateConduit(editingConduitRouteId, { waypoints: nextWp });
        }
        return;
      }
      setPendingConduitWaypoints((prev) => [...prev, pt]);
    },
    [editingConduitRouteId, project.conduits, updateConduit]
  );

  const undoLastConduitWaypoint = useCallback(() => {
    setPendingConduitWaypoints((prev) => prev.slice(0, -1));
  }, []);

  const clearConduitWaypoints = useCallback(() => {
    setPendingConduitWaypoints([]);
  }, []);

  const startEditingConduitRoute = useCallback((conduitId: string) => {
    const cond = project.conduits.find((c) => c.id === conduitId);
    if (!cond) return;
    if (cond.routingMode === 'schematic_arc') {
      updateConduit(conduitId, { routingMode: 'orthogonal' });
    }
    setEditingConduitRouteId(conduitId);
    setSelectedEntity({ type: 'conduit', id: conduitId });
  }, [project.conduits, updateConduit, setSelectedEntity]);

  const finishEditingConduitRoute = useCallback(() => {
    setEditingConduitRouteId(null);
  }, []);

  const startRedesigningConduitRoute = useCallback((conduitId: string) => {
    const cond = project.conduits.find((c) => c.id === conduitId);
    if (!cond) return;
    setTargetConduitIdToRedesign(conduitId);
    setEditingConduitRouteId(null);
    setIsConnectingConduit(true);
    setPendingConduitStartId(cond.fromElementId);
    setPendingConduitWaypoints([]);
    const seqStore = useElectricalSequenceStore.getState();
    if (cond.routingMode) seqStore.setSequenceRoutingMode(cond.routingMode);
    if (cond.routingPlane) seqStore.setSequenceRoutingPlane(cond.routingPlane);
    setSelectedEntity({ type: 'conduit', id: conduitId });
  }, [project.conduits, setSelectedEntity]);

  const undoEditingConduitWaypoint = useCallback(() => {
    if (!editingConduitRouteId) return;
    const cond = project.conduits.find((c) => c.id === editingConduitRouteId);
    if (cond && cond.waypoints && cond.waypoints.length > 0) {
      updateConduit(editingConduitRouteId, {
        waypoints: cond.waypoints.slice(0, -1)
      });
    }
  }, [editingConduitRouteId, project.conduits, updateConduit]);

  const updateConduitWaypoint = useCallback(
    (conduitId: string, index: number, patch: Partial<ConduitWaypoint>) => {
      const cond = project.conduits.find((c) => c.id === conduitId);
      if (!cond || !cond.waypoints) return;
      const nextWp = [...cond.waypoints];
      if (index >= 0 && index < nextWp.length) {
        nextWp[index] = {
          ...nextWp[index],
          ...patch,
          ...(patch.x !== undefined ? { x: Number(patch.x.toFixed(3)) } : {}),
          ...(patch.y !== undefined ? { y: Number(patch.y.toFixed(3)) } : {})
        };
        updateConduit(conduitId, { waypoints: nextWp });
      }
    },
    [project.conduits, updateConduit]
  );

  const removeConduitWaypoint = useCallback((conduitId: string, index: number) => {
    const cond = project.conduits.find((c) => c.id === conduitId);
    if (!cond || !cond.waypoints) return;
    const nextWp = cond.waypoints.filter((_, i) => i !== index);
    updateConduit(conduitId, { waypoints: nextWp.length > 0 ? nextWp : undefined });
  }, [project.conduits, updateConduit]);

  const verticesMap = useMemo(() => {
    return new Map(project.vertices.map((v) => [v.id, v]));
  }, [project.vertices]);

  /**
   * Determina el ángulo absoluto (en grados 0-360) de la siguiente pared
   * calculando el giro relativo respecto al muro anterior que llega al anclaje.
   */
  const effectiveAngleDeg = useMemo(() => {
    // 1. Si no hay anclaje o no hay muros, arrancar en dirección Este (0°)
    if (!activeAnchorVertexId || project.walls.length === 0) {
      return 0;
    }

    // 2. Buscar el muro que termina o conecta en este vértice de anclaje
    const incomingWall = project.walls.find((w) => w.endVertexId === activeAnchorVertexId);
    let baseAngle = 0;

    if (incomingWall) {
      baseAngle = getWallAngleDeg(incomingWall, verticesMap);
    } else {
      // Si no es un extremo final, buscar si es el vértice de inicio
      const outgoingWall = project.walls.find((w) => w.startVertexId === activeAnchorVertexId);
      if (outgoingWall) {
        baseAngle = getWallAngleDeg(outgoingWall, verticesMap);
      }
    }

    // 3. Aplicar el giro relativo
    // En coordenadas de pantalla: girar a la derecha (horario) suma 90°, girar a la izquierda resta 90°
    let turn = 0;
    if (relativeTurn === 'right') turn = 90;
    else if (relativeTurn === 'left') turn = -90;
    else if (relativeTurn === 'straight') turn = 0;
    else if (relativeTurn === 'custom') turn = customAngleDeg;

    let targetAngle = (baseAngle + turn) % 360;
    if (targetAngle < 0) targetAngle += 360;

    return targetAngle;
  }, [activeAnchorVertexId, project.walls, verticesMap, relativeTurn, customAngleDeg]);

  /**
   * Agrega la pared usando la distancia del láser y el ángulo relativo calculado.
   */
  const commitWall = useCallback(
    (customDist?: number) => {
      const dist = customDist !== undefined ? customDist : parseFloat(currentDistanceInput);
      if (isNaN(dist) || dist <= 0) return null;

      let startVertexId = activeAnchorVertexId || undefined;
      let startCoord = undefined;

      // Si es el primer trazo del nivel activo, plantar el inicio en el centro del lienzo
      const hasWallsInActiveLevel = project.walls.some(
        (w) => w.levelId === project.activeLevelId
      );
      if (!hasWallsInActiveLevel && !startVertexId) {
        startCoord = { x: 2.0, y: 2.0 };
      }

      const result = addWallFromAnchor({
        startVertexId,
        startCoord,
        lengthM: dist,
        angleDeg: effectiveAngleDeg,
        thickness: wallThickness,
        justification: wallJustification,
        referenceOrigin: wallJustification,
        measurementReference: wallJustification
      });

      // El store ya coloca automáticamente el extremo final como activeAnchorVertexId
      return result;
    },
    [activeAnchorVertexId, currentDistanceInput, effectiveAngleDeg, project.walls, project.activeLevelId, addWallFromAnchor, wallThickness, wallJustification]
  );

  /**
   * Empalme en T referenciado desde una esquina del muro seleccionado.
   */
  const commitBranchWall = useCallback(
    (params: {
      hostWallId: string;
      referenceVertexId: string;
      offsetM: number;
      branchLengthM: number;
      side: 'left' | 'right';
    }) => {
      return addBranchWallFromOffset({
        ...params,
        thickness: wallThickness,
        justification: wallJustification
      });
    },
    [addBranchWallFromOffset, wallThickness, wallJustification]
  );

  /**
   * Inserción de abertura referenciada a una esquina de la pared.
   */
  const commitReferencedOpening = useCallback(
    (params: {
      hostWallId: string;
      referenceVertexId: string;
      offsetToJambM: number;
      widthM: number;
      type: OpeningType;
      swing?: OpeningSwing;
    }) => {
      return addOpeningReferenced(params);
    },
    [addOpeningReferenced]
  );

  // ─── ESTADO DE ACOTACIÓN MÉTRICA LIBRE ───
  const [isAddingDimension, setIsAddingDimension] = useState(false);
  const [dimensionP1, setDimensionP1] = useState<{ x: number; y: number } | null>(null);

  const cancelConduitConnection = useCallback(() => {
    setIsConnectingConduit(false);
    setPendingConduitStartId(null);
    setPendingConduitWaypoints([]);
  }, []);

  const startAddingDimension = useCallback(() => {
    setIsAddingDimension(true);
    setDimensionP1(null);
    setShowDimensions(true);
    setIsConnectingConduit(false);
    setPendingConduitStartId(null);
    setPendingConduitWaypoints([]);
    setSelectedSymbolId(null);
  }, [setShowDimensions]);

  const cancelAddingDimension = useCallback(() => {
    setIsAddingDimension(false);
    setDimensionP1(null);
  }, []);

  const handleDimensionCanvasClick = useCallback(
    (worldX: number, worldY: number) => {
      if (!isAddingDimension) return;

      if (!dimensionP1) {
        setDimensionP1({ x: worldX, y: worldY });
      } else {
        const dist = Math.hypot(worldX - dimensionP1.x, worldY - dimensionP1.y);
        if (dist >= 0.05) {
          const newDimId = `dim-${Date.now()}`;
          addDimensionLine({
            id: newDimId,
            p1: dimensionP1,
            p2: { x: worldX, y: worldY },
            levelId: project.activeLevelId
          });
          setSelectedEntity({ type: 'dimension', id: newDimId });
        }
        setIsAddingDimension(false);
        setDimensionP1(null);
      }
    },
    [isAddingDimension, dimensionP1, project.activeLevelId, addDimensionLine, setSelectedEntity]
  );

  // ─── ESTADO DE TRAZADO INTERACTIVO DE ALERO (2 CLICS) ───
  const [isDrawingOverhang, setIsDrawingOverhang] = useState(false);
  const [overhangSpaceId, setOverhangSpaceId] = useState<string | null>(null);
  const [overhangP1, setOverhangP1] = useState<{ x: number; y: number } | null>(null);

  const startDrawingOverhang = useCallback((spaceId: string) => {
    setIsDrawingOverhang(true);
    setOverhangSpaceId(spaceId);
    setOverhangP1(null);
    setIsAddingDimension(false);
    setDimensionP1(null);
    setIsConnectingConduit(false);
    setPendingConduitStartId(null);
    setPendingConduitWaypoints([]);
    setSelectedSymbolId(null);
  }, []);

  const cancelDrawingOverhang = useCallback(() => {
    setIsDrawingOverhang(false);
    setOverhangSpaceId(null);
    setOverhangP1(null);
  }, []);

  const handleOverhangCanvasClick = useCallback(
    (worldX: number, worldY: number) => {
      if (!isDrawingOverhang || !overhangSpaceId) return;

      if (!overhangP1) {
        setOverhangP1({ x: worldX, y: worldY });
      } else {
        const dist = Math.hypot(worldX - overhangP1.x, worldY - overhangP1.y);
        if (dist >= 0.10) {
          const currentSpace = project.spaces.find((s) => s.id === overhangSpaceId);
          if (currentSpace) {
            updateSpace(overhangSpaceId, {
              coverType: 'semicubierto',
              ceilingProjection: {
                ...(currentSpace.ceilingProjection || {}),
                mode: 'alero',
                projectionLine: [
                  { x: Number(overhangP1.x.toFixed(3)), y: Number(overhangP1.y.toFixed(3)) },
                  { x: Number(worldX.toFixed(3)), y: Number(worldY.toFixed(3)) }
                ]
              }
            });
          }
        }
        setIsDrawingOverhang(false);
        setOverhangSpaceId(null);
        setOverhangP1(null);
      }
    },
    [isDrawingOverhang, overhangSpaceId, overhangP1, project.spaces, updateSpace]
  );

  // ─── ESTADO DE REUBICACIÓN INTERACTIVA DE AMBIENTE (PUNTO BASE + DESTINO) ───
  const [isMovingSpace, setIsMovingSpace] = useState(false);
  const [movingSpaceId, setMovingSpaceId] = useState<string | null>(null);
  const [movingBasePoint, setMovingBasePoint] = useState<{ x: number; y: number } | null>(null);
  const [movingAnchorPreset, setMovingAnchorPreset] = useState<SpaceAnchorPreset | 'custom' | null>(null);
  const moveSpaceCommittedRef = useRef(false);

  const startMovingSpace = useCallback(
    (spaceId: string, initialAnchorPreset?: SpaceAnchorPreset) => {
      moveSpaceCommittedRef.current = false;
      setIsMovingSpace(true);
      setMovingSpaceId(spaceId);

      if (initialAnchorPreset) {
        const presets = getSpaceAnchorPresets(spaceId, project);
        setMovingBasePoint(presets[initialAnchorPreset]);
        setMovingAnchorPreset(initialAnchorPreset);
      } else {
        setMovingBasePoint(null);
        setMovingAnchorPreset(null);
      }

      // Desactivar otros modos interactivos concurrentes
      setIsAddingDimension(false);
      setDimensionP1(null);
      setIsDrawingOverhang(false);
      setOverhangSpaceId(null);
      setOverhangP1(null);
      setIsConnectingConduit(false);
      setPendingConduitStartId(null);
      setPendingConduitWaypoints([]);
      setSelectedSymbolId(null);
      setSelectedEntity(null);
    },
    [project, setSelectedEntity]
  );

  const selectMovingAnchorPreset = useCallback(
    (preset: SpaceAnchorPreset) => {
      if (!isMovingSpace || !movingSpaceId) return;
      const presets = getSpaceAnchorPresets(movingSpaceId, project);
      setMovingBasePoint(presets[preset]);
      setMovingAnchorPreset(preset);
    },
    [isMovingSpace, movingSpaceId, project]
  );

  const cancelMovingSpace = useCallback(() => {
    moveSpaceCommittedRef.current = false;
    setIsMovingSpace(false);
    setMovingSpaceId(null);
    setMovingBasePoint(null);
    setMovingAnchorPreset(null);
  }, []);

  const handleSetIsConnectingConduit = useCallback(
    (connecting: boolean | ((prev: boolean) => boolean)) => {
      const next = typeof connecting === 'function' ? connecting(isConnectingConduit) : connecting;
      setIsConnectingConduit(next);
      if (!next) {
        setPendingConduitStartId(null);
        setPendingConduitWaypoints([]);
      } else {
        setSelectedSymbolId(null);
        setIsDrawingOverhang(false);
        setOverhangSpaceId(null);
        setOverhangP1(null);
        setIsMovingSpace(false);
        setMovingSpaceId(null);
        setMovingBasePoint(null);
        setMovingAnchorPreset(null);
      }
      setIsAddingDimension(false);
      setDimensionP1(null);
    },
    [isConnectingConduit]
  );

  const handleMoveSpaceCanvasClick = useCallback(
    (worldX: number, worldY: number) => {
      if (!isMovingSpace || !movingSpaceId || moveSpaceCommittedRef.current) return;

      if (!movingBasePoint) {
        // Primer clic fija el punto base libre
        setMovingBasePoint({ x: Number(worldX.toFixed(3)), y: Number(worldY.toFixed(3)) });
        setMovingAnchorPreset('custom');
      } else {
        // Guard síncrono anti-doble ejecución en el mismo evento de clic
        moveSpaceCommittedRef.current = true;
        // Segundo clic fija la posición de destino y aplica la traslación
        const delta = {
          x: Number((worldX - movingBasePoint.x).toFixed(3)),
          y: Number((worldY - movingBasePoint.y).toFixed(3))
        };
        moveSpace(movingSpaceId, delta);
        cancelMovingSpace();
      }
    },
    [isMovingSpace, movingSpaceId, movingBasePoint, moveSpace, cancelMovingSpace]
  );

  /**
   * Conexión de cañerías entre bocas eléctricas y tableros distribuidores.
   */
  const handleElectricalElementClick = useCallback(
    (elementId: string) => {
      const isPanel = project.panels.some((p) => p.id === elementId);

      if (isConnectingConduit) {
        if (!pendingConduitStartId) {
          setPendingConduitStartId(elementId);
          setSelectedEntity({ type: isPanel ? 'panel' : 'electrical_element', id: elementId });
        } else if (pendingConduitStartId === elementId) {
          // Deseleccionar si hace clic deliberado sobre el mismo elemento inicial
          setPendingConduitStartId(null);
          setPendingConduitWaypoints([]);
        } else {
          const fromEl =
            project.electricalElements.find((e) => e.id === pendingConduitStartId) ||
            project.panels.find((p) => p.id === pendingConduitStartId);
          const toEl =
            project.electricalElements.find((e) => e.id === elementId) ||
            project.panels.find((p) => p.id === elementId);

          const fromCircuitId = getSpatialNodeCircuitId(fromEl);
          const toCircuitId = getSpatialNodeCircuitId(toEl);
          const seqStore = useElectricalSequenceStore.getState();
          const inheritedCircuitId =
            fromCircuitId || toCircuitId || seqStore.sequenceCircuitId || project.circuits[0]?.id || null;
          const circ = project.circuits.find((c) => c.id === inheritedCircuitId);
          const wireSec = circ?.wireSectionBaseMM2 || 2.5;

          const seqMode = seqStore.sequenceRoutingMode || 'schematic_arc';
          const seqPlane = resolveDefaultRoutingPlane(
            fromEl,
            toEl,
            seqStore.sequenceRoutingPlane || 'ceiling_slab'
          );
          const seqDiam = seqStore.sequenceConduitDiameterMM || DEFAULT_CONDUIT_DIAMETER_MM;
          const seqMat = seqStore.sequenceConduitMaterial || DEFAULT_CONDUIT_MATERIAL;
          const seqVerification = seqStore.sequenceVerificationStatus || 'verified';

          if (targetConduitIdToRedesign) {
            updateConduit(targetConduitIdToRedesign, {
              toElementId: elementId,
              routingMode: seqMode,
              routingPlane: seqPlane,
              waypoints: seqMode !== 'schematic_arc' && pendingConduitWaypoints.length > 0 ? [...pendingConduitWaypoints] : undefined
            });
            const redesignId = targetConduitIdToRedesign;
            setTargetConduitIdToRedesign(null);
            setIsConnectingConduit(false);
            setPendingConduitStartId(null);
            setPendingConduitWaypoints([]);
            setSelectedEntity({ type: 'conduit', id: redesignId });
            return;
          }

          const newConduitId = `cond-${Date.now()}`;
          const tempConduit: Conduit = {
            id: newConduitId,
            circuitId: inheritedCircuitId,
            circuitIds: inheritedCircuitId ? [inheritedCircuitId] : [],
            fromElementId: pendingConduitStartId,
            toElementId: elementId,
            fromLevelId: project.activeLevelId,
            toLevelId: project.activeLevelId,
            diameterMM: seqDiam,
            material: seqMat,
            isVerticalRiser: false,
            routingMode: seqMode,
            routingPlane: seqPlane,
            verificationStatus: seqVerification,
            waypoints: seqMode !== 'schematic_arc' && pendingConduitWaypoints.length > 0 ? [...pendingConduitWaypoints] : undefined,
            conductors: []
          };

          const derivedConductors = deriveConduitConductors({
            conduit: tempConduit,
            circuits: project.circuits,
            fromElement: fromEl,
            toElement: toEl
          });

          addConduit({
            ...tempConduit,
            conductors: derivedConductors.length > 0 ? derivedConductors : [
              { role: 'fase', sectionMM2: wireSec, color: AEA_CONDUCTOR_COLORS.fase },
              { role: 'neutro', sectionMM2: wireSec, color: AEA_CONDUCTOR_COLORS.neutro },
              { role: 'pe', sectionMM2: wireSec, color: AEA_CONDUCTOR_COLORS.pe }
            ]
          });
          setPendingConduitWaypoints([]);
          if (seqStore.chainConnectConduits) {
            setPendingConduitStartId(elementId);
            setSelectedEntity({ type: isPanel ? 'panel' : 'electrical_element', id: elementId });
          } else {
            setPendingConduitStartId(null);
            setSelectedEntity({ type: 'conduit', id: newConduitId });
          }
        }
      } else {
        setSelectedEntity({ type: isPanel ? 'panel' : 'electrical_element', id: elementId });
      }
    },
    [
      isConnectingConduit,
      pendingConduitStartId,
      pendingConduitWaypoints,
      targetConduitIdToRedesign,
      addConduit,
      updateConduit,
      project.activeLevelId,
      project.electricalElements,
      project.panels,
      project.circuits,
      setSelectedEntity
    ]
  );

  /**
   * Finaliza el trazado de una cañería rematándola en una etiqueta de referencia (pase a montante / continuación).
   * Genera el elemento terminal tipo 'sym-terminal-referencia' y conecta la cañería hacia él.
   */
  const commitConduitWithTerminalReference = useCallback(
    (targetPos?: { x: number; y: number }, targetDescription?: string) => {
      if (!isConnectingConduit || !pendingConduitStartId) return null;

      const startEl =
        project.electricalElements.find((e) => e.id === pendingConduitStartId) ||
        project.panels.find((p) => p.id === pendingConduitStartId);

      const resolvedPos =
        targetPos ||
        (pendingConduitWaypoints && pendingConduitWaypoints.length > 0
          ? pendingConduitWaypoints[pendingConduitWaypoints.length - 1]
          : startEl
          ? { x: startEl.x + 1.0, y: startEl.y }
          : { x: 0, y: 0 });

      const fromCircuitId = getSpatialNodeCircuitId(startEl);
      const inheritedCircuitId = fromCircuitId || project.circuits[0]?.id || null;
      const circ = project.circuits.find((c) => c.id === inheritedCircuitId);
      const wireSec = circ?.wireSectionBaseMM2 || 2.5;

      const seqStore = useElectricalSequenceStore.getState();
      const seqMode = seqStore.sequenceRoutingMode || 'schematic_arc';
      const seqPlane = seqStore.sequenceRoutingPlane || 'ceiling_slab';
      const seqDiam = seqStore.sequenceConduitDiameterMM || DEFAULT_CONDUIT_DIAMETER_MM;
      const seqMat = seqStore.sequenceConduitMaterial || DEFAULT_CONDUIT_MATERIAL;

      const defaultTotalLengthM = 10.0;
      const terminalId = `el-term-${Date.now()}`;
      const terminalElement: ElectricalElement = {
        id: terminalId,
        levelId: project.activeLevelId,
        spaceId: 'espacio-principal',
        x: Number(resolvedPos.x.toFixed(3)),
        y: Number(resolvedPos.y.toFixed(3)),
        heightZ: startEl?.heightZ ?? 2.60,
        symbolId: 'sym-terminal-referencia',
        placement: 'ceiling',
        isTerminalReference: true,
        targetDescription: targetDescription || 'A Tablero General',
        targetPanelId: circ?.panelId || project.panels[0]?.id || null,
        circuitId: inheritedCircuitId,
        totalLengthM: defaultTotalLengthM,
        continuationConduitDiameterMM: seqDiam,
        continuationConduitMaterial: seqMat,
        continuationCableStandard: 'IRAM_NM_247_3',
        continuationCableSectionMM2: wireSec,
        continuationConductorsCount: 3
      };

      addElectricalElement(terminalElement);

      const newConduitId = `cond-${Date.now()}`;
      addConduit({
        id: newConduitId,
        circuitId: inheritedCircuitId,
        circuitIds: inheritedCircuitId ? [inheritedCircuitId] : [],
        fromElementId: pendingConduitStartId,
        toElementId: terminalId,
        fromLevelId: project.activeLevelId,
        toLevelId: project.activeLevelId,
        diameterMM: seqDiam,
        material: seqMat,
        isVerticalRiser: false,
        manualLengthM: defaultTotalLengthM,
        routingMode: seqMode,
        routingPlane: seqPlane,
        verificationStatus: seqStore.sequenceVerificationStatus || 'verified',
        waypoints: seqMode !== 'schematic_arc' && pendingConduitWaypoints.length > 0 ? [...pendingConduitWaypoints] : undefined,
        targetDescription: targetDescription || 'A Tablero General',
        defaultCableStandard: 'IRAM_NM_247_3',
        conductors: [
          { role: 'fase', sectionMM2: wireSec, color: AEA_CONDUCTOR_COLORS.fase },
          { role: 'neutro', sectionMM2: wireSec, color: AEA_CONDUCTOR_COLORS.neutro },
          { role: 'pe', sectionMM2: wireSec, color: AEA_CONDUCTOR_COLORS.pe }
        ]
      });

      setIsConnectingConduit(false);
      setPendingConduitStartId(null);
      setPendingConduitWaypoints([]);
      setSelectedEntity({ type: 'electrical_element', id: terminalId });
      return terminalId;
    },
    [
      isConnectingConduit,
      pendingConduitStartId,
      pendingConduitWaypoints,
      addElectricalElement,
      addConduit,
      project.activeLevelId,
      project.electricalElements,
      project.panels,
      project.circuits,
      setSelectedEntity
    ]
  );

  const breakConduitChain = useCallback(() => {
    setPendingConduitStartId(null);
    setPendingConduitWaypoints([]);
  }, []);

  return {
    relativeTurn,
    setRelativeTurn,
    customAngleDeg,
    setCustomAngleDeg,
    effectiveAngleDeg,
    currentDistanceInput,
    setCurrentDistanceInput,
    wallJustification,
    setWallJustification,
    wallThickness,
    setWallThickness,
    measurementOrigin,
    setMeasurementOrigin,
    selectedSymbolId,
    setSelectedSymbolId,
    isConnectingConduit,
    setIsConnectingConduit: handleSetIsConnectingConduit,
    pendingConduitStartId,
    setPendingConduitStartId,
    pendingConduitWaypoints,
    addConduitWaypoint,
    undoLastConduitWaypoint,
    clearConduitWaypoints,
    breakConduitChain,
    cancelConduitConnection,
    commitConduitWithTerminalReference,
    editingConduitRouteId,
    startEditingConduitRoute,
    finishEditingConduitRoute,
    targetConduitIdToRedesign,
    startRedesigningConduitRoute,
    undoEditingConduitWaypoint,
    updateConduitWaypoint,
    removeConduitWaypoint,
    showTeeModal,
    setShowTeeModal,
    showOpeningModal,
    setShowOpeningModal,
    commitWall,
    commitBranchWall,
    commitReferencedOpening,
    handleElectricalElementClick,
    setActiveAnchorVertexId,
    isAddingDimension,
    setIsAddingDimension,
    dimensionP1,
    setDimensionP1,
    startAddingDimension,
    cancelAddingDimension,
    handleDimensionCanvasClick,
    isDrawingOverhang,
    overhangSpaceId,
    overhangP1,
    startDrawingOverhang,
    cancelDrawingOverhang,
    handleOverhangCanvasClick,
    isMovingSpace,
    movingSpaceId,
    movingBasePoint,
    movingAnchorPreset,
    startMovingSpace,
    selectMovingAnchorPreset,
    cancelMovingSpace,
    handleMoveSpaceCanvasClick
  };
}
