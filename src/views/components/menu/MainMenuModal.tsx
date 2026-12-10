/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: MainMenuModal.tsx
 * Menú Principal Desplegable / Drawer (Contexto de Gestión y Archivo).
 * Agrupa operaciones globales evitando ruido visual sobre el lienzo CAD.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useRef, useState } from 'react';
import { useProjectStore } from '../../../viewmodels/useProjectStore';
import { confirmAction, notifyMessage, promptText } from '../../../viewmodels/useDialogStore';
import { downloadProjectJson, parseProjectJson } from '../../../services/projectBackupService';
import { ProjectManagerModal } from './ProjectManagerModal';
import {
  FolderPlus,
  Save,
  FolderOpen,
  FolderKanban,
  Share2,
  Settings,
  X,
  Building2,
  Zap,
  ChevronRight,
  FileImage,
  Ruler,
  Trash2,
  Layers,
  Sliders,
  Filter,
  Mic,
  Wifi,
  WifiOff,
  DownloadCloud,
  Smartphone,
  RefreshCw,
  Printer,
  LayoutGrid,
  Table2,
  Camera
} from 'lucide-react';

interface MainMenuModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onOpenExport: () => void;
  onOpenBlueprintPrint?: () => void;
  onOpenComputo: () => void;
  onOpenCircuits?: () => void;
  onOpenElectricalReport?: () => void;
  onOpenBatchSelect?: () => void;
  onOpenVoiceAssistant?: () => void;
  onOpenSchematicBuilder?: () => void;
  onOpenDataGrid?: () => void;
  hasUnderlay?: boolean;
  onLoadUnderlay?: (file: File) => void;
  onOpenPlanCameraCapture?: () => void;
  onStartUnderlayCalibration?: () => void;
  onOpenAdjustUnderlay?: () => void;
  onRemoveUnderlay?: () => void;
  isOnline?: boolean;
  isInstallable?: boolean;
  isInstalled?: boolean;
  isIos?: boolean;
  hasUpdate?: boolean;
  onInstall?: () => void;
  onRefresh?: () => void;
}

export const MainMenuModal: React.FC<MainMenuModalProps> = ({
  isOpen,
  onClose,
  onOpenSettings,
  onOpenExport,
  onOpenBlueprintPrint,
  onOpenComputo,
  onOpenCircuits,
  onOpenElectricalReport,
  onOpenBatchSelect,
  onOpenVoiceAssistant,
  onOpenSchematicBuilder,
  onOpenDataGrid,
  hasUnderlay = false,
  onLoadUnderlay,
  onOpenPlanCameraCapture,
  onStartUnderlayCalibration,
  onOpenAdjustUnderlay,
  onRemoveUnderlay,
  isOnline = true,
  isInstallable = false,
  isInstalled = false,
  isIos = false,
  hasUpdate = false,
  onInstall,
  onRefresh
}) => {
  const { project, loadProject, createNewProject } = useProjectStore();
  const [isProjectManagerOpen, setIsProjectManagerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const underlayFileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen && !isProjectManagerOpen) return null;

  const handleNewProject = async () => {
    const name = await promptText({
      title: 'Nuevo relevamiento',
      message: 'Ingresa el nombre de la nueva obra:',
      defaultValue: 'Nuevo Relevamiento',
      placeholder: 'Ej: PH Palermo — PB',
      confirmLabel: 'Crear obra'
    });
    if (name !== null) {
      createNewProject(name.trim() || 'Nuevo Relevamiento');
      onClose();
    }
  };

  const handleDownloadBackup = () => {
    downloadProjectJson(project);
    onClose();
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const imported = parseProjectJson(text);
        loadProject(imported);
        notifyMessage('Proyecto cargado exitosamente.', 'success');
        onClose();
      } catch (err: unknown) {
        notifyMessage(err instanceof Error ? err.message : 'Error al procesar el archivo JSON.', 'error');
      }
    };
    reader.readAsText(file);
    // Limpiar input para permitir recargar el mismo archivo
    e.target.value = '';
  };

  const activeLevelName =
    project.levels.find((l) => l.id === project.activeLevelId)?.name ||
    project.levels[0]?.name ||
    'Planta Baja';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Menú principal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-in fade-in duration-150"
    >
      <div className="bg-white w-full sm:max-w-md max-h-[92vh] sm:max-h-[85vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 animate-in slide-in-from-bottom sm:zoom-in-95">
        {/* Cabecera */}
        <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-slate-900 text-white rounded-2xl shadow-sm">
              <Building2 size={22} />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base leading-tight">
                {project.meta.name || 'RelevadorBIM'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {activeLevelName} · {project.walls.length} muros · {project.electricalElements.length} bocas
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú principal"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Cuerpo con Opciones Agrupadas */}
        <div className="p-4 overflow-y-auto space-y-4 text-xs">
          {/* Input oculto para cargar archivos JSON */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.bim"
            className="hidden"
            onChange={handleImportFile}
          />

          {/* 1. SECCIÓN PROYECTO / ARCHIVO */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              📁 Proyecto y Archivo
            </span>

            <button
              type="button"
              onClick={() => setIsProjectManagerOpen(true)}
              className="w-full flex items-center justify-between p-3 bg-gradient-to-r from-blue-50 to-indigo-50/50 hover:from-blue-100 hover:to-indigo-100 rounded-2xl border border-blue-200 transition-all text-left cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-600 text-white rounded-xl shadow-xs">
                  <FolderKanban size={16} />
                </div>
                <div>
                  <div className="font-bold text-blue-900">Mis Obras y Proyectos</div>
                  <div className="text-[11px] text-blue-600/80">Gestionar relevamientos en este dispositivo</div>
                </div>
              </div>
              <ChevronRight size={16} className="text-blue-500" />
            </button>

            <button
              type="button"
              onClick={handleNewProject}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-slate-700 rounded-xl border border-slate-200 shadow-xs">
                  <FolderPlus size={16} />
                </div>
                <div>
                  <div className="font-bold text-slate-800">Nuevo Relevamiento</div>
                  <div className="text-[11px] text-slate-500">Comenzar un plano desde cero</div>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </button>

            <button
              type="button"
              onClick={handleDownloadBackup}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-blue-600 rounded-xl border border-slate-200 shadow-xs">
                  <Save size={16} />
                </div>
                <div>
                  <div className="font-bold text-slate-800">Guardar Respaldo (.json)</div>
                  <div className="text-[11px] text-slate-500">Descargar copia completa del proyecto</div>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-amber-600 rounded-xl border border-slate-200 shadow-xs">
                  <FolderOpen size={16} />
                </div>
                <div>
                  <div className="font-bold text-slate-800">Abrir / Cargar Proyecto</div>
                  <div className="text-[11px] text-slate-500">Importar archivo .bim.json guardado</div>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </button>

            {/* Input oculto para cargar lámina de plano (PNG, JPG, PDF) */}
            <input
              ref={underlayFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && onLoadUnderlay) {
                  onLoadUnderlay(file);
                  onClose();
                }
                e.target.value = '';
              }}
            />

            {/* Armador Rápido de Esquema (Precisión Incremental) */}
            {onOpenSchematicBuilder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSchematicBuilder();
                }}
                className="w-full flex items-center justify-between p-3 bg-blue-50/80 hover:bg-blue-100/80 rounded-2xl border border-blue-200 transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-600 text-white rounded-xl shadow-xs">
                    <LayoutGrid size={16} />
                  </div>
                  <div>
                    <div className="font-bold text-blue-950">Armador Rápido de Esquema</div>
                    <div className="text-[11px] text-blue-700">
                      Planilla de ambientes conectados + bocas para cotizar en minutos
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-blue-400" />
              </button>
            )}

            {/* Cargar / Cambiar Plano de Fondo */}
            <button
              type="button"
              onClick={() => underlayFileInputRef.current?.click()}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-sky-600 rounded-xl border border-slate-200 shadow-xs">
                  <FileImage size={16} />
                </div>
                <div>
                  <div className="font-bold text-slate-800">
                    {hasUnderlay ? 'Cambiar Plano de Fondo' : 'Cargar Plano de Fondo'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Imagen (PNG, JPG) o PDF para relevar
                  </div>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </button>

            {onOpenPlanCameraCapture && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPlanCameraCapture();
                }}
                className="w-full flex items-center justify-between p-3 bg-sky-50/70 hover:bg-sky-100/70 rounded-2xl border border-sky-200 transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-sky-600 text-white rounded-xl shadow-xs">
                    <Camera size={16} />
                  </div>
                  <div>
                    <div className="font-bold text-sky-950">Fotografiar Plano / Croquis</div>
                    <div className="text-[11px] text-sky-700">
                      Cámara con corrección de perspectiva (4 esquinas → Calco)
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-sky-400" />
              </button>
            )}

            {hasUnderlay && (
              <div className="space-y-1.5 pt-1">
                <div className="flex gap-2">
                  {onOpenAdjustUnderlay && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAdjustUnderlay();
                      }}
                      className="flex-1 py-2 px-3 bg-sky-50 hover:bg-sky-100 text-sky-700 font-semibold rounded-xl text-[11px] border border-sky-200 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Sliders size={13} />
                      Rotar / Recortar
                    </button>
                  )}
                  {onStartUnderlayCalibration && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartUnderlayCalibration();
                      }}
                      className="flex-1 py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-[11px] border border-slate-200 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Ruler size={13} />
                      Calibrar (2 clics)
                    </button>
                  )}
                </div>
                {onRemoveUnderlay && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Quitar plano de fondo',
                        message: '¿Deseas quitar el plano de fondo de este nivel?',
                        confirmLabel: 'Quitar'
                      });
                      if (ok) {
                        onRemoveUnderlay();
                        onClose();
                      }
                    }}
                    className="w-full py-1.5 px-3 bg-red-50 hover:bg-red-100 text-red-600 font-semibold rounded-xl text-[11px] border border-red-200 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Trash2 size={13} />
                    Quitar Plano de Fondo
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 2. SECCIÓN EXPORTACIONES */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              📤 Salidas Técnicas y Cómputo
            </span>

            {onOpenDataGrid && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDataGrid();
                }}
                className="w-full flex items-center justify-between p-3 bg-indigo-50/70 hover:bg-indigo-100/70 rounded-2xl border border-indigo-200 transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-indigo-600 text-white rounded-xl shadow-xs">
                    <Table2 size={16} />
                  </div>
                  <div>
                    <div className="font-bold text-indigo-950">Planilla Rápida de Datos</div>
                    <div className="text-[11px] text-indigo-700">
                      Edición tabular inline de ambientes, bocas, cañerías y circuitos
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-indigo-400" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBlueprintPrint?.();
              }}
              className="w-full flex items-center justify-between p-3 bg-blue-50/70 hover:bg-blue-100/70 rounded-2xl border border-blue-200 transition-all text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-600 text-white rounded-xl shadow-xs">
                  <Printer size={16} />
                </div>
                <div>
                  <div className="font-bold text-blue-950">Imprimir Lámina de Obra (PDF)</div>
                  <div className="text-[11px] text-blue-700">Plano reglamentario con carátula y cuadro AEA</div>
                </div>
              </div>
              <ChevronRight size={16} className="text-blue-400" />
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenExport();
              }}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-emerald-600 rounded-xl border border-slate-200 shadow-xs">
                  <Share2 size={16} />
                </div>
                <div>
                  <div className="font-bold text-slate-800">Exportar (CAD DXF / CSV / JSON)</div>
                  <div className="text-[11px] text-slate-500">AutoCAD 2D, planillas y respaldos</div>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenComputo();
              }}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-amber-600 rounded-xl border border-slate-200 shadow-xs">
                  <Zap size={16} />
                </div>
                <div>
                  <div className="font-bold text-slate-800">Cómputo Métrico IEBA</div>
                  <div className="text-[11px] text-slate-500">Resumen y enlace con Cotizador IEBA</div>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </button>

            {onOpenElectricalReport && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenElectricalReport();
                }}
                className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white text-blue-600 rounded-xl border border-slate-200 shadow-xs">
                    <Zap size={16} />
                  </div>
                  <div>
                    <div className="font-bold text-slate-800">Memoria y Cuadro de Cargas</div>
                    <div className="text-[11px] text-slate-500">Cálculo electromecánico AEA e impedancias</div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </button>
            )}
          </div>

          {/* 3. SECCIÓN CONFIGURACIÓN */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              ⚙️ Configuración y Catálogo
            </span>

            {onOpenCircuits && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCircuits();
                }}
                className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white text-blue-600 rounded-xl border border-slate-200 shadow-xs">
                    <Layers size={16} />
                  </div>
                  <div>
                    <div className="font-bold text-slate-800">Circuitos y Tableros</div>
                    <div className="text-[11px] text-slate-500">
                      {project.circuits?.length ?? 0} circuito(s) · {project.panels?.length ?? 1} tablero(s)
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </button>
            )}

            {onOpenBatchSelect && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBatchSelect();
                }}
                className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white text-indigo-600 rounded-xl border border-slate-200 shadow-xs">
                    <Filter size={16} />
                  </div>
                  <div>
                    <div className="font-bold text-slate-800">Filtro y Edición en Lote</div>
                    <div className="text-[11px] text-slate-500">
                      Selección masiva por circuito, caño o boca
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </button>
            )}

            {onOpenVoiceAssistant && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenVoiceAssistant();
                }}
                className="w-full flex items-center justify-between p-3 bg-cyan-50/70 hover:bg-cyan-100/80 rounded-2xl border border-cyan-200 transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white text-cyan-600 rounded-xl border border-cyan-200 shadow-xs">
                    <Mic size={16} />
                  </div>
                  <div>
                    <div className="font-bold text-slate-800">Asistente de Voz y Dictado</div>
                    <div className="text-[11px] text-slate-500">
                      Comandos en lenguaje natural (Ctrl+K)
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-slate-400" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="w-full flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-2xl border border-slate-200 transition-all text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-slate-700 rounded-xl border border-slate-200 shadow-xs">
                  <Settings size={16} />
                </div>
                <div>
                  <div className="font-bold text-slate-800">Configuración de la Obra</div>
                  <div className="text-[11px] text-slate-500">Datos de la obra y catálogo de materiales</div>
                </div>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </button>
          </div>

          {/* 4. SECCIÓN PWA / APLICACIÓN MÓVIL Y OFFLINE */}
          <div className="space-y-1.5 pt-1 border-t border-slate-200">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              📱 Aplicación Móvil & Offline (PWA)
            </span>

            {/* Estado de Conectividad */}
            <div
              className={`w-full flex items-center justify-between p-3 rounded-2xl border transition-all text-left ${
                isOnline
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50/70 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`p-2 rounded-xl border shadow-xs ${
                    isOnline
                      ? 'bg-white text-emerald-600 border-emerald-200'
                      : 'bg-white text-amber-600 border-amber-200'
                  }`}
                >
                  {isOnline ? <Wifi size={16} /> : <WifiOff size={16} />}
                </div>
                <div>
                  <div className="font-bold text-xs">
                    {isOnline ? 'Conexión a Internet Activa' : 'Modo Offline (Sin Conexión)'}
                  </div>
                  <div className="text-[11px] opacity-80">
                    {isOnline
                      ? 'Navegación y sincronización en línea activa'
                      : 'Operando 100% en almacenamiento local del dispositivo'}
                  </div>
                </div>
              </div>
            </div>

            {/* Actualización Disponible de la App */}
            {hasUpdate && (
              <button
                type="button"
                onClick={onRefresh}
                className="w-full flex items-center justify-between p-3 bg-blue-50 hover:bg-blue-100 rounded-2xl border border-blue-200 transition-all text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white text-blue-600 rounded-xl border border-blue-200 shadow-xs">
                    <RefreshCw size={16} className="animate-spin" />
                  </div>
                  <div>
                    <div className="font-bold text-blue-900 text-xs">Nueva versión disponible</div>
                    <div className="text-[11px] text-blue-700">Tocar para actualizar la aplicación</div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-blue-400" />
              </button>
            )}

            {/* Botón Instalar App (PWA Nativo) */}
            {isInstallable && !isInstalled && onInstall && (
              <button
                type="button"
                onClick={onInstall}
                className="w-full flex items-center justify-between p-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl shadow-sm transition-all text-left cursor-pointer active:scale-[0.98]"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white/20 text-white rounded-xl">
                    <DownloadCloud size={16} />
                  </div>
                  <div>
                    <div className="font-bold text-xs">Instalar RelevadorBIM (App)</div>
                    <div className="text-[11px] text-blue-100">
                      Acceso directo en inicio, pantalla completa y 100% offline
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} className="text-white/70" />
              </button>
            )}

            {/* Indicador de App ya instalada */}
            {isInstalled && (
              <div className="w-full flex items-center gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-200 text-left">
                <div className="p-2 bg-white text-blue-600 rounded-xl border border-slate-200 shadow-xs">
                  <Smartphone size={16} />
                </div>
                <div>
                  <div className="font-bold text-slate-800 text-xs">Aplicación Instalada</div>
                  <div className="text-[11px] text-slate-500">
                    Modo autónomo PWA activo en este dispositivo
                  </div>
                </div>
              </div>
            )}

            {/* Guía rápida para iOS Safari */}
            {isIos && !isInstalled && (
              <div className="w-full p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 leading-tight">
                💡 <span className="font-bold">Para instalar en iPhone/iPad:</span> Tocá el botón{' '}
                <span className="font-bold">Compartir</span> en Safari y seleccioná{' '}
                <span className="font-bold">&quot;Agregar a inicio&quot;</span>.
              </div>
            )}
          </div>
        </div>
      </div>

      <ProjectManagerModal
        isOpen={isProjectManagerOpen}
        onClose={() => setIsProjectManagerOpen(false)}
      />
    </div>
  );
};
