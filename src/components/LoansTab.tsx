import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Landmark,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  CreditCard,
} from 'lucide-react';
import {
  LoanInput,
  LoanWithStats,
  MetaRow,
  Transaction,
  TransactionDraft,
} from '../types/ledger';
import { formatKRW } from '../utils/format';
import { estimateMonthlyPayment, getDaysUntilDate } from '../utils/loanMath';
import { LoanModal } from './LoanModal';
import { LoanRepaymentModal } from './LoanRepaymentModal';
import { LoanDetailModal } from './LoanDetailModal';

interface LoansTabProps {
  loans: LoanWithStats[];
  loading: boolean;
  metaRows: MetaRow[];
  transactions: Transaction[];
  onRefreshLoans: () => Promise<void>;
  onSaveLoan: (payload: {
    isEdit: boolean;
    loan: LoanInput;
    recordIncome: boolean;
    incomeAccount: string;
  }) => Promise<void>;
  onDeleteLoan: (loan: LoanWithStats) => void;
  onSubmitRepayment: (rows: TransactionDraft[]) => Promise<void> | void;
}

function formatDDay(days: number | null): { text: string; urgent: boolean } {
  if (days === null) return { text: '만기 미정', urgent: false };
  if (days < 0) return { text: `만기 ${Math.abs(days)}일 경과`, urgent: true };
  if (days === 0) return { text: 'D-Day (오늘 만기)', urgent: true };
  return { text: `D-${days}`, urgent: days <= 90 };
}

export const LoansTab: React.FC<LoansTabProps> = ({
  loans,
  loading,
  metaRows,
  transactions,
  onRefreshLoans,
  onSaveLoan,
  onDeleteLoan,
  onSubmitRepayment,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | '상환중' | '완납'>('all');
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<LoanWithStats | null>(null);
  const [repayLoan, setRepayLoan] = useState<LoanWithStats | null>(null);
  const [detailLoan, setDetailLoan] = useState<LoanWithStats | null>(null);

  const bankOptions = useMemo(() => {
    const set = new Set<string>();
    for (const row of metaRows) {
      if (row.유형 === '통장' && row.값) set.add(row.값.trim());
    }
    for (const tx of transactions) {
      if (tx.통장) set.add(tx.통장.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'ko'));
  }, [metaRows, transactions]);

  const kpi = useMemo(() => {
    let totalBalance = 0;
    let totalOriginalPrincipal = 0;
    let totalRepaidPrincipal = 0;
    let totalEstimatedMonthly = 0;
    let totalInterestPaid = 0;
    let activeCount = 0;

    for (const loan of loans) {
      totalBalance += loan.현재잔액;
      totalOriginalPrincipal += loan.최초원금;
      totalRepaidPrincipal += loan.상환원금합계;
      totalInterestPaid += loan.납부이자합계;
      if (loan.상태 === '상환중') {
        activeCount += 1;
        totalEstimatedMonthly += estimateMonthlyPayment(loan);
      }
    }

    const overallRate =
      totalOriginalPrincipal > 0
        ? Math.min(
            100,
            Math.round((totalRepaidPrincipal / totalOriginalPrincipal) * 1000) / 10
          )
        : 0;

    return {
      totalBalance,
      totalOriginalPrincipal,
      overallRate,
      totalEstimatedMonthly,
      totalInterestPaid,
      activeCount,
    };
  }, [loans]);

  // Maturity alert loans: status === '상환중' and <= 90 days remaining
  const maturingSoonLoans = useMemo(() => {
    return loans
      .filter((loan) => {
        if (loan.상태 !== '상환중') return false;
        const days = getDaysUntilDate(loan.만기일자);
        return days !== null && days <= 90;
      })
      .map((loan) => ({
        loan,
        days: getDaysUntilDate(loan.만기일자)!,
      }))
      .sort((a, b) => a.days - b.days);
  }, [loans]);

  const filteredLoans = useMemo(() => {
    return loans
      .filter((loan) => statusFilter === 'all' || loan.상태 === statusFilter)
      .sort((a, b) => {
        if (a.상태 !== b.상태) return a.상태 === '상환중' ? -1 : 1;
        return b.현재잔액 - a.현재잔액;
      });
  }, [loans, statusFilter]);

  const activeDetailLoan = useMemo(() => {
    if (!detailLoan) return null;
    return loans.find((l) => l.loan_id === detailLoan.loan_id) || detailLoan;
  }, [loans, detailLoan]);

  return (
    <div className="space-y-6">
      {/* Maturity Alert Banner (<= 90 days) */}
      {maturingSoonLoans.length > 0 && (
        <div
          role="alert"
          className="p-4 sm:p-5 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-red-900">
                만기 임박 대출 알림 ({maturingSoonLoans.length}건)
              </h2>
              <p className="mt-1 text-xs text-red-800 leading-relaxed">
                {maturingSoonLoans
                  .map(
                    ({ loan, days }) =>
                      `${loan.대출명목}(${loan.대출장소}) — ${loan.만기일자} (${
                        days < 0
                          ? `${Math.abs(days)}일 경과`
                          : days === 0
                            ? '오늘 만기'
                            : `D-${days}`
                      })`
                  )
                  .join(' · ')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">총 대출잔액</span>
            <span className="text-xs text-slate-400 tabular-nums">
              상환중 {kpi.activeCount}건
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold font-mono-num text-red-600 tracking-tight">
            {formatKRW(kpi.totalBalance)}
          </p>
          <p className="mt-2.5 text-xs text-slate-500">
            전체 대출 현재 잔액 합계
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              총 최초원금 및 상환율
            </span>
            <span className="text-xs font-semibold text-blue-600 font-mono-num">
              {kpi.overallRate}%
            </span>
          </div>
          <p className="mt-3 text-2xl font-bold font-mono-num text-slate-900 tracking-tight">
            {formatKRW(kpi.totalOriginalPrincipal)}
          </p>
          <div className="mt-2.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, kpi.overallRate)}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              이번 달 추정 상환액
            </span>
            <span className="text-xs text-slate-400">원리금 기준</span>
          </div>
          <p className="mt-3 text-2xl font-bold font-mono-num text-slate-900 tracking-tight">
            {formatKRW(kpi.totalEstimatedMonthly)}
          </p>
          <p className="mt-2.5 text-xs text-slate-500">
            금리 · 상환방식 기준 월 예상 납부액
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              누적 납부 이자 총액
            </span>
            <span className="text-xs text-amber-600 font-medium">누적</span>
          </div>
          <p className="mt-3 text-2xl font-bold font-mono-num text-amber-700 tracking-tight">
            {formatKRW(kpi.totalInterestPaid)}
          </p>
          <p className="mt-2.5 text-xs text-slate-500">
            가계부 연동 이자 지출 합계
          </p>
        </div>
      </div>

      {/* Toolbar: Filter + Refresh + Add Loan */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {(['all', '상환중', '완납'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? `전체 (${loans.length})` : st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefreshLoans()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            새로고침
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingLoan(null);
              setLoanModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            대출 등록
          </button>
        </div>
      </div>

      {/* Loan Card List */}
      {loading && loans.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="bg-white border border-slate-200 rounded-2xl p-6 h-64 animate-pulse"
            >
              <div className="h-5 w-40 bg-slate-200 rounded mb-4" />
              <div className="h-8 w-48 bg-slate-200 rounded mb-6" />
              <div className="h-3 w-full bg-slate-100 rounded mb-4" />
              <div className="h-10 w-full bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : filteredLoans.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl py-16 px-6 text-center">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-4">
            <Landmark className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            등록된 대출이 없습니다
          </h3>
          <p className="mt-1.5 text-xs text-slate-500 max-w-md mx-auto">
            대출을 등록하면 원금 상환과 이자 납부 내역을 가계부 거래와 연동해 잔액·상환율·중도상환 절감 이자를 실시간으로 관리할 수 있습니다.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingLoan(null);
              setLoanModalOpen(true);
            }}
            className="mt-5 inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <Plus className="w-4 h-4" />
            첫 대출 등록하기
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredLoans.map((loan) => {
            const daysLeft = getDaysUntilDate(loan.만기일자);
            const dDay = formatDDay(daysLeft);
            const isPaidOff = loan.상태 === '완납';
            const progressPct = Math.min(100, Math.max(0, loan.상환율));
            const estMonthly = estimateMonthlyPayment(loan);

            return (
              <article
                key={loan.loan_id}
                className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5"
              >
                {/* Header & Badges */}
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border ${
                            isPaidOff
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {loan.상태}
                        </span>
                        {!isPaidOff && (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border ${
                              loan.이번달납부완료
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {loan.이번달납부완료 ? '이번 달 납부완료' : '이번 달 미납'}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 truncate">
                        {loan.대출명목}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {loan.대출장소}
                        {loan.메모 && (
                          <>
                            <span className="mx-1.5 text-slate-300">·</span>
                            <span>{loan.메모}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`text-xs font-mono-num font-semibold ${
                          !isPaidOff && dDay.urgent
                            ? 'text-red-600'
                            : 'text-slate-600'
                        }`}
                      >
                        {isPaidOff ? '상환 완료' : dDay.text}
                      </span>
                      <p className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                        만기 {loan.만기일자 || '-'}
                      </p>
                    </div>
                  </div>

                  {/* Balance Highlight & Key Terms */}
                  <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
                    <div>
                      <span className="text-xs text-slate-500">현재 잔액</span>
                      <p className="text-2xl font-bold font-mono-num text-slate-900 tracking-tight mt-0.5">
                        {formatKRW(loan.현재잔액)}
                      </p>
                    </div>
                    <div className="text-right text-xs text-slate-500 font-mono-num">
                      <div>최초원금 {formatKRW(loan.최초원금)}</div>
                      {!isPaidOff && estMonthly > 0 && (
                        <div className="text-slate-600 mt-0.5">
                          월 추정 {formatKRW(estMonthly)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Terms Inline Metadata */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-mono-num pt-1 border-t border-slate-100">
                    <span>연 {loan.연이자율}%</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span>{loan.상환방식}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span>매월 {loan.월상환일}일</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span>누적이자 {formatKRW(loan.납부이자합계)}</span>
                  </div>

                  {/* Repayment Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">상환 진행률</span>
                      <span className="font-mono-num font-semibold text-slate-800">
                        {progressPct.toFixed(1)}% ({formatKRW(loan.상환원금합계)} 상환)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isPaidOff ? 'bg-emerald-600' : 'bg-blue-600'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRepayLoan(loan)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      즉시 상환 기록
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailLoan(loan)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      상환 내역 / 시뮬레이터
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLoan(loan);
                        setLoanModalOpen(true);
                      }}
                      title="수정"
                      aria-label="대출 수정"
                      className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteLoan(loan)}
                      title="삭제"
                      aria-label="대출 삭제"
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Loan Modals */}
      <LoanModal
        isOpen={loanModalOpen}
        editingLoan={editingLoan}
        bankOptions={bankOptions}
        onClose={() => setLoanModalOpen(false)}
        onSave={onSaveLoan}
      />

      <LoanRepaymentModal
        isOpen={Boolean(repayLoan)}
        loan={repayLoan}
        bankOptions={bankOptions}
        onClose={() => setRepayLoan(null)}
        onSubmitRepayment={onSubmitRepayment}
      />

      <LoanDetailModal
        isOpen={Boolean(activeDetailLoan)}
        loan={activeDetailLoan}
        onClose={() => setDetailLoan(null)}
      />
    </div>
  );
};
