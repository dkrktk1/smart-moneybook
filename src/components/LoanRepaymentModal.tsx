import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { LoanWithStats, TransactionDraft } from '../types/ledger';
import { formatKRW, generateDedupKey, getTodayISO } from '../utils/format';

interface LoanRepaymentModalProps {
  isOpen: boolean;
  loan: LoanWithStats | null;
  bankOptions: string[];
  onClose: () => void;
  onSubmitRepayment: (rows: TransactionDraft[]) => Promise<void> | void;
}

export const LoanRepaymentModal: React.FC<LoanRepaymentModalProps> = ({
  isOpen,
  loan,
  bankOptions,
  onClose,
  onSubmitRepayment,
}) => {
  const [date, setDate] = useState(getTodayISO());
  const [account, setAccount] = useState('');
  const [principalStr, setPrincipalStr] = useState('');
  const [interestStr, setInterestStr] = useState('');
  const [memo, setMemo] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const bankOptionsRef = React.useRef(bankOptions);
  bankOptionsRef.current = bankOptions;

  useEffect(() => {
    if (!isOpen || !loan) return;
    setError('');
    setDate(getTodayISO());
    setAccount(bankOptionsRef.current[0] || '');
    setPrincipalStr('');
    setInterestStr('');
    setMemo('');
  }, [isOpen, loan?.loan_id]);

  if (!isOpen || !loan) return null;

  const principalAmount = Math.max(0, Math.round(Number(principalStr) || 0));
  const interestAmount = Math.max(0, Math.round(Number(interestStr) || 0));
  const totalRepayment = principalAmount + interestAmount;
  const remainingAfter = Math.max(0, loan.현재잔액 - principalAmount);
  const estimatedMonthlyInterest = Math.round(
    loan.현재잔액 * (Math.max(0, loan.연이자율) / 100 / 12)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('상환일자를 올바르게 입력해 주세요.');
      return;
    }

    if (principalAmount <= 0 && interestAmount <= 0) {
      setError('원금 상환액 또는 이자 납부액 중 하나 이상을 입력해 주세요.');
      return;
    }

    const rows: TransactionDraft[] = [];
    const lender = loan.대출장소 || loan.대출명목;
    const suffix = memo.trim() ? ` (${memo.trim()})` : '';

    if (principalAmount > 0) {
      const desc = `${loan.대출명목} 원금 상환${suffix}`;
      const cat = '금융/보험>대출원금상환';
      rows.push({
        구분: '지출',
        날짜: date,
        사용처: lender,
        내역: desc,
        금액: principalAmount,
        현금: principalAmount,
        카드: 0,
        통장: account.trim(),
        카드분류: '',
        분류: cat,
        대분류: '금융/보험',
        소분류: '대출원금상환',
        태그: '',
        낭비: '',
        loan_id: loan.loan_id,
        dedup_key: generateDedupKey({
          날짜: date,
          구분: '지출',
          사용처: lender,
          내역: desc,
          금액: principalAmount,
          현금: principalAmount,
          카드: 0,
          분류: cat,
        }),
      });
    }

    if (interestAmount > 0) {
      const desc = `${loan.대출명목} 이자 납부${suffix}`;
      const cat = '금융/보험>대출이자';
      rows.push({
        구분: '지출',
        날짜: date,
        사용처: lender,
        내역: desc,
        금액: interestAmount,
        현금: interestAmount,
        카드: 0,
        통장: account.trim(),
        카드분류: '',
        분류: cat,
        대분류: '금융/보험',
        소분류: '대출이자',
        태그: '',
        낭비: '',
        loan_id: loan.loan_id,
        dedup_key: generateDedupKey({
          날짜: date,
          구분: '지출',
          사용처: lender,
          내역: desc,
          금액: interestAmount,
          현금: interestAmount,
          카드: 0,
          분류: cat,
        }),
      });
    }

    setSaving(true);
    try {
      await onSubmitRepayment(rows);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '상환 기록 저장 중 오류가 발생했습니다.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="repay-modal-title"
    >
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="repay-modal-title" className="text-base font-semibold text-slate-900">
              즉시 상환 기록
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {loan.대출장소} · {loan.대출명목} (현재 잔액 {formatKRW(loan.현재잔액)})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="닫기"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="repay-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                상환일자
              </label>
              <input
                id="repay-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm font-mono-num text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="repay-account" className="block text-xs font-medium text-slate-700 mb-1.5">
                출금통장
              </label>
              <input
                id="repay-account"
                type="text"
                list="repay-bank-list"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder="출금통장 선택 또는 입력"
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <datalist id="repay-bank-list">
                {bankOptions.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Principal & Interest split inputs */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="repay-principal" className="text-xs font-semibold text-slate-800">
                  원금 상환액 (금융/보험 &gt; 대출원금상환)
                </label>
                {loan.현재잔액 > 0 && (
                  <button
                    type="button"
                    onClick={() => setPrincipalStr(String(loan.현재잔액))}
                    className="text-[11px] font-medium text-blue-600 hover:underline whitespace-nowrap"
                  >
                    전액 입력
                  </button>
                )}
              </div>
              <input
                id="repay-principal"
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={principalStr}
                onChange={(e) => setPrincipalStr(e.target.value)}
                placeholder="0"
                className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="repay-interest" className="text-xs font-semibold text-slate-800">
                  이자 납부액 (금융/보험 &gt; 대출이자)
                </label>
                {estimatedMonthlyInterest > 0 && (
                  <button
                    type="button"
                    onClick={() => setInterestStr(String(estimatedMonthlyInterest))}
                    className="text-[11px] font-medium text-blue-600 hover:underline whitespace-nowrap"
                  >
                    예상 월 이자 ({formatKRW(estimatedMonthlyInterest)})
                  </button>
                )}
              </div>
              <input
                id="repay-interest"
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={interestStr}
                onChange={(e) => setInterestStr(e.target.value)}
                placeholder="0"
                className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">이번 총 납부액</span>
                <span className="font-mono-num font-bold text-red-600 text-sm">
                  {formatKRW(totalRepayment)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">상환 후 예상 잔액</span>
                <span className="font-mono-num font-semibold text-slate-900">
                  {formatKRW(remainingAfter)}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 pt-0.5">
                원금과 이자를 모두 입력하면 가계부 지출 내역에 각각 분리되어 2건이 동시 등록됩니다.
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="repay-memo" className="block text-xs font-medium text-slate-700 mb-1.5">
              메모 (선택)
            </label>
            <input
              id="repay-memo"
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="예: 12월 정기상환, 중도상환"
              className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {saving ? '기록 중...' : '상환 기록 저장'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
