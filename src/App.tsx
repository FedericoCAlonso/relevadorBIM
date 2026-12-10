/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA PRINCIPAL: App.tsx
 * Ensamblador de Vistas del Relevador BIM 2D con Adaptación Responsive:
 * - Vista de Escritorio: Panel Lateral CAD Inspector (Muros, Aberturas, Ambientes, Alturas, Eléctrico)
 * - Vista Móvil: Botonera Ergonómica inferior (Zona Natural del Pulgar)
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useProjectStore } from './viewmodels/useProjectStore';
import { useSurveyViewModel } from './viewmodels/useSurveyViewModel';
import { useMediaQuery } from './viewmodels/useMediaQuery';
import { BimCanvas, type WallPlacementSnap } from './views/components/canvas/BimCanvas';
import { TopStatusBar } from './views/components/survey/TopStatusBar';
import { ThumbSurveyDock } from './views/components/survey/ThumbSurveyDock';
import { DesktopSidebar } from './views/components/desktop/DesktopSidebar';
import { DesktopInspectorDrawer } from './views/components/desktop/DesktopInspectorDrawer';
import { SurveyActionSheets } from './views/components/survey/SurveyActionSheets';
import { useWallElevationStore } from './viewmodels/useWallElevationViewModel';
import { useCeilingPlanStore } from './viewmodels/useCeilingPlanViewModel';
import { useUnderlaySheetViewModel } from './viewmodels/useUnderlaySheetViewModel';
import { usePatternDetectorViewModel } from './viewmodels/usePatternDetectorViewModel';
import { useElectricalViewModel } from './viewmodels/useElectricalViewModel';
import { useVoiceAssistantViewModel } from './viewmodels/useVoiceAssistantViewModel';
import { usePwaViewModel } from './viewmodels/usePwaViewModel';
import { useDialogStore } from './viewmodels/useDialogStore';
import { VoiceConfirmationToast } from './views/components/nlp/VoiceConfirmationToast';
import { AppDialogHost } from './views/components/common/AppDialogHost';
import { VerticalPortalInspectorPanel } from './views/components/architecture/VerticalPortalInspectorPanel';
import { CONDUIT_ROUTING_PLANE_OPTIONS } from './config';

// Code-splitting (React.lazy) de modales pesados para reducir el bundle inicial en obra
const SpaceEditModal = lazy(() =>
  import('./views/components/survey/SpaceEditModal').then((m) => ({ default: m.SpaceEditModal }))
);
const ComputoModal = lazy(() =>
  import('./views/components/survey/ComputoModal').then((m) => ({ default: m.ComputoModal }))
);
const SurveyDataGridModal = lazy(() =>
  import('./views/components/survey/SurveyDataGridModal').then((m) => ({
    default: m.SurveyDataGridModal
  }))
);
const MainMenuModal = lazy(() =>
  import('./views/components/menu/MainMenuModal').then((m) => ({ default: m.MainMenuModal }))
);
const ProjectSettingsModal = lazy(() =>
  import('./views/components/menu/ProjectSettingsModal').then((m) => ({ default: m.ProjectSettingsModal }))
);
const ExportModal = lazy(() =>
  import('./views/components/menu/ExportModal').then((m) => ({ default: m.ExportModal }))
);
const BlueprintPrintModal = lazy(() =>
  import('./views/components/print/BlueprintPrintModal').then((m) => ({ default: m.BlueprintPrintModal }))
);
const ElectricalElementModal = lazy(() =>
  import('./views/components/electrical/ElectricalElementModal').then((m) => ({ default: m.ElectricalElementModal }))
);
const ConduitModal = lazy(() =>
  import('./views/components/electrical/ConduitModal').then((m) => ({ default: m.ConduitModal }))
);
const BranchEditModal = lazy(() =>
  import('./views/components/electrical/BranchEditModal').then((m) => ({ default: m.BranchEditModal }))
);
const CircuitsModal = lazy(() =>
  import('./views/components/electrical/CircuitsModal').then((m) => ({ default: m.CircuitsModal }))
);
const ElectricalReportModal = lazy(() =>
  import('./views/components/electrical/ElectricalReportModal').then((m) => ({ default: m.ElectricalReportModal }))
);
const BatchSelectModal = lazy(() =>
  import('./views/components/electrical/BatchSelectModal').then((m) => ({ default: m.BatchSelectModal }))
);
const BulkEditModal = lazy(() =>
  import('./views/components/electrical/BulkEditModal').then((m) => ({ default: m.BulkEditModal }))
);
const WallElevationModal = lazy(() =>
  import('./views/components/architecture/WallElevationModal').then((m) => ({ default: m.WallElevationModal }))
);
const CeilingPlanModal = lazy(() =>
  import('./views/components/architecture/CeilingPlanModal').then((m) => ({ default: m.CeilingPlanModal }))
);
const SchematicBuilderModal = lazy(() =>
  import('./views/components/survey/SchematicBuilderModal').then((m) => ({ default: m.SchematicBuilderModal }))
);
const PdfPagePickerModal = lazy(() =>
  import('./views/components/underlay/PdfPagePickerModal').then((m) => ({ default: m.PdfPagePickerModal }))
);
const UnderlayCalibrationModal = lazy(() =>
  import('./views/components/underlay/UnderlayCalibrationModal').then((m) => ({ default: m.UnderlayCalibrationModal }))
);
const UnderlayAdjustModal = lazy(() =>
  import('./views/components/underlay/UnderlayAdjustModal').then((m) => ({ default: m.UnderlayAdjustModal }))
);
const PlanCameraCaptureModal = lazy(() =>
  import('./views/components/underlay/PlanCameraCaptureModal').then((m) => ({
    default: m.PlanCameraCaptureModal
  }))
);
const VoiceAssistantModal = lazy(() =>
  import('./views/components/nlp/VoiceAssistantModal').then((m) => ({ default: m.VoiceAssistantModal }))
);
import { getSymbolById } from './models/electrical/symbolsLib';
import type { ConduitRoutingMode, ConduitRoutingPlane, LabelDisplayMode } from './models/electrical/ElectricalModel';
import { X } from 'lucide-react';

export function App() {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const voiceAssistant = useVoiceAssistantViewModel();
  const pwa = usePwaViewModel();
  const isWallElevationOpen = useWallElevationStore((s) => Boolean(s.target));
  const isCeilingPlanOpen = useCeilingPlanStore((s) => Boolean(s.activeSpaceId));

  const {
    project,
    selectedEntity,
    selectedEntities,
    isMultiSelectMode,
    setSelectedEntity,
    toggleSelectEntity,
    clearSelection,
    undo,
    redo,
    deleteWall,
    deleteOpening,
    deleteElectricalElement,
    deleteConduit,
    deleteDimensionLine,
    deleteColumn,
    deleteBeam,
    updateVerticalPortal,
    deleteVerticalPortal,
    deleteSpace
  } = useProjectStore();

  const {
    placeElectricalElement,
    sequence,
    labelDisplayMode,
    setLabelDisplayMode
  } = useElectricalViewModel();

  const {
    relativeTurn,
    setRelativeTurn,
    customAngleDeg,
    setCustomAngleDeg,
    effectiveAngleDeg,
    currentDistanceInput,
    setCurrentDistanceInput,
    selectedSymbolId,
    setSelectedSymbolId,
    isConnectingConduit,
    setIsConnectingConduit,
    pendingConduitStartId,
    pendingConduitWaypoints,
    addConduitWaypoint,
    undoLastConduitWaypoint,
    clearConduitWaypoints,
    breakConduitChain,
    cancelConduitConnection,
    editingConduitRouteId,
    startEditingConduitRoute,
    finishEditingConduitRoute,
    startRedesigningConduitRoute,
    undoEditingConduitWaypoint,
    updateConduitWaypoint,
    removeConduitWaypoint,
    commitWall,
    handleElectricalElementClick,
    isAddingDimension,
    dimensionP1,
    startAddingDimension,
    cancelAddingDimension,
    handleDimensionCanvasClick,
    isDrawingOverhang,
    overhangSpaceId,
    overhangP1,
    startDrawingOverhang,
    cancelDrawingOverhang,
    handleOverhangCanvasClick,
    commitConduitWithTerminalReference,
    wallJustification,
    setWallJustification,
    isMovingSpace,
    movingSpaceId,
    movingBasePoint,
    startMovingSpace,
    cancelMovingSpace,
    handleMoveSpaceCanvasClick
  } = useSurveyViewModel();

  const {
    activeUnderlay,
    isCalibrating: isCalibratingUnderlay,
    calibrationP1,
    showCalibrationModal,
    measuredDistanceWorldM,
    suggestedDeskewDeg,
    isLoadingFile: isLoadingUnderlayFile,
    errorMessage: underlayErrorMessage,
    setErrorMessage: setUnderlayErrorMessage,
    handleLoadFile: handleLoadUnderlayFile,
    showPdfPagePicker,
    pendingPdfFileName,
    pdfPagePreviews,
    pdfTotalPages,
    selectPdfPage,
    cancelPdfPagePicker,
    startCalibration: startUnderlayCalibration,
    cancelCalibration: cancelUnderlayCalibration,
    handleCalibrationCanvasClick,
    confirmCalibration: confirmUnderlayCalibration,
    toggleVisibility: toggleUnderlayVisibility,
    cycleOpacity: cycleUnderlayOpacity,
    cycleInkFilterMode: cycleUnderlayInkFilter,
    removeSheet: removeUnderlaySheet,
    showAdjustModal: showUnderlayAdjustModal,
    isTransforming: isTransformingUnderlay,
    openAdjustModal: openUnderlayAdjustModal,
    closeAdjustModal: closeUnderlayAdjustModal,
    applyAdjustments: applyUnderlayAdjustments
  } = useUnderlaySheetViewModel();

  const {
    isSamplingPattern,
    isAddingSample,
    isDetecting: isDetectingPatterns,
    positiveExemplars,
    negativeExemplars,
    activeMatches: detectedPatternMatches,
    similarityThreshold,
    setSimilarityThreshold,
    startSamplingPattern,
    cancelSamplingPattern,
    handleSampleBoxDrawn,
    isAdjustingSampleBox,
    provisionalSquareBox,
    setProvisionalSquareBox,
    confirmProvisionalSampleBox,
    cancelProvisionalSampleBox,
    dismissMatch: dismissPatternMatch,
    clearMatches: clearPatternMatches,
    undoLastPositiveExemplar,
    convertMatchesToElectricalElements,
    stencilRotationDeg,
    cycleStencilRotation,
    stencilSizeWorld,
    svdConsensus,
    executeStencilPlacement,
    getStencilSnapPoint,
    isSnapEnabled,
    toggleSnap,
    activePlacingTemplate,
    capturePlacingTemplate,
    resetPlacingTemplate,
    getPlacingSnapPoint,
    samplingMode,
    setSamplingMode,
    executeAutoSampleAtPoint
  } = usePatternDetectorViewModel();

  const [isArchitectureLocked, setIsArchitectureLocked] = useState(false);
  const [showComputoModal, setShowComputoModal] = useState(false);
  const [showSchematicBuilderModal, setShowSchematicBuilderModal] = useState(false);
  const [showDataGridModal, setShowDataGridModal] = useState(false);
  const [showMainMenu, setShowMainMenu] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showBlueprintPrintModal, setShowBlueprintPrintModal] = useState(false);
  const [showTeeModal, setShowTeeModal] = useState(false);
  const [showOpeningModal, setShowOpeningModal] = useState(false);
  const [showElementModal, setShowElementModal] = useState(false);
  const [showConduitModal, setShowConduitModal] = useState(false);
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [showCircuitsModal, setShowCircuitsModal] = useState(false);
  const [showElectricalReportModal, setShowElectricalReportModal] = useState(false);
  const [showBatchSelectModal, setShowBatchSelectModal] = useState(false);
  const [showBulkEditModal, setShowBulkEditModal] = useState(false);
  const [showVerticalPortalModal, setShowVerticalPortalModal] = useState(false);
  const [showPlanCameraCaptureModal, setShowPlanCameraCaptureModal] = useState(false);
  const [editingSpaceId, setEditingSpaceId] = useState<string | null>(null);

  // Entidades eléctricas seleccionadas para modales
  const selectedElectricalElement =
    selectedEntity?.type === 'electrical_element'
      ? project.electricalElements.find((e) => e.id === selectedEntity.id)
      : null;
  const selectedConduit =
    selectedEntity?.type === 'conduit' ? project.conduits.find((c) => c.id === selectedEntity.id) : null;
  const selectedVerticalPortal =
    selectedEntity?.type === 'vertical_portal'
      ? (project.verticalPortals || []).find((p) => p.id === selectedEntity.id) ?? null
      : null;

  // Atajos de teclado CAD (Ctrl+Z para deshacer, Escape para deseleccionar, Supr para borrar, Enter para confirmar muestra)
  const handleKeyDownRef = useRef<((e: KeyboardEvent) => void) | null>(null);
  
  useEffect(() => {
    handleKeyDownRef.current = (e: KeyboardEvent) => {
      // Ignorar si el usuario está escribiendo o interactuando con un control de formulario
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const dialogActive = Boolean(useDialogStore.getState().activeDialog);
      if (dialogActive) {
        return;
      }

      const elevationActive = Boolean(useWallElevationStore.getState().target);
      const ceilingActive = Boolean(useCeilingPlanStore.getState().activeSpaceId);
      const hasOpenModal = Boolean(
        showComputoModal ||
          showDataGridModal ||
          showSchematicBuilderModal ||
          showMainMenu ||
          showSettingsModal ||
          showExportModal ||
          showBlueprintPrintModal ||
          showPlanCameraCaptureModal ||
          showTeeModal ||
          showOpeningModal ||
          (showElementModal && selectedElectricalElement) ||
          (showConduitModal && selectedConduit) ||
          showBranchModal ||
          showCircuitsModal ||
          showElectricalReportModal ||
          showBatchSelectModal ||
          showBulkEditModal ||
          (showVerticalPortalModal && selectedVerticalPortal) ||
          editingSpaceId ||
          showCalibrationModal ||
          showUnderlayAdjustModal ||
          voiceAssistant.isModalOpen ||
          elevationActive ||
          ceilingActive
      );

      // Si hay un modal abierto, impedir que atajos globales del lienzo (Delete/Backspace/S/R/Enter)
      // muten o borren entidades detrás del diálogo.
      if (hasOpenModal) {
        if (e.key === 'Escape' && !elevationActive) {
          if (showBranchModal) setShowBranchModal(false);
          else if (showConduitModal) setShowConduitModal(false);
          else if (showElementModal) setShowElementModal(false);
          else if (showBulkEditModal) setShowBulkEditModal(false);
          else if (showVerticalPortalModal) setShowVerticalPortalModal(false);
          else if (showBatchSelectModal) setShowBatchSelectModal(false);
          else if (showCircuitsModal) setShowCircuitsModal(false);
          else if (showElectricalReportModal) setShowElectricalReportModal(false);
          else if (showBlueprintPrintModal) setShowBlueprintPrintModal(false);
          else if (showExportModal) setShowExportModal(false);
          else if (showComputoModal) setShowComputoModal(false);
          else if (showDataGridModal) setShowDataGridModal(false);
          else if (showSchematicBuilderModal) setShowSchematicBuilderModal(false);
          else if (showSettingsModal) setShowSettingsModal(false);
          else if (showMainMenu) setShowMainMenu(false);
          else if (showTeeModal) setShowTeeModal(false);
          else if (showOpeningModal) setShowOpeningModal(false);
          else if (editingSpaceId) setEditingSpaceId(null);
          else if (showUnderlayAdjustModal) closeUnderlayAdjustModal();
          else if (showCalibrationModal) cancelUnderlayCalibration();
          else if (voiceAssistant.isModalOpen) voiceAssistant.setIsModalOpen(false);
          else if (ceilingActive) useCeilingPlanStore.getState().closeCeilingPlan();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        redo();
        return;
      }

      // Atajo para alternar el snap magnético con tecla S (solo disponible si hay lámina de fondo activa)
      if (activeUnderlay && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        toggleSnap();
        return;
      }

      // Atajo para confirmar el encuadre de la Muestra #1 con tecla Enter
      if (isAdjustingSampleBox && (e.key === 'Enter' || e.key === 'NumpadEnter')) {
        e.preventDefault();
        confirmProvisionalSampleBox();
        return;
      }

      // Atajo para rotar el esténcil rígido de muestra (tecla R o barra espaciadora)
      if (isSamplingPattern && positiveExemplars.length > 0 && (e.key === 'r' || e.key === 'R' || e.key === ' ')) {
        e.preventDefault();
        cycleStencilRotation();
        return;
      }

      if (e.key === 'Escape') {
        if (isAdjustingSampleBox) {
          cancelProvisionalSampleBox();
          return;
        }
        if (isMovingSpace) {
          cancelMovingSpace();
          return;
        }
        if (isConnectingConduit) {
          cancelConduitConnection();
          return;
        }
        if (isCalibratingUnderlay) {
          cancelUnderlayCalibration();
          return;
        }
        if (isAddingDimension) {
          cancelAddingDimension();
          return;
        }
        if (isSamplingPattern) {
          cancelSamplingPattern();
          return;
        }
        if (detectedPatternMatches.length > 0) {
          clearPatternMatches();
          return;
        }
        if (selectedSymbolId) {
          setSelectedSymbolId(null);
          resetPlacingTemplate();
          sequence.resetSequence();
          return;
        }
        if (selectedEntities.length > 0) {
          clearSelection();
        }
        setSelectedEntity(null);
        setSelectedSymbolId(null);
        resetPlacingTemplate();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedEntities.length > 1) {
          e.preventDefault();
          selectedEntities.forEach((entity) => {
            if (entity.type === 'wall') deleteWall(entity.id);
            else if (entity.type === 'space') deleteSpace(entity.id);
            else if (entity.type === 'opening') deleteOpening(entity.id);
            else if (entity.type === 'electrical_element') deleteElectricalElement(entity.id);
            else if (entity.type === 'conduit') deleteConduit(entity.id);
            else if (entity.type === 'dimension') deleteDimensionLine(entity.id);
            else if (entity.type === 'column') deleteColumn(entity.id);
            else if (entity.type === 'beam') deleteBeam(entity.id);
            else if (entity.type === 'vertical_portal') deleteVerticalPortal(entity.id);
          });
          clearSelection();
          return;
        }
        if (selectedEntity) {
          e.preventDefault();
          if (selectedEntity.type === 'wall') deleteWall(selectedEntity.id);
          else if (selectedEntity.type === 'space') deleteSpace(selectedEntity.id);
          else if (selectedEntity.type === 'opening') deleteOpening(selectedEntity.id);
          else if (selectedEntity.type === 'electrical_element') deleteElectricalElement(selectedEntity.id);
          else if (selectedEntity.type === 'conduit') deleteConduit(selectedEntity.id);
          else if (selectedEntity.type === 'dimension') deleteDimensionLine(selectedEntity.id);
          else if (selectedEntity.type === 'column') deleteColumn(selectedEntity.id);
          else if (selectedEntity.type === 'beam') deleteBeam(selectedEntity.id);
          else if (selectedEntity.type === 'vertical_portal') deleteVerticalPortal(selectedEntity.id);
          setSelectedEntity(null);
        }
      }
    };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => handleKeyDownRef.current?.(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Escuchar eventos de apertura de modales de acción contextual
  useEffect(() => {
    const handleOpenTee = () => setShowTeeModal(true);
    const handleOpenOpening = () => setShowOpeningModal(true);
    const handleOpenElement = () => setShowElementModal(true);
    const handleOpenConduit = () => setShowConduitModal(true);
    const handleOpenBranch = () => setShowBranchModal(true);
    const handleOpenBulkEdit = () => setShowBulkEditModal(true);
    const handleOpenVerticalPortal = () => setShowVerticalPortalModal(true);

    window.addEventListener('open-tee-modal', handleOpenTee);
    window.addEventListener('open-opening-modal', handleOpenOpening);
    window.addEventListener('open-element-edit-modal', handleOpenElement);
    window.addEventListener('open-conduit-edit-modal', handleOpenConduit);
    window.addEventListener('open-branch-edit-modal', handleOpenBranch);
    window.addEventListener('open-bulk-edit-modal', handleOpenBulkEdit);
    window.addEventListener('open-vertical-portal-modal', handleOpenVerticalPortal);

    return () => {
      window.removeEventListener('open-tee-modal', handleOpenTee);
      window.removeEventListener('open-opening-modal', handleOpenOpening);
      window.removeEventListener('open-element-edit-modal', handleOpenElement);
      window.removeEventListener('open-conduit-edit-modal', handleOpenConduit);
      window.removeEventListener('open-branch-edit-modal', handleOpenBranch);
      window.removeEventListener('open-bulk-edit-modal', handleOpenBulkEdit);
      window.removeEventListener('open-vertical-portal-modal', handleOpenVerticalPortal);
    };
  }, []);

  // Manejo de clic en el lienzo (colocación de punto inicial o bocas eléctricas con snap a pared)
  const handleCanvasClick = (
    worldX: number,
    worldY: number,
    snapInfo?: WallPlacementSnap,
    rotationDeg: number = 0
  ) => {
    if (selectedSymbolId) {
      placeElectricalElement({
        worldX,
        worldY,
        symbolId: selectedSymbolId,
        snapInfo,
        rotationDeg
      });

      // Auto-muestreo inteligente para emplazamiento asistido subsiguiente (Smart Assisted Placement)
      const underlaySheet = project.underlaySheets?.[project.activeLevelId];
      if (underlaySheet && (!activePlacingTemplate || activePlacingTemplate.symbolId !== selectedSymbolId)) {
        capturePlacingTemplate(selectedSymbolId, { x: worldX, y: worldY });
      }

      // Multi-stamp continuo: Mantenemos selectedSymbolId para permitir múltiples inserciones
      return;
    }

    if (editingConduitRouteId) {
      addConduitWaypoint({ x: worldX, y: worldY });
      return;
    }

    if (isConnectingConduit) {
      if (pendingConduitStartId && sequence.routingMode !== 'schematic_arc') {
        addConduitWaypoint({ x: worldX, y: worldY });
      }
      return;
    }

    setSelectedEntity(null);
    clearSelection();
  };

  const previewDist = parseFloat(currentDistanceInput) || 3.50;

  return (
    <div className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-slate-100 flex flex-col font-sans select-none">
      {/* 1. Barra Superior (Menú Minimalista, Planta, Cotas y Pantalla Completa) */}
      <TopStatusBar
        onOpenMenu={() => setShowMainMenu(true)}
        onOpenBatchSelect={() => setShowBatchSelectModal(true)}
        onOpenVoiceAssistant={() => voiceAssistant.setIsModalOpen(true)}
        isOnline={pwa.isOnline}
      />

      {/* 2. Cuerpo Principal: Responsive Desktop vs Mobile */}
      <div className="flex-1 w-full h-full flex pt-14 overflow-hidden">
        {/* Panel Lateral CAD Inspector (Visible solo en Escritorio >= 1024px) */}
        {isDesktop && (
          <DesktopSidebar
            relativeTurn={relativeTurn}
            onSelectTurn={setRelativeTurn}
            customAngle={customAngleDeg}
            onChangeCustomAngle={setCustomAngleDeg}
            currentDistance={currentDistanceInput}
            onChangeDistance={setCurrentDistanceInput}
            onCommitWall={() => commitWall()}
            selectedSymbolId={selectedSymbolId}
            onSelectSymbol={(symId) => {
              setSelectedSymbolId(symId);
              resetPlacingTemplate();
              sequence.resetSequence();
              if (symId) {
                const sym = getSymbolById(symId);
                if (sym?.categoria === 'tableros') {
                  sequence.setPrefix('TP');
                } else if (symId.includes('toma') || symId.includes('enchufe')) {
                  sequence.setPrefix('TUG');
                } else if (symId.includes('techo') || symId.includes('aplique')) {
                  sequence.setPrefix('B');
                }
              }
            }}
            isConnectingConduit={isConnectingConduit}
            onToggleConnectConduit={() => setIsConnectingConduit(!isConnectingConduit)}
            onOpenCircuits={() => setShowCircuitsModal(true)}
            onOpenElectricalReport={() => setShowElectricalReportModal(true)}
            onOpenSchematicBuilder={() => setShowSchematicBuilderModal(true)}
            onOpenDataGrid={() => setShowDataGridModal(true)}
            wallJustification={wallJustification}
            onChangeJustification={setWallJustification}
          />
        )}

        {/* Lienzo Gráfico CAD 2D */}
        <main className={`flex-1 min-w-0 w-full h-full relative ${isDesktop ? 'pb-0' : 'pb-44'}`}>
          {/* Barra Contextual Flotante de Inserción Continua de Símbolos (Exclusivo Escritorio) */}
          {selectedSymbolId && isDesktop && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 flex items-center flex-wrap max-w-[95vw] gap-2 bg-slate-900/90 backdrop-blur-md text-white px-3 py-1.5 rounded-full shadow-2xl border border-slate-700/80 text-xs animate-in fade-in slide-in-from-top-2 duration-200">
              {/* Badge de Símbolo Activo */}
              <div className="flex items-center gap-1.5 font-semibold text-sky-400 pl-1 pr-2 border-r border-slate-700/70">
                <span className="text-xs">⚡</span>
                <span className="max-w-[110px] truncate">{getSymbolById(selectedSymbolId)?.label || 'Boca'}</span>
              </div>

              {/* Prefijo y Próxima Etiqueta Única */}
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 text-[11px]">Pref:</span>
                <input
                  type="text"
                  value={sequence.prefix}
                  onChange={(e) => sequence.setPrefix(e.target.value)}
                  className="w-12 bg-slate-800 border border-slate-600 rounded px-1 py-0.5 text-center font-mono font-bold text-white text-xs focus:border-sky-500 focus:outline-none"
                  title="Prefijo para la numeración secuencial de bocas"
                />
                <span
                  className="text-[11px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800 px-1.5 py-0.5 rounded select-none"
                  title="Próxima etiqueta única garantizada sin colisiones"
                >
                  {sequence.nextSuggestedLabel}
                </span>
              </div>

              {/* Selector de Circuito de la Secuencia */}
              <div className="flex items-center gap-1.5 border-l border-slate-700/70 pl-2">
                <span className="text-slate-400 text-[11px]">Circ:</span>
                <select
                  value={sequence.circuitId || ''}
                  onChange={(e) => sequence.setCircuitId(e.target.value || null)}
                  className="bg-slate-800 border border-slate-600 rounded px-1.5 py-0.5 text-slate-200 text-xs focus:border-sky-500 focus:outline-none max-w-[125px] truncate"
                >
                  <option value="">(Libre / Sin circ.)</option>
                  {project.circuits.map((circ) => (
                    <option key={circ.id} value={circ.id}>
                      {circ.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Switch Auto-Enlace de Cañería */}
              <label
                className="flex items-center gap-1.5 cursor-pointer border-l border-slate-700/70 pl-2 select-none"
                title="Enlazar automáticamente cañería boca a boca durante la secuencia de clics"
              >
                <input
                  type="checkbox"
                  checked={sequence.autoConnectConduits}
                  onChange={(e) => sequence.setAutoConnectConduits(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-sky-600 focus:ring-0 bg-slate-800 border-slate-600 cursor-pointer"
                />
                <span className="text-slate-300 text-[11px]">Enlazar</span>
              </label>

              {/* Selector de Vía de Tendido (Losa, Contrapiso, Pared) */}
              {sequence.autoConnectConduits && (
                <div className="flex items-center gap-1 border-l border-slate-700/70 pl-2">
                  <select
                    value={sequence.routingPlane}
                    onChange={(e) => sequence.setRoutingPlane(e.target.value as ConduitRoutingPlane)}
                    className="bg-slate-800 border border-slate-600 rounded px-1.5 py-0.5 text-slate-200 text-[11px] focus:border-sky-500 focus:outline-none"
                    title="Vía física de tendido de cañería"
                  >
                    {CONDUIT_ROUTING_PLANE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.iconSymbol} {opt.label.split(' / ')[0]}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Selector de Ruteo (Arco AEA / Ortogonal) */}
              {sequence.autoConnectConduits && (
                <select
                  value={sequence.routingMode}
                  onChange={(e) => sequence.setRoutingMode(e.target.value as ConduitRoutingMode)}
                  className="bg-slate-800 border border-slate-600 rounded px-1.5 py-0.5 text-slate-200 text-[11px] focus:border-sky-500 focus:outline-none"
                  title="Modo de trazado de cañería"
                >
                  <option value="schematic_arc">⌒ Arco AEA</option>
                  <option value="orthogonal">📐 90° Ortogonal</option>
                </select>
              )}

              {/* Selector de Modo de Visualización de Etiquetas */}
              <div className="flex items-center gap-1 border-l border-slate-700/70 pl-2">
                <span className="text-slate-400 text-[11px]">Etq:</span>
                <select
                  value={labelDisplayMode}
                  onChange={(e) => setLabelDisplayMode(e.target.value as LabelDisplayMode)}
                  className="bg-slate-800 border border-slate-600 rounded px-1.5 py-0.5 text-slate-200 text-[11px] focus:border-sky-500 focus:outline-none"
                  title="Modo de visualización de etiquetas en plano"
                >
                  <option value="full">TP_C1_B1</option>
                  <option value="circuit_element">C1_B1</option>
                  <option value="element_only">B1</option>
                </select>
              </div>

              {/* Botón Salir / Terminar */}
              <button
                onClick={() => {
                  setSelectedSymbolId(null);
                  resetPlacingTemplate();
                  sequence.resetSequence();
                }}
                className="ml-1 p-1 hover:bg-slate-800 rounded-full text-slate-400 hover:text-white transition-colors cursor-pointer"
                title="Finalizar colocación continua (Esc)"
              >
                <X size={14} />
              </button>
            </div>
          )}
          <BimCanvas
            isDesktop={isDesktop}
            currentDirectionDeg={effectiveAngleDeg}
            previewDistanceM={previewDist}
            selectedSymbolId={selectedSymbolId}
            isConnectingConduit={isConnectingConduit}
            pendingConduitStartId={pendingConduitStartId}
            pendingConduitWaypoints={pendingConduitWaypoints}
            editingConduitRouteId={editingConduitRouteId}
            onUpdateConduitWaypoint={updateConduitWaypoint}
            onRemoveConduitWaypoint={removeConduitWaypoint}
            onUndoConduitWaypoint={undoLastConduitWaypoint}
            onClearConduitWaypoints={clearConduitWaypoints}
            onBreakConduitChain={breakConduitChain}
            onCancelConnectingConduit={cancelConduitConnection}
            onCommitConduitWithTerminalReference={commitConduitWithTerminalReference}
            underlaySheet={activeUnderlay}
            isCalibratingUnderlay={isCalibratingUnderlay}
            calibrationP1={calibrationP1}
            onCalibrationCanvasClick={handleCalibrationCanvasClick}
            onCancelCalibration={cancelUnderlayCalibration}
            onToggleUnderlayVisibility={toggleUnderlayVisibility}
            onCycleUnderlayOpacity={cycleUnderlayOpacity}
            onCycleUnderlayInkFilter={cycleUnderlayInkFilter}
            onStartUnderlayCalibration={startUnderlayCalibration}
            onOpenAdjustUnderlay={openUnderlayAdjustModal}
            isAddingDimension={isAddingDimension}
            dimensionP1={dimensionP1}
            onToggleAddingDimension={() => {
              if (isAddingDimension) cancelAddingDimension();
              else startAddingDimension();
            }}
            onDimensionCanvasClick={handleDimensionCanvasClick}
            onCancelAddingDimension={cancelAddingDimension}
            isDrawingOverhang={isDrawingOverhang}
            overhangSpaceId={overhangSpaceId}
            overhangP1={overhangP1}
            onOverhangCanvasClick={handleOverhangCanvasClick}
            onCancelDrawingOverhang={cancelDrawingOverhang}
            isMovingSpace={isMovingSpace}
            movingSpaceId={movingSpaceId}
            movingBasePoint={movingBasePoint}
            onStartMovingSpace={startMovingSpace}
            onMoveSpaceCanvasClick={handleMoveSpaceCanvasClick}
            onCancelMovingSpace={cancelMovingSpace}
            isSamplingPattern={isSamplingPattern}
            positiveExemplarsCount={positiveExemplars.length}
            stencilSizeWorld={stencilSizeWorld}
            stencilRotationDeg={stencilRotationDeg}
            onRotateStencil={cycleStencilRotation}
            onPatternStencilPlaced={executeStencilPlacement}
            getStencilSnapPoint={getStencilSnapPoint}
            onStartPatternSampling={startSamplingPattern}
            onCancelSamplingPattern={cancelSamplingPattern}
            onPatternSampleBoxCompleted={handleSampleBoxDrawn}
            isAdjustingSampleBox={isAdjustingSampleBox}
            provisionalSquareBox={provisionalSquareBox}
            onUpdateProvisionalSquareBox={setProvisionalSquareBox}
            onConfirmProvisionalSampleBox={confirmProvisionalSampleBox}
            onCancelProvisionalSampleBox={cancelProvisionalSampleBox}
            detectedPatternMatches={detectedPatternMatches}
            onDismissPatternMatch={dismissPatternMatch}
            onWallClick={(wallId, e) => {
              const isMulti = Boolean(e?.shiftKey || e?.ctrlKey || e?.metaKey || isMultiSelectMode);
              toggleSelectEntity({ type: 'wall', id: wallId }, isMulti);
            }}
            onWallDoubleClick={(wallId) => useWallElevationStore.getState().openElevation(wallId)}
            onOpeningClick={(openingId) => setSelectedEntity({ type: 'opening', id: openingId })}
            onSpaceClick={(spaceId) => {
              setSelectedEntity({ type: 'space', id: spaceId });
              if (!isDesktop) {
                setEditingSpaceId(spaceId);
              }
            }}
            onColumnClick={(colId) => setSelectedEntity({ type: 'column', id: colId })}
            onBeamClick={(beamId) => setSelectedEntity({ type: 'beam', id: beamId })}
            onElectricalElementClick={(elementId, isMultiSelect) => {
              if (isMultiSelect) {
                toggleSelectEntity({ type: 'electrical_element', id: elementId }, true);
                return;
              }
              if (!isConnectingConduit && selectedEntity?.type === 'electrical_element' && selectedEntity.id === elementId) {
                setShowElementModal(true);
              } else {
                handleElectricalElementClick(elementId);
              }
            }}
            onElectricalElementDoubleClick={(elementId) => {
              if (!isConnectingConduit) {
                handleElectricalElementClick(elementId);
                setShowElementModal(true);
              } else {
                handleElectricalElementClick(elementId);
              }
            }}
            onPanelClick={(panelId, isMultiSelect) => {
              if (isMultiSelect) {
                toggleSelectEntity({ type: 'panel', id: panelId }, true);
                return;
              }
              if (isConnectingConduit) {
                handleElectricalElementClick(panelId);
              } else if (selectedEntity?.type === 'panel' && selectedEntity.id === panelId) {
                setShowCircuitsModal(true);
              } else {
                handleElectricalElementClick(panelId);
              }
            }}
            onPanelDoubleClick={(panelId) => {
              if (!isConnectingConduit) {
                handleElectricalElementClick(panelId);
                setShowCircuitsModal(true);
              } else {
                handleElectricalElementClick(panelId);
              }
            }}
            onCanvasClick={handleCanvasClick}
            isArchitectureLocked={isArchitectureLocked}
            onToggleLockArchitecture={() => setIsArchitectureLocked((prev) => !prev)}
            isSnapEnabled={isSnapEnabled}
            onToggleSnap={toggleSnap}
            getPlacingSnapPoint={getPlacingSnapPoint}
            patternSamplingMode={samplingMode}
            onAutoPatternSampleAtPoint={executeAutoSampleAtPoint}
          />

          {/* Indicador de muestreo de símbolo activo */}
          {isSamplingPattern && !isAdjustingSampleBox && (
            <div className="absolute top-20 left-1/2 -translate-x-1/2 z-30 bg-slate-900/95 backdrop-blur-md text-white px-4 py-2 rounded-2xl shadow-xl border border-cyan-500/60 flex flex-wrap items-center justify-center gap-2.5 text-xs animate-in fade-in slide-in-from-top-2 pointer-events-auto">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping" />

              {/* Selector de modo: Automuestreo vs Recuadro manual */}
              <div className="flex items-center bg-slate-800 p-0.5 rounded-xl border border-slate-700">
                <button
                  type="button"
                  onClick={() => setSamplingMode('auto')}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                    samplingMode === 'auto'
                      ? 'bg-cyan-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Captura automática con 1 clic centrada en el baricentro del símbolo"
                >
                  🎯 Auto (1 clic)
                </button>
                <button
                  type="button"
                  onClick={() => setSamplingMode('box')}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                    samplingMode === 'box'
                      ? 'bg-cyan-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Recuadro manual dibujado con el cursor"
                >
                  ⬚ Recuadro
                </button>
              </div>

              <span className="font-semibold text-cyan-200">
                {samplingMode === 'auto'
                  ? positiveExemplars.length > 0
                    ? `🎯 Clic sobre otro símbolo para sumar muestra #${positiveExemplars.length + 1}`
                    : '🎯 Hacé 1 clic sobre el símbolo en el plano para auto-muestrearlo'
                  : isAddingSample && positiveExemplars.length > 0
                    ? `🎯 Sello Muestra #${positiveExemplars.length + 1}: Clic para estampar con auto-centrado`
                    : 'Dibujá un recuadro sobre el símbolo base en el plano...'}
              </span>

              {samplingMode === 'box' && isAddingSample && positiveExemplars.length > 0 && (
                <div className="flex items-center gap-1 bg-slate-800 px-2 py-0.5 rounded-xl border border-slate-700 text-[11px]">
                  <span className="text-slate-400 text-[10px]">Giro:</span>
                  <button
                    type="button"
                    onClick={cycleStencilRotation}
                    className="text-cyan-300 hover:text-white font-bold px-1.5 py-0.5 rounded hover:bg-slate-700 transition-colors cursor-pointer"
                    title="Rotar 90° (atajo: tecla R o barra espaciadora)"
                  >
                    ↷ {stencilRotationDeg}°
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={cancelSamplingPattern}
                className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg border border-slate-700 text-[11px] cursor-pointer ml-1"
              >
                Cancelar
              </button>
            </div>
          )}

          {/* Indicador de procesamiento de autovalores en mapa de bits */}
          {isDetectingPatterns && (
            <div className="absolute top-20 left-1/2 -translate-x-1/2 z-30 bg-slate-900/95 backdrop-blur-md text-white px-4 py-2 rounded-2xl shadow-xl border border-cyan-500/50 flex items-center gap-2.5 text-xs font-semibold animate-pulse pointer-events-none">
              <span className="text-cyan-400">⏳</span>
              <span>Buscando patrones, autovalores y correlación gráfica...</span>
            </div>
          )}

          {/* Barra interactiva de control cuando hay muestras o patrones activos */}
          {positiveExemplars.length > 0 && (
            <div className={`absolute left-1/2 -translate-x-1/2 z-30 bg-slate-900/95 backdrop-blur-md text-white px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl shadow-2xl border border-cyan-500/50 flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-xs animate-in fade-in slide-in-from-bottom-3 pointer-events-auto max-w-[95vw] ${
              isDesktop ? 'bottom-6' : 'bottom-40'
            }`}>
              {/* Badge de cantidad detectada y ejemplares */}
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${detectedPatternMatches.length > 0 ? 'bg-cyan-400 animate-ping' : 'bg-slate-500'}`} />
                <span className="font-bold text-cyan-200 whitespace-nowrap">
                  {detectedPatternMatches.length} {detectedPatternMatches.length === 1 ? 'detectado' : 'detectados'}
                </span>
                {(positiveExemplars.length > 1 || negativeExemplars.length > 0) && (
                  <span className="text-[10px] text-slate-400 bg-slate-800/90 px-1.5 py-0.5 rounded-md border border-slate-700">
                    {positiveExemplars.length} {positiveExemplars.length === 1 ? 'muestra' : 'muestras'}
                    {negativeExemplars.length > 0 ? ` · ${negativeExemplars.length} desc.` : ''}
                  </span>
                )}

                {/* Badge de Pureza Espectral SVD y Umbral Dinámico */}
                {svdConsensus && (
                  <div className="flex items-center gap-1.5 bg-slate-800/90 px-2 py-0.5 rounded-xl border border-emerald-500/40 text-[11px]">
                    <span className="text-emerald-400 font-bold text-[10px]">✨ SVD:</span>
                    <span className="text-emerald-200 text-[10px] font-mono" title="Relación de energía del primer autovector (pureza estructural)">
                      {Math.round(svdConsensus.purityRatio * 100)}% puro
                    </span>
                    {svdConsensus.suggestedThreshold && (
                      <button
                        type="button"
                        onClick={() => setSimilarityThreshold(svdConsensus.suggestedThreshold)}
                        className="text-[10px] text-cyan-300 hover:text-white bg-slate-700/90 hover:bg-slate-600 px-1.5 py-0.5 rounded font-mono transition-colors cursor-pointer"
                        title="Aplicar umbral auto-calibrado derivado de las muestras"
                      >
                        Auto {Math.round(svdConsensus.suggestedThreshold * 100)}%
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Control deslizante interactivo de Sensibilidad */}
              <div className="flex items-center gap-2 bg-slate-800/80 px-2.5 py-1 rounded-xl border border-slate-700/80">
                <span className="text-[11px] text-slate-300 font-medium whitespace-nowrap">
                  Sensibilidad: <strong className="text-cyan-300">{Math.round(similarityThreshold * 100)}%</strong>
                </span>
                <input
                  type="range"
                  min={40}
                  max={90}
                  step={5}
                  value={Math.round(similarityThreshold * 100)}
                  onChange={(e) => setSimilarityThreshold(Number(e.target.value) / 100)}
                  className="w-16 sm:w-24 accent-cyan-400 cursor-pointer h-1.5 bg-slate-700 rounded-lg"
                  title={`Sensibilidad de detección: ${Math.round(similarityThreshold * 100)}%`}
                />
              </div>

              {/* Botón para agregar otra muestra con el esténcil rígido */}
              <button
                type="button"
                onClick={() => startSamplingPattern(true)}
                className={`px-2.5 py-1 rounded-xl border transition-all flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                  isSamplingPattern && isAddingSample
                    ? 'bg-cyan-700 text-white border-cyan-400 shadow-md ring-1 ring-cyan-400'
                    : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 hover:text-white border-cyan-500/40'
                }`}
                title="Estampar otra muestra con el esténcil fijo y auto-centrado para reforzar el consenso por SVD"
              >
                <span>＋ Sello muestra ({positiveExemplars.length + 1})</span>
              </button>

              {/* Botón para deshacer última muestra si se tomó por error */}
              {positiveExemplars.length > 1 && (
                <button
                  type="button"
                  onClick={undoLastPositiveExemplar}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-white rounded-xl border border-amber-500/40 transition-colors text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                  title="Descartar la última muestra agregada y volver a la muestra anterior"
                >
                  <span>↶ Deshacer muestra</span>
                </button>
              )}

              {/* Botón de emplazamiento masivo */}
              {detectedPatternMatches.length > 0 && selectedSymbolId && (
                <button
                  type="button"
                  onClick={() => {
                    const assignedCircuit = project.circuits[0]?.id || null;
                    convertMatchesToElectricalElements(selectedSymbolId, assignedCircuit);
                  }}
                  className="px-3 py-1 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <span>⚡ Emplazar {detectedPatternMatches.length} bocas</span>
                </button>
              )}

              {detectedPatternMatches.length > 0 && !selectedSymbolId && (
                <span className="text-slate-400 text-[11px] hidden lg:inline">
                  (Elegí un símbolo en la paleta para emplazar)
                </span>
              )}

              <button
                type="button"
                onClick={clearPatternMatches}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl border border-slate-700 transition-colors text-[11px] cursor-pointer whitespace-nowrap"
              >
                ✕ Limpiar
              </button>
            </div>
          )}
        </main>

        {/* Inspector Contextual Derecho (Visible solo en Escritorio cuando hay selección) */}
        {isDesktop && (
          <DesktopInspectorDrawer
            editingConduitRouteId={editingConduitRouteId}
            onStartEditingConduitRoute={startEditingConduitRoute}
            onFinishEditingConduitRoute={finishEditingConduitRoute}
            onStartRedesigningConduitRoute={startRedesigningConduitRoute}
            onUndoEditingConduitWaypoint={undoEditingConduitWaypoint}
            onStartDrawingOverhang={startDrawingOverhang}
            onStartMovingSpace={startMovingSpace}
            onOpenCircuits={() => setShowCircuitsModal(true)}
          />
        )}
      </div>

      {/* 3. En Móvil: Botonera Ergonómica Inferior en Zona del Pulgar */}
      {!isDesktop && (
        <ThumbSurveyDock
          relativeTurn={relativeTurn}
          onSelectTurn={setRelativeTurn}
          customAngle={customAngleDeg}
          onChangeCustomAngle={setCustomAngleDeg}
          currentDistance={currentDistanceInput}
          onChangeDistance={setCurrentDistanceInput}
          wallJustification={wallJustification}
          onChangeJustification={setWallJustification}
          onCommitWall={() => commitWall()}
          selectedSymbolId={selectedSymbolId}
          onSelectSymbol={(symId) => {
            setSelectedSymbolId(symId);
            resetPlacingTemplate();
            sequence.resetSequence();
            if (symId) {
              const sym = getSymbolById(symId);
              if (sym?.categoria === 'tableros') {
                sequence.setPrefix('TP');
              } else if (symId.includes('toma') || symId.includes('enchufe')) {
                sequence.setPrefix('TUG');
              } else if (symId.includes('techo') || symId.includes('aplique')) {
                sequence.setPrefix('B');
              }
            }
          }}
          isConnectingConduit={isConnectingConduit}
          onToggleConnectConduit={() => setIsConnectingConduit(!isConnectingConduit)}
          onOpenCircuits={() => setShowCircuitsModal(true)}
          onOpenSchematicBuilder={() => setShowSchematicBuilderModal(true)}
          pendingConduitStartId={pendingConduitStartId}
          pendingConduitWaypoints={pendingConduitWaypoints}
          onUndoConduitWaypoint={undoLastConduitWaypoint}
          onClearConduitWaypoints={clearConduitWaypoints}
          onBreakConduitChain={breakConduitChain}
          onCancelConnectingConduit={cancelConduitConnection}
          onCommitConduitWithTerminalReference={() => commitConduitWithTerminalReference()}
          sequenceRoutingMode={sequence.routingMode}
          onChangeSequenceRoutingMode={sequence.setRoutingMode}
          sequenceRoutingPlane={sequence.routingPlane}
          onChangeSequenceRoutingPlane={sequence.setRoutingPlane}
          chainConnectConduits={sequence.chainConnectConduits}
          onChangeChainConnectConduits={sequence.setChainConnectConduits}
          sequenceVerificationStatus={sequence.verificationStatus}
          onChangeSequenceVerificationStatus={sequence.setVerificationStatus}
          sequencePrefix={sequence.prefix}
          onChangeSequencePrefix={sequence.setPrefix}
          sequenceCircuitId={sequence.circuitId}
          onChangeSequenceCircuitId={sequence.setCircuitId}
          autoConnectConduits={sequence.autoConnectConduits}
          onToggleAutoConnectConduits={sequence.setAutoConnectConduits}
          nextSuggestedLabel={sequence.nextSuggestedLabel}
          onClosePlacingSymbol={() => {
            setSelectedSymbolId(null);
            resetPlacingTemplate();
            sequence.resetSequence();
          }}
          editingConduitRouteId={editingConduitRouteId}
          onStartEditingConduitRoute={startEditingConduitRoute}
          onFinishEditingConduitRoute={finishEditingConduitRoute}
          onStartRedesigningConduitRoute={startRedesigningConduitRoute}
          onUndoEditingConduitWaypoint={undoEditingConduitWaypoint}
        />
      )}

      {/* 4. Modales de Empalme en T y Aberturas (para Móvil) */}
      <SurveyActionSheets
        showTeeModal={showTeeModal}
        onCloseTeeModal={() => setShowTeeModal(false)}
        showOpeningModal={showOpeningModal}
        onCloseOpeningModal={() => setShowOpeningModal(false)}
      />

      {/* Modales cargados bajo demanda (Code-Splitting) */}
      <Suspense fallback={null}>
        {editingSpaceId && (
          <SpaceEditModal
            key={editingSpaceId}
            spaceId={editingSpaceId}
            onClose={() => {
              setEditingSpaceId(null);
              setSelectedEntity(null);
            }}
            onStartDrawingOverhang={(spaceId) => {
              setEditingSpaceId(null);
              startDrawingOverhang(spaceId);
            }}
            onStartMovingSpace={(spaceId, anchorPreset) => {
              setEditingSpaceId(null);
              startMovingSpace(spaceId, anchorPreset);
            }}
          />
        )}

        {showComputoModal && (
          <ComputoModal isOpen={showComputoModal} onClose={() => setShowComputoModal(false)} />
        )}

        {showSchematicBuilderModal && (
          <SchematicBuilderModal
            isOpen={showSchematicBuilderModal}
            onClose={() => setShowSchematicBuilderModal(false)}
          />
        )}

        {showDataGridModal && (
          <SurveyDataGridModal
            isOpen={showDataGridModal}
            onClose={() => setShowDataGridModal(false)}
          />
        )}

        {showMainMenu && (
          <MainMenuModal
            isOpen={showMainMenu}
            onClose={() => setShowMainMenu(false)}
            onOpenSettings={() => setShowSettingsModal(true)}
            onOpenExport={() => setShowExportModal(true)}
            onOpenBlueprintPrint={() => setShowBlueprintPrintModal(true)}
            onOpenComputo={() => setShowComputoModal(true)}
            onOpenCircuits={() => setShowCircuitsModal(true)}
            onOpenElectricalReport={() => setShowElectricalReportModal(true)}
            onOpenBatchSelect={() => setShowBatchSelectModal(true)}
            onOpenVoiceAssistant={() => voiceAssistant.setIsModalOpen(true)}
            onOpenSchematicBuilder={() => setShowSchematicBuilderModal(true)}
            onOpenDataGrid={() => setShowDataGridModal(true)}
            hasUnderlay={Boolean(activeUnderlay)}
            onLoadUnderlay={handleLoadUnderlayFile}
            onOpenPlanCameraCapture={() => setShowPlanCameraCaptureModal(true)}
            onStartUnderlayCalibration={startUnderlayCalibration}
            onOpenAdjustUnderlay={openUnderlayAdjustModal}
            onRemoveUnderlay={removeUnderlaySheet}
            isOnline={pwa.isOnline}
            isInstallable={pwa.isInstallable}
            isInstalled={pwa.isInstalled}
            isIos={pwa.isIos}
            hasUpdate={pwa.hasUpdate}
            onInstall={pwa.installApp}
            onRefresh={pwa.refreshApp}
          />
        )}

        {showCalibrationModal && (
          <UnderlayCalibrationModal
            isOpen={showCalibrationModal}
            initialDistanceM={measuredDistanceWorldM}
            suggestedDeskewDeg={suggestedDeskewDeg}
            onConfirm={confirmUnderlayCalibration}
            onClose={cancelUnderlayCalibration}
          />
        )}

        {showPdfPagePicker && (
          <PdfPagePickerModal
            isOpen={showPdfPagePicker}
            fileName={pendingPdfFileName}
            totalPages={pdfTotalPages}
            pages={pdfPagePreviews}
            onSelectPage={selectPdfPage}
            onClose={cancelPdfPagePicker}
          />
        )}

        {showUnderlayAdjustModal && (
          <UnderlayAdjustModal
            isOpen={showUnderlayAdjustModal}
            underlaySheet={activeUnderlay}
            isTransforming={isTransformingUnderlay}
            onClose={closeUnderlayAdjustModal}
            onApply={applyUnderlayAdjustments}
          />
        )}

        {showPlanCameraCaptureModal && (
          <PlanCameraCaptureModal
            isOpen={showPlanCameraCaptureModal}
            onClose={() => setShowPlanCameraCaptureModal(false)}
            onPlanReady={handleLoadUnderlayFile}
          />
        )}
      </Suspense>

      {/* Overlay de carga al procesar PDF o Imagen */}
      {isLoadingUnderlayFile && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-50 pointer-events-auto">
          <div className="bg-white px-6 py-4 rounded-2xl shadow-xl border border-slate-200 flex items-center gap-3">
            <div className="w-5 h-5 border-2 border-sky-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-sm font-semibold text-slate-800">Cargando y procesando plano de fondo...</span>
          </div>
        </div>
      )}

      {/* Notificación de error de plano de fondo */}
      {underlayErrorMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-red-600 text-white px-4 py-2 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-3">
          <span>{underlayErrorMessage}</span>
          <button
            type="button"
            onClick={() => setUnderlayErrorMessage(null)}
            className="text-white hover:text-red-200 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      <Suspense fallback={null}>
        {showSettingsModal && (
          <ProjectSettingsModal
            isOpen={showSettingsModal}
            onClose={() => setShowSettingsModal(false)}
          />
        )}

        {showExportModal && (
          <ExportModal
            isOpen={showExportModal}
            onClose={() => setShowExportModal(false)}
            onOpenComputo={() => setShowComputoModal(true)}
            onOpenElectricalReport={() => setShowElectricalReportModal(true)}
            onOpenBlueprintPrint={() => setShowBlueprintPrintModal(true)}
          />
        )}

        {showBlueprintPrintModal && (
          <BlueprintPrintModal
            isOpen={showBlueprintPrintModal}
            onClose={() => setShowBlueprintPrintModal(false)}
          />
        )}

        {showElectricalReportModal && (
          <ElectricalReportModal
            isOpen={showElectricalReportModal}
            onClose={() => setShowElectricalReportModal(false)}
          />
        )}

        {showElementModal && selectedElectricalElement && (
          <ElectricalElementModal
            element={selectedElectricalElement}
            isOpen={true}
            onClose={() => setShowElementModal(false)}
          />
        )}

        {showConduitModal && selectedConduit && (
          <ConduitModal
            conduit={selectedConduit}
            isOpen={true}
            onClose={() => setShowConduitModal(false)}
          />
        )}

        {showBranchModal && (
          <BranchEditModal
            isOpen={showBranchModal}
            onClose={() => setShowBranchModal(false)}
          />
        )}

        {showCircuitsModal && (
          <CircuitsModal
            isOpen={showCircuitsModal}
            onClose={() => setShowCircuitsModal(false)}
          />
        )}

        {showBatchSelectModal && (
          <BatchSelectModal
            isOpen={showBatchSelectModal}
            onClose={() => setShowBatchSelectModal(false)}
            onProceedToInspector={() => setShowBulkEditModal(true)}
          />
        )}

        {showBulkEditModal && (
          <BulkEditModal
            isOpen={showBulkEditModal}
            onClose={() => setShowBulkEditModal(false)}
          />
        )}

        {isWallElevationOpen && <WallElevationModal />}

        {isCeilingPlanOpen && <CeilingPlanModal />}

        {showVerticalPortalModal && selectedVerticalPortal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Propiedades de Portal Vertical"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowVerticalPortalModal(false);
            }}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-in fade-in duration-150"
          >
            <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-3 shadow-2xl">
              <VerticalPortalInspectorPanel
                portal={selectedVerticalPortal}
                levels={project.levels}
                onUpdatePortal={updateVerticalPortal}
                onDeletePortal={(id) => {
                  deleteVerticalPortal(id);
                  setShowVerticalPortalModal(false);
                }}
                onClose={() => setShowVerticalPortalModal(false)}
              />
            </div>
          </div>
        )}
      </Suspense>

      {/* 16. Modal y Toast de Voz en Lenguaje Natural (accesible desde barra superior, menú y Ctrl+K) */}
      <Suspense fallback={null}>
        <VoiceAssistantModal
          isOpen={voiceAssistant.isModalOpen}
          onClose={() => voiceAssistant.setIsModalOpen(false)}
          inputText={voiceAssistant.inputText}
          setInputText={voiceAssistant.setInputText}
          isProcessing={voiceAssistant.isProcessing}
          engineMode={voiceAssistant.engineMode}
          setEngineMode={voiceAssistant.setEngineMode}
          llmStatus={voiceAssistant.llmStatus}
          llmProgress={voiceAssistant.llmProgress}
          lastResult={voiceAssistant.lastResult}
          speech={voiceAssistant.speech}
          spaces={voiceAssistant.spaces}
          targetSpaceId={voiceAssistant.targetSpaceId}
          onSelectSpace={voiceAssistant.setTargetSpaceId}
          onExecute={voiceAssistant.executeCommand}
          onInitLocalModel={voiceAssistant.initLocalModel}
          availableModels={voiceAssistant.availableModels}
          selectedModelId={voiceAssistant.selectedModelId}
          onSelectModel={voiceAssistant.setSelectedModelId}
          selectedModel={voiceAssistant.selectedModel}
        />
      </Suspense>

      <VoiceConfirmationToast
        pending={voiceAssistant.pendingConfirmation}
        onConfirm={voiceAssistant.confirmPending}
        onDiscard={voiceAssistant.discardPending}
      />

      <AppDialogHost />
    </div>
  );
}

export default App;
