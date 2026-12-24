import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';
import { ConfirmModalState } from '../types/ledger';

interface ConfirmModalProps {
  modal: ConfirmModalState | null;
  onClose: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({ modal, onClose }) => {
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const isOpen = Boolean(modal && modal.isOpen);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  if (!modal || !modal.isOpen) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await modal.onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const isDanger = modal.tone === 'danger';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!submitting) onClose();
      }}
      className="m-auto w-[calc(100vw-2rem)] max-w-md p-0 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden backdrop:bg-slate-900/50 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-start justify-between gap-4 p-6 pb-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isDanger ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'
            }`}
          >
            {isDanger ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <HelpCircle className="w-5 h-5" />
            )}
          </div>
          <div>
            <h1
              id="confirm-modal-title"
              className="text-base font-semibold text-slate-900"
            >
              {modal.title}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {modal.description}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="닫기"
          className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center justify-end gap-2.5 px-6 py-4 bg-slate-50 border-t border-slate-200">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          autoFocus
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          {modal.cancelLabel || '취소'}
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={submitting}
          className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
            isDanger
              ? 'bg-red-600 hover:bg-red-700'
              : 'bg-slate-900 hover:bg-slate-800'
          }`}
        >
          {submitting ? '처리 중...' : modal.confirmLabel || '확인'}
        </button>
      </div>
    </dialog>
  );
};
