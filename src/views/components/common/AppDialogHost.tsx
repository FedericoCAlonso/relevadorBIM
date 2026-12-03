/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VISTA: AppDialogHost.tsx
 * Host declarativo global para diálogos accesibles (confirm / prompt / alert)
 * y notificaciones toast gestionadas por useDialogStore.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useDialogStore, type ActiveDialogRequest, type ToastTone } from '../../../viewmodels/useDialogStore';

const TONE_ICON_STYLES = {
  danger: 'bg-rose-50 text-rose-600 border-rose-200',
  warning: 'bg-amber-50 text-amber-600 border-amber-200',
  info: 'bg-blue-50 text-blue-600 border-blue-200'
} as const;

const TONE_CONFIRM_BTN_STYLES = {
  danger: 'bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white shadow-rose-600/20',
  warning: 'bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white shadow-amber-600/20',
  info: 'bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white shadow-blue-600/20'
} as const;

const TOAST_STYLES: Record<ToastTone, string> = {
  success: 'bg-slate-900 text-white border-emerald-500/40',
  info: 'bg-slate-900 text-white border-sky-500/40',
  error: 'bg-rose-950 text-rose-50 border-rose-500/50'
};

interface DialogBodyProps {
  dialog: ActiveDialogRequest;
  onResolve: (result: boolean | string | null) => void;
}

const DialogBody: React.FC<DialogBodyProps> = ({ dialog, onResolve }) => {
  const [inputValue, setInputValue] = useState(dialog.kind === 'prompt' ? dialog.defaultValue ?? '' : '');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (dialog.kind === 'prompt') {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else {
      cancelBtnRef.current?.focus();
    }
  }, [dialog]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onResolve(dialog.kind === 'prompt' ? null : false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [dialog.kind, onResolve]);

  const tone = dialog.kind === 'prompt' ? 'info' : dialog.tone ?? 'info';

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onResolve(inputValue);
  };

  return (
    <div
      role={dialog.kind === 'prompt' ? 'dialog' : 'alertdialog'}
      aria-modal="true"
      aria-labelledby="app-dialog-title"
      aria-describedby={dialog.message ? 'app-dialog-message' : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onResolve(dialog.kind === 'prompt' ? null : false);
        }
      }}
      className="fixed inset-0 z-[90] bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
    >
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150">
        <div className="p-5 flex items-start gap-3.5">
          <div className={`p-2.5 rounded-xl border shrink-0 ${TONE_ICON_STYLES[tone]}`}>
            {tone === 'info' ? <Info size={20} /> : <AlertTriangle size={20} />}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <h3 id="app-dialog-title" className="text-sm font-bold text-slate-900 leading-snug">
              {dialog.title}
            </h3>
            {dialog.message && (
              <p id="app-dialog-message" className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                {dialog.message}
              </p>
            )}
          </div>
        </div>

        {dialog.kind === 'prompt' ? (
          <form onSubmit={handlePromptSubmit} className="px-5 pb-5 space-y-4">
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={dialog.placeholder}
              className="w-full px-3.5 py-2.5 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onResolve(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                {dialog.cancelLabel || 'Cancelar'}
              </button>
              <button
                type="submit"
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer ${TONE_CONFIRM_BTN_STYLES.info}`}
              >
                {dialog.confirmLabel || 'Aceptar'}
              </button>
            </div>
          </form>
        ) : (
          <div className="px-5 pb-5 flex items-center justify-end gap-2">
            {dialog.kind === 'confirm' && (
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={() => onResolve(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                {dialog.cancelLabel || 'Cancelar'}
              </button>
            )}
            <button
              ref={dialog.kind === 'alert' ? cancelBtnRef : undefined}
              type="button"
              onClick={() => onResolve(true)}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition-colors cursor-pointer ${TONE_CONFIRM_BTN_STYLES[tone]}`}
            >
              {dialog.confirmLabel || 'Confirmar'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const AppDialogHost: React.FC = () => {
  const activeDialog = useDialogStore((s) => s.activeDialog);
  const resolveActiveDialog = useDialogStore((s) => s.resolveActiveDialog);
  const toasts = useDialogStore((s) => s.toasts);
  const dismissToast = useDialogStore((s) => s.dismissToast);

  return (
    <>
      {activeDialog && <DialogBody key={activeDialog.title + activeDialog.kind} dialog={activeDialog} onResolve={resolveActiveDialog} />}

      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-[95] flex flex-col items-center gap-2 w-[calc(100%-1.5rem)] max-w-md pointer-events-none"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto w-full px-3.5 py-2.5 rounded-xl border shadow-xl flex items-center gap-2.5 text-xs font-medium animate-in fade-in slide-in-from-top-2 duration-150 ${TOAST_STYLES[toast.tone]}`}
            >
              {toast.tone === 'success' && <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />}
              {toast.tone === 'info' && <Info size={16} className="text-sky-400 shrink-0" />}
              {toast.tone === 'error' && <XCircle size={16} className="text-rose-400 shrink-0" />}
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Cerrar notificación"
                className="p-1 text-white/60 hover:text-white rounded-lg cursor-pointer shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
};
