/**
 * ═══════════════════════════════════════════════════════════════════════════
 * VIEWMODEL: useDialogStore.ts
 * Gestión centralizada de diálogos de confirmación, entrada de texto y
 * notificaciones toast (reemplazo accesible y mobile-first de window.confirm,
 * window.prompt y window.alert).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { create } from 'zustand';

export type DialogTone = 'danger' | 'warning' | 'info';
export type ToastTone = 'success' | 'info' | 'error';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
}

export interface PromptDialogOptions {
  title: string;
  message?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

export interface AlertDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: DialogTone;
}

export type ActiveDialogRequest =
  | ({
      kind: 'confirm';
      resolve: (confirmed: boolean) => void;
    } & ConfirmDialogOptions)
  | ({
      kind: 'prompt';
      resolve: (value: string | null) => void;
    } & PromptDialogOptions)
  | ({
      kind: 'alert';
      resolve: () => void;
    } & AlertDialogOptions);

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface DialogStoreState {
  activeDialog: ActiveDialogRequest | null;
  queue: ActiveDialogRequest[];
  toasts: ToastItem[];

  openConfirm: (options: ConfirmDialogOptions) => Promise<boolean>;
  openPrompt: (options: PromptDialogOptions) => Promise<string | null>;
  openAlert: (options: AlertDialogOptions) => Promise<void>;
  resolveActiveDialog: (result: boolean | string | null) => void;

  pushToast: (message: string, tone?: ToastTone, durationMs?: number) => string;
  dismissToast: (id: string) => void;
  clearAll: () => void;
}

let toastSeq = 0;

export const useDialogStore = create<DialogStoreState>((set, get) => {
  const enqueue = (req: ActiveDialogRequest) => {
    const current = get().activeDialog;
    if (!current) {
      set({ activeDialog: req });
    } else {
      set((state) => ({ queue: [...state.queue, req] }));
    }
  };

  return {
    activeDialog: null,
    queue: [],
    toasts: [],

    openConfirm: (options) =>
      new Promise<boolean>((resolve) => {
        enqueue({
          kind: 'confirm',
          tone: 'danger',
          confirmLabel: 'Confirmar',
          cancelLabel: 'Cancelar',
          ...options,
          resolve
        });
      }),

    openPrompt: (options) =>
      new Promise<string | null>((resolve) => {
        enqueue({
          kind: 'prompt',
          confirmLabel: 'Aceptar',
          cancelLabel: 'Cancelar',
          ...options,
          resolve
        });
      }),

    openAlert: (options) =>
      new Promise<void>((resolve) => {
        enqueue({
          kind: 'alert',
          tone: 'info',
          confirmLabel: 'Entendido',
          ...options,
          resolve
        });
      }),

    resolveActiveDialog: (result) => {
      const active = get().activeDialog;
      if (!active) return;

      const [next, ...rest] = get().queue;
      set({ activeDialog: next ?? null, queue: rest });

      if (active.kind === 'confirm') {
        active.resolve(Boolean(result));
      } else if (active.kind === 'prompt') {
        active.resolve(typeof result === 'string' ? result : null);
      } else {
        active.resolve();
      }
    },

    pushToast: (message, tone = 'info', durationMs = 4200) => {
      const id = `toast-${Date.now()}-${++toastSeq}`;
      set((state) => ({
        toasts: [...state.toasts.slice(-3), { id, message, tone }]
      }));

      if (durationMs > 0 && typeof window !== 'undefined') {
        window.setTimeout(() => {
          get().dismissToast(id);
        }, durationMs);
      }
      return id;
    },

    dismissToast: (id) =>
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id)
      })),

    clearAll: () => {
      const { activeDialog, queue } = get();
      const cancelReq = (req: ActiveDialogRequest | null) => {
        if (!req) return;
        if (req.kind === 'confirm') req.resolve(false);
        else if (req.kind === 'prompt') req.resolve(null);
        else req.resolve();
      };
      set({ activeDialog: null, queue: [], toasts: [] });
      cancelReq(activeDialog);
      queue.forEach(cancelReq);
    }
  };
});

/** Helper imperativo para solicitar confirmación de usuario. */
export const confirmAction = (options: ConfirmDialogOptions): Promise<boolean> =>
  useDialogStore.getState().openConfirm(options);

/** Helper imperativo para solicitar un texto al usuario. */
export const promptText = (options: PromptDialogOptions): Promise<string | null> =>
  useDialogStore.getState().openPrompt(options);

/** Helper imperativo para mostrar un aviso no bloqueante (toast). */
export const notifyMessage = (message: string, tone: ToastTone = 'info', durationMs?: number): string =>
  useDialogStore.getState().pushToast(message, tone, durationMs);
