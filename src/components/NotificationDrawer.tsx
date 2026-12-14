import { useEffect } from 'react';
import { Bell, BellRing, CheckCircle2, Clock, X } from 'lucide-react';
import type { DueAlert } from '../types';
import { EVENT_TYPE_LABELS } from '../utils/workspaceLogic';

interface NotificationDrawerProps {
  open: boolean;
  alerts: DueAlert[];
  browserNotifPermission: NotificationPermission | 'unsupported';
  onRequestBrowserPermission: () => void;
  onSendTestNotification: () => void;
  onDismissAlert: (eventId: string) => void;
  onCompleteEvent: (eventId: string) => void;
  onClose: () => void;
}

export function NotificationDrawer({
  open,
  alerts,
  browserNotifPermission,
  onRequestBrowserPermission,
  onSendTestNotification,
  onDismissAlert,
  onCompleteEvent,
  onClose,
}: NotificationDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Trung tâm thông báo nhắc hạn"
    >
      <div className="glass-panel-elevated w-full max-w-md h-full flex flex-col border-l border-white/10 shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <BellRing className="w-5 h-5 text-cyan-300" />
            <h2 className="text-base font-semibold text-slate-100">
              Nhắc nhở trước hạn ({alerts.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng thông báo"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-3 bg-slate-900/40">
          <div className="text-xs text-slate-300 leading-snug">
            <p className="font-medium text-slate-100">Thông báo màn hình máy tính</p>
            <p className="text-slate-400 mt-0.5">
              {browserNotifPermission === 'granted'
                ? 'Đang bật — tự động báo ngoài màn hình khi sự kiện vào khung nhắc trước.'
                : browserNotifPermission === 'denied'
                ? 'Trình duyệt đang chặn quyền thông báo hệ thống.'
                : browserNotifPermission === 'unsupported'
                ? 'Thiết bị không hỗ trợ Web Notification.'
                : 'Bật để nhận cảnh báo nổi trên hệ điều hành ngay cả khi thu nhỏ app.'}
            </p>
          </div>
          {browserNotifPermission === 'default' && (
            <button
              type="button"
              onClick={onRequestBrowserPermission}
              className="px-3 py-2 min-h-[40px] rounded-xl bg-cyan-400/15 text-cyan-200 border border-cyan-400/30 hover:bg-cyan-400/25 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              Bật thông báo
            </button>
          )}
          {browserNotifPermission === 'granted' && (
            <button
              type="button"
              onClick={onSendTestNotification}
              className="px-3 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              Thử thông báo
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {alerts.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.06] bg-slate-950/40 p-6 text-center space-y-2">
              <Bell className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-sm font-medium text-slate-200">
                Hiện không có cảnh báo sắp đến hạn
              </p>
              <p className="text-xs text-slate-400">
                Các sự kiện và deadline sẽ tự động xuất hiện tại đây khi bước vào khoảng thời gian nhắc trước.
              </p>
            </div>
          ) : (
            alerts.map((alert) => {
              const urgencyColor =
                alert.urgency === 'overdue'
                  ? 'text-rose-300'
                  : alert.urgency === 'imminent'
                  ? 'text-amber-300'
                  : 'text-cyan-300';
              const urgencyText =
                alert.urgency === 'overdue'
                  ? 'Quá hạn'
                  : alert.urgency === 'imminent'
                  ? 'Sắp tới gấp'
                  : 'Chuẩn bị sớm';

              return (
                <div
                  key={alert.id}
                  className="rounded-2xl border border-white/[0.08] bg-slate-900/60 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className={`font-medium ${urgencyColor}`}>{urgencyText}</span>
                        <span aria-hidden="true">·</span>
                        <span>{EVENT_TYPE_LABELS[alert.eventType]}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-100 leading-snug">
                        {alert.title}
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-300 font-mono-tabular">
                    <Clock className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                    <span>{alert.message}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-400">
                      {new Date(alert.dueAt).toLocaleString('vi-VN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: '2-digit',
                        month: '2-digit',
                      })}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onCompleteEvent(alert.eventId)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-emerald-400/15 text-emerald-200 border border-emerald-400/30 hover:bg-emerald-400/25 text-xs font-medium transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Hoàn thành
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismissAlert(alert.eventId)}
                      className="px-3 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium transition-colors"
                    >
                      Ẩn nhắc nhở
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
