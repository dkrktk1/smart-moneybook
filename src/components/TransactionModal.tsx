import React, { useEffect, useMemo, useState } from 'react';
import { X, ChevronDown } from 'lucide-react';
import {
  MetaRow,
  Transaction,
  TransactionDraft,
  TransactionType,
} from '../types/ledger';
import {
  formatKRW,
  generateDedupKey,
  getTodayISO,
  getYearFromDate,
  isWasteValue,
  splitCategory,
} from '../utils/format';

interface TransactionModalProps {
  isOpen: boolean;
  editingTransaction: Transaction | null;
  defaultDate?: string;
  metaRows: MetaRow[];
  existingTransactions: Transaction[];
  onClose: () => void;
  onSave: (payload: {
    isEdit: boolean;
    oldYear?: string;
    row: TransactionDraft;
  }) => Promise<void>;
}

interface ComboboxFieldProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  options: string[];
  onChange: (value: string) => void;
}

const ComboboxField: React.FC<ComboboxFieldProps> = ({
  id,
  label,
  value,
  placeholder,
  options,
  onChange,
}) => {
  const [open, setOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options.slice(0, 40);
    return options
      .filter((opt) => opt.toLowerCase().includes(q))
      .slice(0, 40);
  }, [options, value]);

  return (
    <div className="relative">
      <label
        htmlFor={id}
        className="block text-xs font-medium text-slate-700 mb-1.5"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            setTimeout(() => setOpen(false), 150);
          }}
          autoComplete="off"
          className="w-full h-10 pl-3 pr-9 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
        />
        {options.length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => {
              e.preventDefault();
              setOpen((prev) => !prev);
            }}
            aria-label={`${label} 목록 열기`}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && filtered.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg py-1">
          {filtered.map((opt) => (
            <li key={opt}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-sm hover:bg-slate-50 transition-colors ${
                  opt === value
                    ? 'bg-blue-50 text-blue-700 font-medium'
                    : 'text-slate-700'
                }`}
              >
                {opt}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  editingTransaction,
  defaultDate,
  metaRows,
  existingTransactions,
  onClose,
  onSave,
}) => {
  const [type, setType] = useState<TransactionType>('지출');
  const [date, setDate] = useState(getTodayISO());
  const [merchant, setMerchant] = useState('');
  const [memo, setMemo] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [cashStr, setCashStr] = useState('');
  const [cardStr, setCardStr] = useState('');
  const [bank, setBank] = useState('');
  const [cardType, setCardType] = useState('');
  const [category, setCategory] = useState('');
  const [tag, setTag] = useState('');
  const [isWaste, setIsWaste] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    if (editingTransaction) {
      setType(editingTransaction.구분);
      setDate(editingTransaction.날짜 || getTodayISO());
      setMerchant(editingTransaction.사용처 || '');
      setMemo(editingTransaction.내역 || '');
      setAmountStr(editingTransaction.금액 ? String(editingTransaction.금액) : '');
      setCashStr(editingTransaction.현금 ? String(editingTransaction.현금) : '');
      setCardStr(editingTransaction.카드 ? String(editingTransaction.카드) : '');
      setBank(editingTransaction.통장 || '');
      setCardType(editingTransaction.카드분류 || '');
      setCategory(editingTransaction.분류 || '');
      setTag(editingTransaction.태그 || '');
      setIsWaste(isWasteValue(editingTransaction.낭비));
    } else {
      setType('지출');
      setDate(defaultDate || getTodayISO());
      setMerchant('');
      setMemo('');
      setAmountStr('');
      setCashStr('');
      setCardStr('');
      setBank('');
      setCardType('');
      setCategory('');
      setTag('');
      setIsWaste(false);
    }
  }, [isOpen, editingTransaction, defaultDate]);

  const { categoryOptions, bankOptions, cardOptions } = useMemo(() => {
    const catSet = new Set<string>();
    const bankSet = new Set<string>();
    const cardSet = new Set<string>();

    for (const row of metaRows) {
      if (!row.값) continue;
      if (row.유형 === '분류') catSet.add(row.값);
      else if (row.유형 === '통장') bankSet.add(row.값);
      else if (row.유형 === '카드분류') cardSet.add(row.값);
    }

    for (const tx of existingTransactions) {
      if (tx.분류) catSet.add(tx.분류);
      if (tx.통장) bankSet.add(tx.통장);
      if (tx.카드분류) cardSet.add(tx.카드분류);
    }

    return {
      categoryOptions: [...catSet].sort((a, b) => a.localeCompare(b, 'ko')),
      bankOptions: [...bankSet].sort((a, b) => a.localeCompare(b, 'ko')),
      cardOptions: [...cardSet].sort((a, b) => a.localeCompare(b, 'ko')),
    };
  }, [metaRows, existingTransactions]);

  const parsedCategory = useMemo(() => splitCategory(category), [category]);

  const parseNumInput = (val: string): number => {
    const clean = val.replace(/[^0-9-]/g, '');
    const num = Number(clean);
    return Number.isFinite(num) ? Math.max(0, num) : 0;
  };

  const handleCashChange = (val: string) => {
    setCashStr(val);
    if (type === '지출') {
      const nextCash = parseNumInput(val);
      const currCard = parseNumInput(cardStr);
      const sum = nextCash + currCard;
      setAmountStr(sum > 0 ? String(sum) : '');
    }
  };

  const handleCardChange = (val: string) => {
    setCardStr(val);
    if (type === '지출') {
      const currCash = parseNumInput(cashStr);
      const nextCard = parseNumInput(val);
      const sum = currCash + nextCard;
      setAmountStr(sum > 0 ? String(sum) : '');
    }
  };

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === '수입') {
      setIsWaste(false);
    } else {
      const cashNum = parseNumInput(cashStr);
      const cardNum = parseNumInput(cardStr);
      if (cashNum + cardNum > 0) {
        setAmountStr(String(cashNum + cardNum));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setFormError('날짜를 올바르게 입력해 주세요.');
      return;
    }

    const cash = type === '지출' ? parseNumInput(cashStr) : 0;
    const card = type === '지출' ? parseNumInput(cardStr) : 0;
    let amount = parseNumInput(amountStr);
    if (type === '지출' && amount === 0 && cash + card > 0) {
      amount = cash + card;
    }

    if (amount <= 0) {
      setFormError('금액은 0원보다 커야 합니다.');
      return;
    }

    if (!merchant.trim() && !memo.trim()) {
      setFormError('사용처 또는 내역 중 하나 이상을 입력해 주세요.');
      return;
    }

    const catInfo = splitCategory(category);
    const wasteValue =
      type === '지출' && isWaste
        ? editingTransaction?.낭비 && isWasteValue(editingTransaction.낭비)
          ? editingTransaction.낭비
          : 'Y'
        : '';

    const draft: TransactionDraft = {
      ...(editingTransaction ? { id: editingTransaction.id } : {}),
      구분: type,
      날짜: date,
      사용처: merchant.trim(),
      내역: memo.trim(),
      금액: amount,
      현금: cash,
      카드: card,
      통장: bank.trim(),
      카드분류: type === '지출' ? cardType.trim() : '',
      분류: catInfo.분류,
      대분류: catInfo.대분류,
      소분류: catInfo.소분류,
      태그: tag.trim(),
      낭비: wasteValue,
      dedup_key: generateDedupKey({
        날짜: date,
        구분: type,
        사용처: merchant.trim(),
        내역: memo.trim(),
        금액: amount,
        현금: cash,
        카드: card,
        분류: catInfo.분류,
      }),
    };

    setSaving(true);
    try {
      await onSave({
        isEdit: Boolean(editingTransaction),
        oldYear: editingTransaction
          ? getYearFromDate(editingTransaction.날짜)
          : undefined,
        row: draft,
      });
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : '거래 저장 중 오류가 발생했습니다.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const cashVal = parseNumInput(cashStr);
  const cardVal = parseNumInput(cardStr);
  const amountVal = parseNumInput(amountStr);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
    >
      <div className="w-full max-w-xl max-h-[92vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="tx-modal-title" className="text-base font-semibold text-slate-900">
              {editingTransaction ? '거래 내역 수정' : '새 거래 추가'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              저장 시 날짜의 연도 시트에 자동으로 반영됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="모달 닫기"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4">
          {/* 구분 & 날짜 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                구분
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleTypeChange('지출')}
                  className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                    type === '지출'
                      ? 'bg-white text-red-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  지출
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('수입')}
                  className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                    type === '수입'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  수입
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="tx-date"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                날짜
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm font-mono-num text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          {/* 금액 영역 */}
          {type === '지출' ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="tx-cash"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    현금 (원)
                  </label>
                  <input
                    id="tx-cash"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={cashStr}
                    onChange={(e) => handleCashChange(e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="tx-card"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    카드 (원)
                  </label>
                  <input
                    id="tx-card"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={cardStr}
                    onChange={(e) => handleCardChange(e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-3 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-4">
                <label
                  htmlFor="tx-amount"
                  className="text-xs font-semibold text-slate-700 whitespace-nowrap"
                >
                  총 지출 금액 (현금+카드 자동 합산)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="tx-amount"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    placeholder="0"
                    className="w-36 h-9 px-3 text-sm font-mono-num font-semibold text-right text-red-600 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                  />
                  <span className="text-xs text-slate-500 font-medium">원</span>
                </div>
              </div>
              {amountVal > 0 && cashVal + cardVal > 0 && amountVal !== cashVal + cardVal && (
                <p className="text-xs text-amber-700">
                  현금+카드 합계({formatKRW(cashVal + cardVal)})와 총 금액({formatKRW(amountVal)})이 다릅니다.
                </p>
              )}
            </div>
          ) : (
            <div>
              <label
                htmlFor="tx-income-amount"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                수입 금액 (원)
              </label>
              <input
                id="tx-income-amount"
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="예: 3500000"
                required
                className="w-full h-11 px-3 text-base font-mono-num font-semibold text-right text-blue-600 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {amountVal > 0 && (
                <p className="mt-1 text-right text-xs text-slate-500 tabular-nums">
                  {formatKRW(amountVal)}
                </p>
              )}
            </div>
          )}

          {/* 사용처 & 내역 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="tx-merchant"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                사용처
              </label>
              <input
                id="tx-merchant"
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder="예: 스타벅스, 쿠팡, 급여"
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="tx-memo"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                내역
              </label>
              <input
                id="tx-memo"
                type="text"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="예: 점심 식사, 생필품 구매"
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          {/* 분류 */}
          <div>
            <ComboboxField
              id="tx-category"
              label="분류 (대분류>소분류)"
              value={category}
              placeholder="예: 식비>외식 또는 목록에서 선택"
              options={categoryOptions}
              onChange={setCategory}
            />
            {category.trim() && (
              <p className="mt-1 text-xs text-slate-500">
                대분류: <span className="font-medium text-slate-700">{parsedCategory.대분류}</span>
                {parsedCategory.소분류 && (
                  <>
                    <span className="mx-1.5 text-slate-300">·</span>
                    소분류: <span className="font-medium text-slate-700">{parsedCategory.소분류}</span>
                  </>
                )}
              </p>
            )}
          </div>

          {/* 통장 & 카드분류 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ComboboxField
              id="tx-bank"
              label="통장"
              value={bank}
              placeholder="예: 카카오뱅크, 국민은행"
              options={bankOptions}
              onChange={setBank}
            />
            {type === '지출' && (
              <ComboboxField
                id="tx-cardtype"
                label="카드분류"
                value={cardType}
                placeholder="예: 현대카드, 삼성카드"
                options={cardOptions}
                onChange={setCardType}
              />
            )}
          </div>

          {/* 태그 & 낭비 체크박스 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label
                htmlFor="tx-tag"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                태그
              </label>
              <input
                id="tx-tag"
                type="text"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="예: #모임 #고정비"
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            {type === '지출' && (
              <label className="flex items-center gap-2.5 h-10 px-3 rounded-lg border border-slate-200 bg-white cursor-pointer hover:bg-slate-50 transition-colors select-none">
                <input
                  type="checkbox"
                  checked={isWaste}
                  onChange={(e) => setIsWaste(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span className="text-sm font-medium text-slate-700">
                  낭비 지출로 표시
                </span>
              </label>
            )}
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {saving
                ? '저장 중...'
                : editingTransaction
                  ? '수정 저장'
                  : '거래 저장'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
