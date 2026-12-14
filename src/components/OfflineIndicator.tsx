import { RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const { isOnline, justReconnected } = useOnlineStatus();

  if (isOnline && !justReconnected) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl px-4 py-2.5 text-xs flex items-center gap-2.5 border ${
        !isOnline
          ? 'bg-amber-500/12 border-amber-400/30 text-amber-200'
          : 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
      }`}
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
          <span>
            Chế độ ngoại tuyến — Mọi ghi chú và lịch thay đổi được lưu cục bộ, tự động đồng bộ khi có mạng.
          </span>
        </>
      ) : (
        <>
          <RefreshCw className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>Đã khôi phục kết nối — Dữ liệu ngoại tuyến đang được đồng bộ.</span>
        </>
      )}
    </div>
  );
}
