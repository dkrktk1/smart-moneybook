import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  LoanInput,
  LoanStatus,
  LoanWithStats,
  RepaymentMethod,
} from '../types/ledger';
import { formatKRW, getTodayISO } from '../utils/format';

interface LoanModalProps {
  isOpen: boolean;
  editingLoan: LoanWithStats | null;
  bankOptions: string[];
  onClose: () => void;
  onSave: (payload: {
    isEdit: boolean;
    loan: LoanInput;
    recordIncome: boolean;
    incomeAccount: string;
  }) => Promise<void>;
}

const REPAYMENT_METHODS: RepaymentMethod[] = [
  '원리금균등',
  '원금균등',
  '만기일시',
  '자유상환',
];

export const LoanModal: React.FC<LoanModalProps> = ({
  isOpen,
  editingLoan,
  bankOptions,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [lender, setLender] = useState('');
  const [principalStr, setPrincipalStr] = useState('');
  const [interestRateStr, setInterestRateStr] = useState('');
  const [startDate, setStartDate] = useState(getTodayISO());
  const [maturityDate, setMaturityDate] = useState('');
  const [payDayStr, setPayDayStr] = useState('25');
  const [method, setMethod] = useState<RepaymentMethod>('원리금균등');
  const [earlyFeeRateStr, setEarlyFeeRateStr] = useState('0');
  const [status, setStatus] = useState<LoanStatus>('상환중');
  const [memo, setMemo] = useState('');

  // Auto-record income option (only on new loan creation)
  const [recordIncome, setRecordIncome] = useState(false);
  const [incomeAccount, setIncomeAccount] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const bankOptionsRef = React.useRef(bankOptions);
  bankOptionsRef.current = bankOptions;

  useEffect(() => {
    if (!isOpen) return;
    setError('');

    if (editingLoan) {
      setName(editingLoan.대출명목 || '');
      setLender(editingLoan.대출장소 || '');
      setPrincipalStr(editingLoan.최초원금 ? String(editingLoan.최초원금) : '');
      setInterestRateStr(String(editingLoan.연이자율 ?? ''));
      setStartDate(editingLoan.대출일자 || getTodayISO());
      setMaturityDate(editingLoan.만기일자 || '');
      setPayDayStr(String(editingLoan.월상환일 || 25));
      setMethod(editingLoan.상환방식 || '원리금균등');
      setEarlyFeeRateStr(String(editingLoan.중도상환수수료율 ?? 0));
      setStatus(editingLoan.상태 || '상환중');
      setMemo(editingLoan.메모 || '');
      setRecordIncome(false);
      setIncomeAccount('');
    } else {
      const today = getTodayISO();
      const [y, m, d] = today.split('-').map(Number);
      const nextYearDate = new Date(y + 1, m - 1, d);
      const nextYear = `${nextYearDate.getFullYear()}-${String(nextYearDate.getMonth() + 1).padStart(2, '0')}-${String(nextYearDate.getDate()).padStart(2, '0')}`;
      setName('');
      setLender('');
      setPrincipalStr('');
      setInterestRateStr('');
      setStartDate(today);
      setMaturityDate(nextYear);
      setPayDayStr('25');
      setMethod('원리금균등');
      setEarlyFeeRateStr('0');
      setStatus('상환중');
      setMemo('');
      setRecordIncome(false);
      setIncomeAccount(bankOptionsRef.current[0] || '');
    }
  }, [isOpen, editingLoan?.loan_id]);

  if (!isOpen) return null;

  const principalNum = Math.max(0, Math.round(Number(principalStr) || 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('대출명목을 입력해 주세요.');
      return;
    }
    if (!lender.trim()) {
      setError('대출장소(은행/기관)를 입력해 주세요.');
      return;
    }
    if (principalNum <= 0) {
      setError('최초원금은 0원보다 커야 합니다.');
      return;
    }
    const rate = Number(interestRateStr);
    if (!Number.isFinite(rate) || rate < 0) {
      setError('연이자율을 올바르게 입력해 주세요.');
      return;
    }
    if (!startDate || !maturityDate) {
      setError('대출일자와 만기일자를 모두 입력해 주세요.');
      return;
    }
    if (maturityDate < startDate) {
      setError('만기일자는 대출일자보다 빠를 수 없습니다.');
      return;
    }
    const payDay = Math.min(31, Math.max(1, Math.round(Number(payDayStr) || 1)));
    const earlyFee = Math.max(0, Number(earlyFeeRateStr) || 0);

    const loanPayload: LoanInput = {
      ...(editingLoan ? { loan_id: editingLoan.loan_id } : {}),
      대출명목: name.trim(),
      대출장소: lender.trim(),
      상태: status,
      최초원금: principalNum,
      연이자율: rate,
      대출일자: startDate,
      만기일자: maturityDate,
      월상환일: payDay,
      상환방식: method,
      중도상환수수료율: earlyFee,
      메모: memo.trim(),
    };

    setSaving(true);
    try {
      await onSave({
        isEdit: Boolean(editingLoan),
        loan: loanPayload,
        recordIncome: !editingLoan && recordIncome,
        incomeAccount: !editingLoan && recordIncome ? incomeAccount.trim() : '',
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '대출 정보 저장 중 오류가 발생했습니다.'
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
      aria-labelledby="loan-modal-title"
    >
      <div className="w-full max-w-xl max-h-[92vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="loan-modal-title" className="text-base font-semibold text-slate-900">
              {editingLoan ? '대출 정보 수정' : '새 대출 등록'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              상환 내역과 잔액이 가계부 거래와 자동으로 연동됩니다.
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
              <label htmlFor="loan-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                대출명목
              </label>
              <input
                id="loan-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예: 전세자금대출, 신용대출"
                required
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="loan-lender" className="block text-xs font-medium text-slate-700 mb-1.5">
                대출장소 (은행/기관)
              </label>
              <input
                id="loan-lender"
                type="text"
                value={lender}
                onChange={(e) => setLender(e.target.value)}
                placeholder="예: 카카오뱅크, 국민은행"
                required
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="loan-principal" className="block text-xs font-medium text-slate-700 mb-1.5">
                최초원금 (원)
              </label>
              <input
                id="loan-principal"
                type="number"
                min="0"
                step="10000"
                inputMode="numeric"
                value={principalStr}
                onChange={(e) => setPrincipalStr(e.target.value)}
                placeholder="예: 50000000"
                required
                className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {principalNum > 0 && (
                <p className="mt-1 text-right text-[11px] font-mono-num text-slate-500">
                  {formatKRW(principalNum)}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="loan-rate" className="block text-xs font-medium text-slate-700 mb-1.5">
                연이자율 (%)
              </label>
              <input
                id="loan-rate"
                type="number"
                min="0"
                max="100"
                step="0.01"
                inputMode="decimal"
                value={interestRateStr}
                onChange={(e) => setInterestRateStr(e.target.value)}
                placeholder="예: 4.25"
                required
                className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="loan-start" className="block text-xs font-medium text-slate-700 mb-1.5">
                대출일자
              </label>
              <input
                id="loan-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm font-mono-num text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="loan-maturity" className="block text-xs font-medium text-slate-700 mb-1.5">
                만기일자
              </label>
              <input
                id="loan-maturity"
                type="date"
                value={maturityDate}
                onChange={(e) => setMaturityDate(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm font-mono-num text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="loan-payday" className="block text-xs font-medium text-slate-700 mb-1.5">
                월상환일 (1~31)
              </label>
              <input
                id="loan-payday"
                type="number"
                min="1"
                max="31"
                value={payDayStr}
                onChange={(e) => setPayDayStr(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="loan-method" className="block text-xs font-medium text-slate-700 mb-1.5">
                상환방식
              </label>
              <select
                id="loan-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as RepaymentMethod)}
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              >
                {REPAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="loan-fee" className="block text-xs font-medium text-slate-700 mb-1.5">
                중도상환수수료율 (%)
              </label>
              <input
                id="loan-fee"
                type="number"
                min="0"
                max="20"
                step="0.01"
                inputMode="decimal"
                value={earlyFeeRateStr}
                onChange={(e) => setEarlyFeeRateStr(e.target.value)}
                placeholder="0"
                className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label htmlFor="loan-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                상태
              </label>
              <select
                id="loan-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as LoanStatus)}
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              >
                <option value="상환중">상환중</option>
                <option value="완납">완납</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="loan-memo" className="block text-xs font-medium text-slate-700 mb-1.5">
              메모
            </label>
            <input
              id="loan-memo"
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="금리 변동 주기, 거치 기간 등 참고 사항"
              className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          {!editingLoan && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={recordIncome}
                  onChange={(e) => setRecordIncome(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-slate-800">
                  대출 실행 금액을 수입 내역에도 자동 기록
                </span>
              </label>

              {recordIncome && (
                <div>
                  <label
                    htmlFor="loan-income-account"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    입금통장 선택
                  </label>
                  <input
                    id="loan-income-account"
                    type="text"
                    list="loan-bank-options"
                    value={incomeAccount}
                    onChange={(e) => setIncomeAccount(e.target.value)}
                    placeholder="입금받은 통장을 선택하거나 입력하세요"
                    className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <datalist id="loan-bank-options">
                    {bankOptions.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>
              )}
            </div>
          )}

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
              className="px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {saving ? '저장 중...' : editingLoan ? '수정 저장' : '대출 등록'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
