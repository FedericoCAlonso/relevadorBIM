/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: VoiceAssistantModal.tsx
 * Responsabilidad Única:
 * Modal y Drawer de dictado por voz y comandos en lenguaje natural.
 * Principio de Cero Ruido Contextual y Progressive Disclosure.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useRef, useEffect } from 'react';
import { Mic, MicOff, Send, X, Sparkles, Loader2, Cpu, Building2 } from 'lucide-react';
import type { UseSpeechRecognitionReturn } from '../../../viewmodels/useSpeechRecognition';
import type { WebLlmStatus, WebLlmProgress, NlpModelOption } from '../../../services/nlp/WebLlmExtractor';
import type { NaturalLanguageExecutionResult } from '../../../services/nlp/naturalLanguageTranslator';
import type { Space } from '../../../models/architecture/Space';

interface VoiceAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  inputText: string;
  setInputText: (text: string) => void;
  isProcessing: boolean;
  engineMode: 'hybrid' | 'llm_only';
  setEngineMode: (mode: 'hybrid' | 'llm_only') => void;
  llmStatus: WebLlmStatus;
  llmProgress: WebLlmProgress;
  lastResult: NaturalLanguageExecutionResult | null;
  speech: UseSpeechRecognitionReturn;
  spaces?: Space[];
  targetSpaceId?: string | null;
  onSelectSpace?: (id: string | null) => void;
  onExecute: (text: string) => void;
  onInitLocalModel: (modelId?: string) => void;
  availableModels?: readonly NlpModelOption[];
  selectedModelId?: string;
  onSelectModel?: (id: string) => void;
  selectedModel?: NlpModelOption;
}

const QUICK_SUGGESTIONS = [
  'Living comedor de 4 por 6',
  'Puerta en pared norte a 0.2m de pared este',
  'Dormitorio de 3.5x4 pegado a pared este',
  'Poné un toma doble a 1.20 en pared derecha',
  'Boca de techo centrada con circuito 1',
  'Conectar este toma con la boca de techo por losa',
  'Medición PAT 12.5 ohms'
];

export const VoiceAssistantModal: React.FC<VoiceAssistantModalProps> = ({
  isOpen,
  onClose,
  inputText,
  setInputText,
  isProcessing,
  engineMode,
  setEngineMode,
  llmStatus,
  llmProgress,
  lastResult,
  speech,
  spaces,
  targetSpaceId,
  onSelectSpace,
  onExecute,
  onInitLocalModel,
  availableModels,
  selectedModelId,
  onSelectModel,
  selectedModel
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputText.trim() && !isProcessing) {
      onExecute(inputText);
    }
  };

  const handleMicToggle = () => {
    if (speech.isListening) {
      speech.stopListening();
    } else {
      speech.startListening();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Asistente de Relevamiento"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in"
    >
      <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 sm:p-6 shadow-2xl text-slate-100 animate-in zoom-in-95">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Asistente de Relevamiento</h2>
              <p className="text-xs text-slate-400">Dictado o texto en lenguaje natural de obra</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar asistente de relevamiento"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            title="Cerrar (Esc)"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Selector de Ambiente de Trabajo Activo */}
        {spaces && spaces.length > 0 && onSelectSpace && (
          <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-950/60 px-3 py-1.5 border border-slate-800">
            <div className="flex items-center gap-2 text-slate-300">
              <Building2 className="h-4 w-4 text-cyan-400 shrink-0" />
              <span className="text-xs font-medium">Ambiente activo:</span>
            </div>
            <select
              value={targetSpaceId || ''}
              onChange={(e) => onSelectSpace(e.target.value ? e.target.value : null)}
              className="bg-slate-900 text-xs text-cyan-200 border border-slate-700 rounded-lg px-2.5 py-1 focus:outline-none focus:border-cyan-500 font-medium cursor-pointer max-w-[210px] sm:max-w-[240px] truncate"
              title="Ambiente sobre el que aplicarán las órdenes (aberturas, bocas, adosados)"
            >
              <option value="">✨ Auto (o según comando)</option>
              {spaces.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Selector de Modo de Interpretación */}
        <div className="mt-2.5 flex items-center justify-between rounded-xl bg-slate-950/60 p-1.5 border border-slate-800">
          <span className="text-[11px] font-medium text-slate-400 px-2">Motor:</span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setEngineMode('hybrid')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                engineMode === 'hybrid'
                  ? 'bg-cyan-600/90 text-white shadow-sm shadow-cyan-600/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
              title="Prioriza el motor instantáneo (<1ms) y usa IA como fallback"
            >
              ⚡ Híbrido (Rápido + IA)
            </button>
            <button
              type="button"
              onClick={() => {
                setEngineMode('llm_only');
                if (llmStatus === 'idle') onInitLocalModel(selectedModelId);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                engineMode === 'llm_only'
                  ? 'bg-cyan-600/90 text-white shadow-sm shadow-cyan-600/30'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
              title={`Interpreta todas las órdenes directamente con la IA local WebLLM (${selectedModel?.name || 'IA Local'})`}
            >
              🧠 Solo IA (WebLLM)
            </button>
          </div>
        </div>

        {/* Selector de Modelo IA cuando aplica */}
        {availableModels && availableModels.length > 0 && onSelectModel && (
          <div className="mt-2 flex items-center justify-between rounded-xl bg-slate-950/40 px-3 py-1.5 border border-slate-800/80">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Cpu className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
              <span className="text-[11px] font-medium">Modelo IA:</span>
            </div>
            <select
              value={selectedModelId || availableModels[0].id}
              onChange={(e) => onSelectModel(e.target.value)}
              className="bg-slate-900 text-[11px] text-cyan-200 border border-slate-700 rounded-lg px-2 py-0.5 focus:outline-none focus:border-cyan-500 font-medium cursor-pointer max-w-[210px] sm:max-w-[250px] truncate"
              title={selectedModel?.description}
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Zona Central: Micrófono y Ondas */}
        <div className="my-6 flex flex-col items-center justify-center">
          <button
            type="button"
            onClick={handleMicToggle}
            className={`relative flex h-20 w-20 items-center justify-center rounded-full border-2 transition-all shadow-lg ${
              speech.isListening
                ? 'border-rose-500 bg-rose-600/30 text-rose-400 shadow-rose-500/30 animate-pulse scale-105'
                : !speech.isSupported
                ? 'border-slate-700 bg-slate-800/40 text-slate-500 hover:border-slate-600'
                : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 hover:scale-105'
            }`}
            aria-label={speech.isListening ? 'Detener dictado por voz' : 'Iniciar dictado por voz'}
            title={
              speech.isListening
                ? 'Detener micrófono'
                : !speech.isSupported
                ? 'Navegador sin soporte de voz nativo (usar campo de texto)'
                : 'Iniciar dictado por voz'
            }
          >
            {!speech.isSupported ? <MicOff className="h-9 w-9" /> : <Mic className="h-9 w-9" />}
          </button>

          <p className="mt-3 text-xs font-medium text-slate-300">
            {speech.isListening
              ? '🎙 Escuchando... Hablá ahora'
              : !speech.isSupported
              ? 'Dictado por voz no disponible en este navegador'
              : 'Tocá el micrófono para dictar'}
          </p>

          {speech.interimTranscript && (
            <p className="mt-2 text-xs italic text-cyan-300/80 animate-fade-in max-w-sm text-center">
              "{speech.interimTranscript}..."
            </p>
          )}

          {speech.errorMessage && (
            <div className="mt-3 max-w-sm rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 text-center animate-fade-in">
              {speech.errorMessage}
            </div>
          )}
        </div>

        {/* Formulario de Entrada */}
        <form onSubmit={handleSubmit} className="relative flex items-center">
          <input
            ref={inputRef}
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Ej: Living de 4x6 con puerta al frente..."
            disabled={isProcessing}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3 pr-12 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || isProcessing}
            className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-600 text-white hover:bg-cyan-500 disabled:opacity-40 disabled:hover:bg-cyan-600 transition-colors"
            title="Enviar comando (Enter)"
          >
            {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>

        {/* Feedback de Error si no se interpretó */}
        {lastResult && !lastResult.success && (
          <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
            {lastResult.message}
          </div>
        )}

        {/* Sugerencias Rápidas */}
        <div className="mt-4">
          <p className="text-[11px] font-medium text-slate-400 mb-2">Comandos frecuentes de ejemplo:</p>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
            {QUICK_SUGGESTIONS.map((sug, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setInputText(sug);
                  onExecute(sug);
                }}
                disabled={isProcessing}
                className="rounded-lg border border-slate-800 bg-slate-800/60 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-500/40 hover:bg-slate-800 hover:text-cyan-300 transition-colors"
              >
                {sug}
              </button>
            ))}
          </div>
        </div>

        {/* Footer: Estado del Motor Local */}
        <div className="mt-5 flex flex-col gap-2 pt-3 border-t border-slate-800/80 text-[11px] text-slate-400">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-cyan-400" />
              <span>
                {llmStatus === 'ready'
                  ? `IA Local lista en GPU (${selectedModel?.name || 'IA Local'})`
                  : llmStatus === 'downloading'
                  ? `Descargando IA local (${Math.round(llmProgress.progress * 100)}%)`
                  : llmStatus === 'inferring'
                  ? 'Inferencia WebLLM en curso...'
                  : llmStatus === 'unsupported'
                  ? 'WebGPU no soportado (usando motor rápido)'
                  : engineMode === 'llm_only'
                  ? 'IA Local no inicializada'
                  : 'Motor rápido activo (<1ms)'}
              </span>
            </div>

            {llmStatus === 'idle' && (
              <button
                type="button"
                onClick={() => onInitLocalModel(selectedModelId)}
                className="text-cyan-400 hover:underline hover:text-cyan-300 font-medium"
              >
                Descargar IA Local (Offline)
              </button>
            )}
          </div>

          {llmStatus === 'downloading' && (
            <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-cyan-500 h-full transition-all duration-300"
                style={{ width: `${Math.max(5, Math.round(llmProgress.progress * 100))}%` }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
