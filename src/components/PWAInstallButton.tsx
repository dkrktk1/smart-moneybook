import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header' | 'login';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'sidebar',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Hide completely when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  // Only render when browser supports installation prompt or on iOS Safari
  if (!isInstallable && !isIOS) {
    return null;
  }

  const buttonClass =
    variant === 'login'
      ? 'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 transition-colors whitespace-nowrap'
      : variant === 'header'
        ? 'inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0'
        : 'w-full flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass}>
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{variant === 'header' ? '앱 설치' : '홈 화면에 앱 설치'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3
                id="ios-install-title"
                className="text-sm font-semibold text-slate-900"
              >
                iPhone / iPad에 앱 설치하기
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="닫기"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm text-slate-600 leading-relaxed">
              <p className="flex items-start gap-2">
                <span className="font-mono-num font-bold text-slate-900">1.</span>
                <span>
                  Safari 하단(또는 상단)의{' '}
                  <strong className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    <Share className="w-3.5 h-3.5" />
                    공유
                  </strong>{' '}
                  버튼을 탭하세요.
                </span>
              </p>
              <p className="flex items-start gap-2">
                <span className="font-mono-num font-bold text-slate-900">2.</span>
                <span>
                  메뉴를 아래로 내려{' '}
                  <strong className="font-semibold text-slate-900">
                    홈 화면에 추가
                  </strong>
                  를 선택한 뒤 오른쪽 상단의{' '}
                  <strong className="font-semibold text-slate-900">추가</strong>를
                  누르세요.
                </span>
              </p>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
