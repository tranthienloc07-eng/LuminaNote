import { useEffect } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import type { PendingWorkspaceMutation } from '../types';

interface ConfirmationModalProps {
  pending: PendingWorkspaceMutation | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmationModal({
  pending,
  busy,
  onCancel,
  onConfirm,
}: ConfirmationModalProps) {
  useEffect(() => {
    if (!pending || busy) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [pending, busy, onCancel]);

  if (!pending) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="glass-panel-elevated rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl shadow-cyan-950/40">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 id="confirm-modal-title" className="text-base font-semibold text-slate-100">
                Xác nhận thao tác dữ liệu
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {pending.actionLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Đóng hộp thoại xác nhận"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-slate-950/60 border border-white/[0.06] p-3.5 space-y-1.5">
          <p className="text-sm text-slate-200 leading-relaxed">{pending.description}</p>
          <p className="text-xs text-cyan-300 font-medium break-words">
            Mục tác động: {pending.affectedItem}
          </p>
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-medium text-slate-300 bg-white/5 hover:bg-white/10 transition-colors whitespace-nowrap"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {busy ? 'Đang thực hiện...' : 'Xác nhận thực hiện'}
          </button>
        </div>
      </div>
    </div>
  );
}
