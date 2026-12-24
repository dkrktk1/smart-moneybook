import React, { useEffect, useState } from 'react';
import {
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import {
  DEFAULT_GAS_URL,
  apiPing,
  clearAuthTokens,
  loadGasUrl,
  saveGasUrl,
} from '../services/gasApi';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginLockScreenProps {
  initialNotice?: string;
  onUnlocked: (payload: {
    url: string;
    token: string;
    years: string[];
  }) => void;
}

export const LoginLockScreen: React.FC<LoginLockScreenProps> = ({
  initialNotice,
  onUnlocked,
}) => {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [url, setUrl] = useState(() => loadGasUrl());
  const [showUrlConfig, setShowUrlConfig] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    clearAuthTokens();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const trimmedToken = token.trim();
    const targetUrl = (url.trim() || DEFAULT_GAS_URL).trim();

    if (!trimmedToken) {
      setErrorMessage('비밀번호를 입력해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiPing({ url: targetUrl, token: trimmedToken });
      if (!res.ok) {
        setErrorMessage('비밀번호가 올바르지 않습니다.');
        return;
      }

      saveGasUrl(targetUrl);
      clearAuthTokens();

      onUnlocked({
        url: targetUrl,
        token: trimmedToken,
        years: res.years,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      if (rawMsg.includes('네트워크') || rawMsg.includes('파싱')) {
        setErrorMessage(rawMsg);
      } else {
        setErrorMessage('비밀번호가 올바르지 않습니다.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-7 pt-8 pb-6 text-center border-b border-slate-100">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto mb-4">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            스마트 가계부
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            접속 시마다 비밀번호를 입력해 잠금을 해제해 주세요.
          </p>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="p-7 space-y-5">
          {initialNotice && !errorMessage && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed"
            >
              {initialNotice}
            </div>
          )}

          <div>
            <label
              htmlFor="unlock-access-code"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              비밀번호 (PIN)
            </label>
            <div className="relative">
              <input
                id="unlock-access-code"
                name="unlock_access_code"
                type="text"
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder="API 비밀번호를 입력하세요"
                autoFocus
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                data-form-type="other"
                disabled={submitting}
                className={`w-full h-11 pl-3.5 pr-11 text-base sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors disabled:bg-slate-50 ${
                  showToken ? '' : 'pin-masked'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                aria-pressed={showToken}
                aria-label={showToken ? '비밀번호 숨기기' : '비밀번호 보기'}
                tabIndex={-1}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
              >
                {showToken ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              보안을 위해 비밀번호는 저장되지 않으며, 앱에서 빠져나가면 자동으로 잠금됩니다.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
            >
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>비밀번호 확인 중...</span>
              </>
            ) : (
              <span>잠금 해제</span>
            )}
          </button>

          <PWAInstallButton variant="login" />

          {/* Collapsible optional server URL override */}
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowUrlConfig((prev) => !prev)}
              className="w-full flex items-center justify-between text-xs text-slate-500 hover:text-slate-800 transition-colors py-1"
            >
              <span>Apps Script 서버 URL 설정</span>
              {showUrlConfig ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showUrlConfig && (
              <div className="mt-2.5 space-y-2">
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={DEFAULT_GAS_URL}
                  className="w-full h-9 px-3 text-xs font-mono-num text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                {url.trim() !== DEFAULT_GAS_URL && (
                  <button
                    type="button"
                    onClick={() => setUrl(DEFAULT_GAS_URL)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline"
                  >
                    <RotateCcw className="w-3 h-3" />
                    기본 서버 URL로 복원
                  </button>
                )}
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
