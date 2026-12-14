import { useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, ShieldAlert } from 'lucide-react';
import { FIREBASE_PROJECT_ID, signInWithGoogleWorkspace } from '../lib/firebase';
import {
  buildFirebaseAuthorizedDomainsUrl,
  extractFirebaseErrorCode,
  formatFirebaseAuthErrorMessage,
  isUnauthorizedDomainError,
} from '../utils/desktopBridge';
import { GoogleSignInButton } from './GoogleSignInButton';

interface DesktopAuthBridgeProps {
  nonce: string;
}

type BridgePhase = 'ready' | 'signing_in' | 'success' | 'unauthorized_domain' | 'error';

export function DesktopAuthBridge({ nonce }: DesktopAuthBridgeProps) {
  const [phase, setPhase] = useState<BridgePhase>('ready');
  const [errorText, setErrorText] = useState<string>('');
  const [copiedLocalhost, setCopiedLocalhost] = useState(false);

  const firebaseSettingsUrl = buildFirebaseAuthorizedDomainsUrl(FIREBASE_PROJECT_ID);

  const reportFailureToDesktop = async (errorCode: string, errorMessage: string) => {
    try {
      await fetch('/api/desktop-auth/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nonce, errorCode, errorMessage }),
      });
    } catch {
      // Ignore if desktop window was closed
    }
  };

  const handleCopyLocalhost = async () => {
    try {
      await navigator.clipboard.writeText('localhost');
      setCopiedLocalhost(true);
      window.setTimeout(() => setCopiedLocalhost(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const handleSignIn = async () => {
    setPhase('signing_in');
    setErrorText('');
    try {
      const result = await signInWithGoogleWorkspace(true);
      if (!result.idToken && !result.accessToken) {
        throw new Error('Google chưa trả về mã xác thực. Vui lòng thử lại.');
      }

      const resp = await fetch('/api/desktop-auth/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nonce,
          idToken: result.idToken,
          accessToken: result.accessToken,
        }),
      });

      if (!resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          data.error ||
            'Phiên đăng nhập đã hết hạn. Hãy bấm lại "Sign in with Google" trong ứng dụng Desktop.'
        );
      }

      setPhase('success');
    } catch (err) {
      const friendly = formatFirebaseAuthErrorMessage(err);
      const code = extractFirebaseErrorCode(err);
      setErrorText(friendly);

      if (isUnauthorizedDomainError(err)) {
        setPhase('unauthorized_domain');
        void reportFailureToDesktop('auth/unauthorized-domain', friendly);
      } else {
        setPhase('error');
        void reportFailureToDesktop(code || 'auth/desktop-bridge-failed', friendly);
      }
    }
  };

  return (
    <div className="min-h-screen neon-ambient-bg text-slate-100 flex items-center justify-center p-5">
      <div className="w-full max-w-md glass-panel rounded-2xl border border-white/10 p-7 space-y-6">
        <div className="flex items-center gap-3">
          <img
            src="/src/assets/images/luminanote_app_icon_1797100878374.jpg"
            alt="LuminaNote"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-xl object-cover border border-cyan-400/35 shrink-0"
          />
          <div>
            <h1 className="font-display text-lg font-bold text-slate-100">
              Đăng nhập LuminaNote Desktop
            </h1>
            <p className="text-xs text-slate-400">
              Xác thực an toàn qua trình duyệt mặc định
            </p>
          </div>
        </div>

        {phase === 'success' ? (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-emerald-200">
                  Đăng nhập thành công!
                </p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Phiên tài khoản Google và đồng bộ Lịch/Tasks đã được chuyển về ứng dụng LuminaNote Desktop. Bạn có thể đóng tab trình duyệt này.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.close()}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-400/30 text-emerald-100 text-xs font-semibold transition-colors"
            >
              Đóng tab này
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-slate-300 leading-relaxed">
              Bấm nút bên dưới để chọn tài khoản Google đang dùng trên trình duyệt. Sau khi xác nhận, cửa sổ LuminaNote Desktop trên Windows sẽ tự động đăng nhập.
            </p>

            <GoogleSignInButton
              onClick={() => void handleSignIn()}
              loading={phase === 'signing_in'}
            />

            {phase === 'unauthorized_domain' && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-amber-200">
                      Cần thêm tên miền localhost vào Firebase (chỉ làm 1 lần)
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Mở trang Cài đặt Xác thực Firebase bên dưới → mục{' '}
                      <strong className="text-slate-100">Authorized domains</strong> → bấm{' '}
                      <strong className="text-slate-100">Add domain</strong> → dán{' '}
                      <code className="font-mono-tabular text-cyan-200">localhost</code> rồi bấm Save, sau đó bấm nút Google ở trên để thử lại.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyLocalhost()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-100 text-xs font-medium transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5 text-cyan-300" />
                    {copiedLocalhost ? 'Đã chép localhost' : 'Sao chép localhost'}
                  </button>
                  {firebaseSettingsUrl && (
                    <a
                      href={firebaseSettingsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Mở Firebase Console
                    </a>
                  )}
                </div>
              </div>
            )}

            {phase === 'error' && errorText && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/30 p-3.5 text-xs text-rose-200 leading-relaxed">
                {errorText}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
