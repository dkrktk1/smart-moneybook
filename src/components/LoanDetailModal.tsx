import React, { useEffect, useMemo, useState } from 'react';
import { X, Calculator, History } from 'lucide-react';
import { LoanWithStats, Transaction } from '../types/ledger';
import { formatKRW } from '../utils/format';
import { getRemainingMonths, simulateEarlyRepayment } from '../utils/loanMath';

interface LoanDetailModalProps {
  isOpen: boolean;
  loan: LoanWithStats | null;
  onClose: () => void;
}

type DetailTab = 'history' | 'simulator';

function classifyLinkedTx(tx: Transaction): {
  label: string;
  className: string;
} {
  if (tx.구분 === '수입') {
    return {
      label: '대출실행',
      className: 'bg-blue-50 text-blue-700 border-blue-200',
    };
  }
  const text = `${tx.분류} ${tx.소분류} ${tx.내역}`;
  if (text.includes('원금')) {
    return {
      label: '원금상환',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (text.includes('이자')) {
    return {
      label: '이자납부',
      className: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  return {
    label: '연동지출',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  };
}

export const LoanDetailModal: React.FC<LoanDetailModalProps> = ({
  isOpen,
  loan,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('history');
  const [remainingMonthsStr, setRemainingMonthsStr] = useState('12');
  const [extraMonthlyStr, setExtraMonthlyStr] = useState('');
  const [lumpSumStr, setLumpSumStr] = useState('');

  useEffect(() => {
    if (!isOpen || !loan) return;
    setActiveTab('history');
    setRemainingMonthsStr(String(getRemainingMonths(loan.만기일자)));
    setExtraMonthlyStr('');
    setLumpSumStr('');
  }, [isOpen, loan?.loan_id]);

  const sortedHistory = useMemo(() => {
    if (!loan) return [];
    return [...loan.연동거래목록].sort((a, b) => b.날짜.localeCompare(a.날짜));
  }, [loan]);

  const simResult = useMemo(() => {
    if (!loan) return null;
    const remainingMonths = Math.max(
      1,
      Math.round(Number(remainingMonthsStr) || getRemainingMonths(loan.만기일자))
    );
    const extraMonthly = Math.max(0, Math.round(Number(extraMonthlyStr) || 0));
    const lumpSum = Math.max(0, Math.round(Number(lumpSumStr) || 0));

    return simulateEarlyRepayment({
      balance: loan.현재잔액,
      annualRate: loan.연이자율,
      remainingMonths,
      method: loan.상환방식,
      extraMonthly,
      lumpSum,
      earlyFeeRate: loan.중도상환수수료율,
    });
  }, [loan, remainingMonthsStr, extraMonthlyStr, lumpSumStr]);

  if (!isOpen || !loan) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loan-detail-title"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 id="loan-detail-title" className="text-base font-bold text-slate-900 truncate">
              {loan.대출명목}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
              {loan.대출장소} · 잔액 {formatKRW(loan.현재잔액)} · 연 {loan.연이자율}% ·{' '}
              {loan.상환방식}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-6 pt-3 pb-3 border-b border-slate-200 bg-slate-50/60 shrink-0">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'history'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              연동 거래내역 ({sortedHistory.length}건)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'simulator'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              중도상환 시뮬레이터
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'history' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-xs text-slate-500">누적 원금 상환</span>
                  <p className="mt-1 text-base font-bold font-mono-num text-emerald-700">
                    {formatKRW(loan.상환원금합계)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-xs text-slate-500">누적 이자 납부</span>
                  <p className="mt-1 text-base font-bold font-mono-num text-amber-700">
                    {formatKRW(loan.납부이자합계)}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-xs text-slate-500">현재 잔액 ({loan.상환율}% 상환)</span>
                  <p className="mt-1 text-base font-bold font-mono-num text-slate-900">
                    {formatKRW(loan.현재잔액)}
                  </p>
                </div>
              </div>

              {sortedHistory.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl">
                  <p className="text-sm font-medium text-slate-600">
                    이 대출에 연동된 거래내역이 아직 없습니다.
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    '즉시 상환 기록' 또는 거래 입력 모달의 대출 연동을 통해 내역을 기록해 보세요.
                  </p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                          <th className="py-2.5 pl-4 pr-3 whitespace-nowrap">날짜</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">유형</th>
                          <th className="py-2.5 px-3">내역 / 사용처</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">통장</th>
                          <th className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">금액</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sortedHistory.map((tx) => {
                          const badge = classifyLinkedTx(tx);
                          return (
                            <tr key={tx.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 pl-4 pr-3 font-mono-num text-slate-600 whitespace-nowrap">
                                {tx.날짜}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-slate-800 max-w-xs truncate">
                                {tx.내역 || tx.사용처 || tx.분류}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                                {tx.통장 || '-'}
                              </td>
                              <td
                                className={`py-2.5 pl-3 pr-4 text-right font-mono-num font-semibold whitespace-nowrap ${
                                  tx.구분 === '수입'
                                    ? 'text-blue-600'
                                    : 'text-slate-900'
                                }`}
                              >
                                {tx.구분 === '수입' ? '+' : '-'}
                                {formatKRW(tx.금액)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Simulator Controls */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="sim-months"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      남은 기간 (개월)
                    </label>
                    <input
                      id="sim-months"
                      type="number"
                      min="1"
                      max="600"
                      value={remainingMonthsStr}
                      onChange={(e) => setRemainingMonthsStr(e.target.value)}
                      className="w-full h-9 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-col justify-center">
                    <span className="text-[11px] text-slate-500">기준 잔액 / 연이율</span>
                    <span className="text-xs font-mono-num font-semibold text-slate-900 mt-0.5">
                      {formatKRW(loan.현재잔액)} · {loan.연이자율}%
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-col justify-center">
                    <span className="text-[11px] text-slate-500">중도상환수수료율</span>
                    <span className="text-xs font-mono-num font-semibold text-slate-900 mt-0.5">
                      {loan.중도상환수수료율}% ({loan.상환방식})
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="sim-extra-monthly"
                      className="block text-xs font-semibold text-slate-800 mb-1.5"
                    >
                      매월 추가 상환액 (원)
                    </label>
                    <input
                      id="sim-extra-monthly"
                      type="number"
                      min="0"
                      step="10000"
                      inputMode="numeric"
                      value={extraMonthlyStr}
                      onChange={(e) => setExtraMonthlyStr(e.target.value)}
                      placeholder="예: 300000"
                      className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[100000, 300000, 500000, 1000000].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() =>
                            setExtraMonthlyStr(
                              String((Number(extraMonthlyStr) || 0) + v)
                            )
                          }
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
                        >
                          +{(v / 10000).toLocaleString('ko-KR')}만
                        </button>
                      ))}
                      {extraMonthlyStr && (
                        <button
                          type="button"
                          onClick={() => setExtraMonthlyStr('')}
                          className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                        >
                          초기화
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="sim-lumpsum"
                      className="block text-xs font-semibold text-slate-800 mb-1.5"
                    >
                      일시 중도상환액 (원)
                    </label>
                    <input
                      id="sim-lumpsum"
                      type="number"
                      min="0"
                      step="100000"
                      inputMode="numeric"
                      value={lumpSumStr}
                      onChange={(e) => setLumpSumStr(e.target.value)}
                      placeholder="예: 5000000"
                      className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[1000000, 5000000, 10000000].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() =>
                            setLumpSumStr(
                              String(
                                Math.min(
                                  loan.현재잔액,
                                  (Number(lumpSumStr) || 0) + v
                                )
                              )
                            )
                          }
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
                        >
                          +{(v / 10000).toLocaleString('ko-KR')}만
                        </button>
                      ))}
                      {lumpSumStr && (
                        <button
                          type="button"
                          onClick={() => setLumpSumStr('')}
                          className="px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
                        >
                          초기화
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Real-time Comparison Cards */}
              {simResult && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/50">
                      <span className="text-xs font-medium text-blue-700">
                        예상 단축 기간
                      </span>
                      <p className="mt-1.5 text-2xl font-bold font-mono-num text-blue-700">
                        {simResult.savedMonths}개월 단축
                      </p>
                      <p className="mt-1 text-xs text-slate-600 font-mono-num">
                        기존 {simResult.baseMonths}개월 → {simResult.newMonths}개월
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50">
                      <span className="text-xs font-medium text-emerald-700">
                        예상 절감 이자액
                      </span>
                      <p className="mt-1.5 text-2xl font-bold font-mono-num text-emerald-700">
                        {formatKRW(simResult.savedInterest)}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 font-mono-num">
                        {formatKRW(simResult.baseTotalInterest)} →{' '}
                        {formatKRW(simResult.newTotalInterest)}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 bg-white">
                      <span className="text-xs font-medium text-slate-600">
                        수수료 차감 순 절감액
                      </span>
                      <p
                        className={`mt-1.5 text-2xl font-bold font-mono-num ${
                          simResult.netSavings >= 0
                            ? 'text-slate-900'
                            : 'text-red-600'
                        }`}
                      >
                        {formatKRW(simResult.netSavings, true)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 font-mono-num">
                        예상 수수료 {formatKRW(simResult.earlyRepaymentFee)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                      <span className="text-slate-600">기존 예상 총 이자</span>
                      <span className="font-mono-num font-semibold text-slate-900">
                        {formatKRW(simResult.baseTotalInterest)}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                      <span className="text-slate-600">중도상환 시 예상 총 이자</span>
                      <span className="font-mono-num font-semibold text-blue-600">
                        {formatKRW(simResult.newTotalInterest)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
