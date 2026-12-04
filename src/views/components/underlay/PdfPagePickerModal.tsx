/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: PdfPagePickerModal.tsx (Patrón Estricto MVVM)
 * Selector limpio de página cuando el usuario importa un legajo PDF
 * multipágina como plano de fondo para el nivel activo.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React from 'react';
import { FileText, X } from 'lucide-react';
import type { PdfPagePreviewInfo } from '../../../services/underlaySheetService';

interface PdfPagePickerModalProps {
  isOpen: boolean;
  fileName: string;
  totalPages: number;
  pages: ReadonlyArray<PdfPagePreviewInfo>;
  onSelectPage: (pageNumber: number) => void;
  onClose: () => void;
}

export const PdfPagePickerModal: React.FC<PdfPagePickerModalProps> = ({
  isOpen,
  fileName,
  totalPages,
  pages,
  onSelectPage,
  onClose
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Seleccionar página del PDF"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[65] animate-in fade-in duration-150"
    >
      <div className="bg-white w-full max-w-2xl max-h-[86vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-sky-600 text-white rounded-xl shadow-xs shrink-0">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm truncate">
                Elegir Planta / Página del PDF
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {fileName} · {totalPages} páginas disponibles
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {pages.map((p) => (
            <button
              key={p.pageNumber}
              type="button"
              onClick={() => onSelectPage(p.pageNumber)}
              className="group flex flex-col items-center p-2 bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-400 rounded-2xl transition-all cursor-pointer text-left"
            >
              <div className="w-full h-32 bg-white rounded-xl border border-slate-200 overflow-hidden flex items-center justify-center">
                <img
                  src={p.thumbnailDataUrl}
                  alt={`Página ${p.pageNumber}`}
                  className="max-w-full max-h-full object-contain group-hover:scale-105 transition-transform"
                />
              </div>
              <span className="mt-2 text-xs font-bold text-slate-800 group-hover:text-blue-700">
                Página {p.pageNumber}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
