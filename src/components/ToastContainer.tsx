import React from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  AlertTriangle,
  Loader2,
  X,
} from 'lucide-react';
import { ToastMessage } from '../types/ledger';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const variantStyles: Record<
  ToastMessage['variant'],
  { border: string; iconColor: string; Icon: React.FC<{ className?: string }> }
> = {
  success: {
    border: 'border-emerald-200 bg-white',
    iconColor: 'text-emerald-600',
    Icon: CheckCircle2,
  },
  error: {
    border: 'border-red-200 bg-white',
    iconColor: 'text-red-600',
    Icon: AlertCircle,
  },
  warning: {
    border: 'border-amber-200 bg-white',
    iconColor: 'text-amber-600',
    Icon: AlertTriangle,
  },
  info: {
    border: 'border-blue-200 bg-white',
    iconColor: 'text-blue-600',
    Icon: Info,
  },
  loading: {
    border: 'border-slate-200 bg-white',
    iconColor: 'text-blue-600 animate-spin',
    Icon: Loader2,
  },
};

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 z-[70] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      {toasts.map((toast) => {
        const { border, iconColor, Icon } = variantStyles[toast.variant];
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 p-4 rounded-xl border shadow-lg transition-all duration-200 ${border}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 leading-snug">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-1 text-xs text-slate-600 leading-relaxed break-words">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="알림 닫기"
              className="p-1 text-slate-400 hover:text-slate-700 rounded-md transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
