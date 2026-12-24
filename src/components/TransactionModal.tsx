import React, { useEffect, useMemo, useState } from 'react';
import { X, ChevronDown, Star, Landmark } from 'lucide-react';
import {
  LoanWithStats,
  MetaRow,
  Template,
  TemplateDraft,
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
import { buildSeparatedCategories } from '../constants/categories';

interface TransactionModalProps {
  isOpen: boolean;
  editingTransaction: Transaction | null;
  defaultDate?: string;
  metaRows: MetaRow[];
  existingTransactions: Transaction[];
  loans: LoanWithStats[];
  templates: Template[];
  onClose: () => void;
  onSave: (payload: {
    isEdit: boolean;
    oldYear?: string;
    oldLoanId?: string;
    oldTransaction?: Transaction;
    row: TransactionDraft;
  }) => Promise<void> | void;
  onAddTemplate: (template: TemplateDraft) => Promise<void> | void;
  onDeleteTemplate: (template: Template) => void;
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
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-medium text-slate-700 mb-1.5"
        >
          {label}
        </label>
      )}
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
            aria-label={`${label || '항목'} 목록 열기`}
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
  loans,
  templates,
  onClose,
  onSave,
  onAddTemplate,
  onDeleteTemplate,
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
  const [selectedMajor, setSelectedMajor] = useState('');
  const [selectedMinor, setSelectedMinor] = useState('');
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [tag, setTag] = useState('');
  const [isWaste, setIsWaste] = useState(false);
  const [loanId, setLoanId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Template save inline state
  const [showSaveTemplateBox, setShowSaveTemplateBox] = useState(false);
  const [templateNameInput, setTemplateNameInput] = useState('');
  const [savingTemplate, setSavingTemplate] = useState(false);

  // Separated expense / income category catalogs
  const separatedCategories = useMemo(
    () => buildSeparatedCategories(existingTransactions, metaRows),
    [existingTransactions, metaRows]
  );

  const activeCatalog =
    type === '수입' ? separatedCategories.income : separatedCategories.expense;

  const filteredTemplates = useMemo(
    () => templates.filter((tpl) => tpl.구분 === type),
    [templates, type]
  );

  const { bankOptions, cardOptions } = useMemo(() => {
    const bankSet = new Set<string>();
    const cardSet = new Set<string>();

    for (const row of metaRows) {
      if (!row.값) continue;
      if (row.유형 === '통장') bankSet.add(row.값);
      else if (row.유형 === '카드분류') cardSet.add(row.값);
    }

    for (const tx of existingTransactions) {
      if (tx.통장) bankSet.add(tx.통장);
      if (tx.카드분류) cardSet.add(tx.카드분류);
    }

    return {
      bankOptions: [...bankSet].sort((a, b) => a.localeCompare(b, 'ko')),
      cardOptions: [...cardSet].sort((a, b) => a.localeCompare(b, 'ko')),
    };
  }, [metaRows, existingTransactions]);

  const applyCategoryToControls = (
    rawCat: string,
    targetType: TransactionType
  ) => {
    const catalog =
      targetType === '수입'
        ? separatedCategories.income
        : separatedCategories.expense;
    const catInfo = splitCategory(rawCat);
    if (!rawCat.trim()) {
      setCategory('');
      setSelectedMajor('');
      setSelectedMinor('');
      setCustomCategoryMode(false);
      return;
    }

    setCategory(catInfo.분류);
    const majorExists = catalog.majors.includes(catInfo.대분류);
    const minorsForMajor = majorExists ? catalog.byMajor[catInfo.대분류] || [] : [];
    const minorMatches =
      !catInfo.소분류 || minorsForMajor.includes(catInfo.소분류);

    if (majorExists && minorMatches) {
      setSelectedMajor(catInfo.대분류);
      setSelectedMinor(catInfo.소분류);
      setCustomCategoryMode(false);
    } else {
      setSelectedMajor('');
      setSelectedMinor('');
      setCustomCategoryMode(true);
    }
  };

  const separatedCategoriesRef = React.useRef(separatedCategories);
  separatedCategoriesRef.current = separatedCategories;

  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    setShowSaveTemplateBox(false);
    setTemplateNameInput('');

    if (editingTransaction) {
      const txType = editingTransaction.구분;
      setType(txType);
      setDate(editingTransaction.날짜 || getTodayISO());
      setMerchant(editingTransaction.사용처 || '');
      setMemo(editingTransaction.내역 || '');
      setAmountStr(editingTransaction.금액 ? String(editingTransaction.금액) : '');
      setCashStr(editingTransaction.현금 ? String(editingTransaction.현금) : '');
      setCardStr(editingTransaction.카드 ? String(editingTransaction.카드) : '');
      setBank(editingTransaction.통장 || '');
      setCardType(editingTransaction.카드분류 || '');
      const catalog =
        txType === '수입'
          ? separatedCategoriesRef.current.income
          : separatedCategoriesRef.current.expense;
      const rawCat = editingTransaction.분류 || '';
      if (!rawCat.trim()) {
        setCategory('');
        setSelectedMajor('');
        setSelectedMinor('');
        setCustomCategoryMode(false);
      } else {
        const catInfo = splitCategory(rawCat);
        setCategory(catInfo.분류);
        const majorExists = catalog.majors.includes(catInfo.대분류);
        const minorsForMajor = majorExists ? catalog.byMajor[catInfo.대분류] || [] : [];
        const minorMatches =
          !catInfo.소분류 || minorsForMajor.includes(catInfo.소분류);
        if (majorExists && minorMatches) {
          setSelectedMajor(catInfo.대분류);
          setSelectedMinor(catInfo.소분류);
          setCustomCategoryMode(false);
        } else {
          setSelectedMajor('');
          setSelectedMinor('');
          setCustomCategoryMode(true);
        }
      }
      setTag(editingTransaction.태그 || '');
      setIsWaste(isWasteValue(editingTransaction.낭비));
      setLoanId(editingTransaction.loan_id || '');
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
      setSelectedMajor('');
      setSelectedMinor('');
      setCustomCategoryMode(false);
      setTag('');
      setIsWaste(false);
      setLoanId('');
    }
  }, [isOpen, editingTransaction?.id, defaultDate]);

  const parsedCategory = useMemo(() => splitCategory(category), [category]);

  const minorOptionsForSelectedMajor = useMemo(() => {
    if (!selectedMajor) return [];
    return activeCatalog.byMajor[selectedMajor] || [];
  }, [activeCatalog, selectedMajor]);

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
    if (nextType === type) return;
    setType(nextType);

    const nextCatalog =
      nextType === '수입'
        ? separatedCategories.income
        : separatedCategories.expense;

    const currentTrimmed = category.trim();
    const existsInNext =
      currentTrimmed !== '' && nextCatalog.fullList.includes(currentTrimmed);

    if (!existsInNext) {
      setCategory('');
      setSelectedMajor('');
      setSelectedMinor('');
      setCustomCategoryMode(false);
    } else {
      const parsed = splitCategory(currentTrimmed);
      setSelectedMajor(parsed.대분류);
      setSelectedMinor(parsed.소분류);
    }

    if (nextType === '수입') {
      setIsWaste(false);
      setCardType('');
    } else {
      const cashNum = parseNumInput(cashStr);
      const cardNum = parseNumInput(cardStr);
      if (cashNum + cardNum > 0) {
        setAmountStr(String(cashNum + cardNum));
      }
    }
  };

  const handleApplyTemplate = (tpl: Template) => {
    // Fill every field from template EXCEPT keep the currently selected `date` intact!
    setMerchant(tpl.사용처 || '');
    setMemo(tpl.내역 || '');
    setAmountStr(tpl.금액 ? String(tpl.금액) : '');
    setCashStr(tpl.현금 ? String(tpl.현금) : '');
    setCardStr(tpl.카드 ? String(tpl.카드) : '');
    setBank(tpl.통장 || '');
    setCardType(tpl.구분 === '지출' ? tpl.카드분류 || '' : '');
    applyCategoryToControls(tpl.분류 || '', tpl.구분);
    setTag(tpl.태그 || '');
    setIsWaste(tpl.구분 === '지출' && isWasteValue(tpl.낭비));
    setLoanId(tpl.loan_id || '');
    setFormError('');
  };

  const handleOpenSaveTemplate = () => {
    if (!showSaveTemplateBox) {
      setTemplateNameInput(memo.trim() || merchant.trim() || '');
      setShowSaveTemplateBox(true);
    } else {
      setShowSaveTemplateBox(false);
    }
  };

  const handleConfirmSaveTemplate = async () => {
    const tplName = templateNameInput.trim();
    if (!tplName) {
      setFormError('저장할 템플릿 이름을 입력해 주세요.');
      return;
    }

    const cash = type === '지출' ? parseNumInput(cashStr) : 0;
    const card = type === '지출' ? parseNumInput(cardStr) : 0;
    let amount = parseNumInput(amountStr);
    if (type === '지출' && amount === 0 && cash + card > 0) {
      amount = cash + card;
    }

    const catInfo = category.trim() ? splitCategory(category) : { 분류: '' };

    const draft: TemplateDraft = {
      템플릿명: tplName,
      구분: type,
      사용처: merchant.trim(),
      내역: memo.trim(),
      금액: amount,
      현금: cash,
      카드: card,
      통장: bank.trim(),
      카드분류: type === '지출' ? cardType.trim() : '',
      분류: catInfo.분류,
      태그: tag.trim(),
      낭비: type === '지출' && isWaste ? 'Y' : '',
      ...(loanId ? { loan_id: loanId } : {}),
    };

    setSavingTemplate(true);
    setFormError('');
    try {
      await onAddTemplate(draft);
      setShowSaveTemplateBox(false);
      setTemplateNameInput('');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : '템플릿 저장 중 오류가 발생했습니다.'
      );
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleMajorSelectChange = (major: string) => {
    setSelectedMajor(major);
    if (!major) {
      setSelectedMinor('');
      setCategory('');
      return;
    }
    const minors = activeCatalog.byMajor[major] || [];
    const nextMinor = minors[0] || '';
    setSelectedMinor(nextMinor);
    setCategory(nextMinor ? `${major}>${nextMinor}` : major);
  };

  const handleMinorSelectChange = (minor: string) => {
    if (minor === '__custom__') {
      setCustomCategoryMode(true);
      setCategory(selectedMajor ? `${selectedMajor}>` : '');
      return;
    }
    setSelectedMinor(minor);
    setCategory(
      selectedMajor
        ? minor
          ? `${selectedMajor}>${minor}`
          : selectedMajor
        : minor
    );
  };

  const toggleCustomCategoryMode = () => {
    if (customCategoryMode) {
      const parsed = splitCategory(category);
      if (activeCatalog.majors.includes(parsed.대분류)) {
        const minors = activeCatalog.byMajor[parsed.대분류] || [];
        setSelectedMajor(parsed.대분류);
        setSelectedMinor(
          minors.includes(parsed.소분류) ? parsed.소분류 : minors[0] || ''
        );
      } else {
        setSelectedMajor('');
        setSelectedMinor('');
      }
      setCustomCategoryMode(false);
    } else {
      setCustomCategoryMode(true);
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
      ...(loanId ? { loan_id: loanId } : { loan_id: '' }),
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
        oldLoanId: editingTransaction?.loan_id,
        oldTransaction: editingTransaction || undefined,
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
          {/* 자주 쓰는 내역 (Templates) 가로 스크롤 칩 영역 */}
          {filteredTemplates.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  자주 쓰는 {type} 내역 불러오기
                </span>
                <span className="text-[11px] text-slate-400">
                  클릭 시 날짜를 제외한 항목 자동 입력
                </span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1.5">
                {filteredTemplates.map((tpl) => (
                  <div
                    key={tpl.template_id}
                    className="inline-flex items-center shrink-0 rounded-lg border border-slate-200 bg-slate-50 hover:border-blue-300 hover:bg-blue-50/60 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => handleApplyTemplate(tpl)}
                      className="pl-2.5 pr-1.5 py-1.5 text-xs font-medium text-slate-800 whitespace-nowrap flex items-center gap-1.5"
                    >
                      <span>{tpl.템플릿명}</span>
                      {tpl.금액 > 0 && (
                        <span className="font-mono-num text-slate-500">
                          · {formatKRW(tpl.금액)}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTemplate(tpl)}
                      aria-label={`${tpl.템플릿명} 템플릿 삭제`}
                      title="템플릿 삭제"
                      className="pr-2 pl-1 py-1.5 text-slate-400 hover:text-red-600 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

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
                {type === '수입' ? '입금처 / 출처' : '사용처'}
              </label>
              <input
                id="tx-merchant"
                type="text"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder={
                  type === '수입'
                    ? '예: 회사 급여, 은행 이자'
                    : '예: 스타벅스, 쿠팡'
                }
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
                placeholder={
                  type === '수입'
                    ? '예: 12월 월급, 연말정산 환급'
                    : '예: 점심 식사, 생필품 구매'
                }
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          {/* 분류 (2단계 연동 대분류 -> 소분류 + 직접 입력 전환) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">
                {type === '수입' ? '수입 분류' : '지출 분류'}
              </span>
              <button
                type="button"
                onClick={toggleCustomCategoryMode}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                {customCategoryMode ? '목록에서 선택' : '직접 입력'}
              </button>
            </div>

            {customCategoryMode ? (
              <div>
                <ComboboxField
                  id="tx-category-custom"
                  label=""
                  value={category}
                  placeholder={
                    type === '수입'
                      ? '예: 주수입>급여 (직접 입력)'
                      : '예: 식비>외식 (직접 입력)'
                  }
                  options={activeCatalog.fullList}
                  onChange={setCategory}
                />
                {category.trim() && (
                  <p className="mt-1 text-xs text-slate-500">
                    대분류:{' '}
                    <span className="font-medium text-slate-700">
                      {parsedCategory.대분류}
                    </span>
                    {parsedCategory.소분류 && (
                      <>
                        <span className="mx-1.5 text-slate-300">·</span>
                        소분류:{' '}
                        <span className="font-medium text-slate-700">
                          {parsedCategory.소분류}
                        </span>
                      </>
                    )}
                  </p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tx-major-select" className="sr-only">
                    대분류 선택
                  </label>
                  <select
                    id="tx-major-select"
                    value={selectedMajor}
                    onChange={(e) => handleMajorSelectChange(e.target.value)}
                    className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="">대분류 선택</option>
                    {activeCatalog.majors.map((major) => (
                      <option key={major} value={major}>
                        {major}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="tx-minor-select" className="sr-only">
                    소분류 선택
                  </label>
                  <select
                    id="tx-minor-select"
                    value={selectedMinor}
                    disabled={!selectedMajor}
                    onChange={(e) => handleMinorSelectChange(e.target.value)}
                    className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-400"
                  >
                    {!selectedMajor ? (
                      <option value="">대분류를 먼저 선택하세요</option>
                    ) : (
                      <>
                        {minorOptionsForSelectedMajor.length === 0 && (
                          <option value="">소분류 없음</option>
                        )}
                        {minorOptionsForSelectedMajor.map((minor) => (
                          <option key={minor} value={minor}>
                            {minor}
                          </option>
                        ))}
                        <option value="__custom__">+ 직접 입력...</option>
                      </>
                    )}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 통장 & 카드분류 */}
          {type === '지출' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ComboboxField
                id="tx-bank"
                label="출금통장"
                value={bank}
                placeholder="예: 카카오뱅크, 국민은행"
                options={bankOptions}
                onChange={setBank}
              />
              <ComboboxField
                id="tx-cardtype"
                label="카드분류"
                value={cardType}
                placeholder="예: 현대카드, 삼성카드"
                options={cardOptions}
                onChange={setCardType}
              />
            </div>
          ) : (
            <div>
              <ComboboxField
                id="tx-bank"
                label="입금통장"
                value={bank}
                placeholder="예: 급여통장, 카카오뱅크"
                options={bankOptions}
                onChange={setBank}
              />
            </div>
          )}

          {/* 대출 연동 (선택) */}
          {loans.length > 0 && (
            <div>
              <label
                htmlFor="tx-loan-link"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1.5"
              >
                <Landmark className="w-3.5 h-3.5 text-slate-400" />
                대출 연동 (선택)
              </label>
              <select
                id="tx-loan-link"
                value={loanId}
                onChange={(e) => setLoanId(e.target.value)}
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              >
                <option value="">연동 안 함</option>
                {loans.map((loan) => (
                  <option key={loan.loan_id} value={loan.loan_id}>
                    [{loan.대출장소 || '대출'}] {loan.대출명목} ({loan.상태})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 태그 & 낭비 체크박스 */}
          <div
            className={`grid grid-cols-1 ${
              type === '지출' ? 'sm:grid-cols-2 items-end' : ''
            } gap-4`}
          >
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
                placeholder={
                  type === '수입' ? '예: #정기수입 #상여' : '예: #모임 #고정비'
                }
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

          {/* 자주 쓰는 내역으로 저장 인라인 박스 */}
          {showSaveTemplateBox && (
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2.5">
              <label
                htmlFor="tpl-name-input"
                className="block text-xs font-semibold text-amber-900"
              >
                자주 쓰는 내역(템플릿) 이름 입력
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="tpl-name-input"
                  type="text"
                  value={templateNameInput}
                  onChange={(e) => setTemplateNameInput(e.target.value)}
                  placeholder="예: 점심 식사, 정기 적금, 월급"
                  className="flex-1 h-9 px-3 text-sm text-slate-900 bg-white border border-amber-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                />
                <button
                  type="button"
                  disabled={savingTemplate}
                  onClick={() => void handleConfirmSaveTemplate()}
                  className="px-3.5 h-9 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {savingTemplate ? '저장 중...' : '템플릿 저장'}
                </button>
              </div>
              <p className="text-[11px] text-amber-800">
                구글 시트 Templates 시트에 저장되어 PC와 모바일 모두에서 바로 불러올 수 있습니다.
              </p>
            </div>
          )}

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {formError}
            </div>
          )}

          {/* Footer actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={handleOpenSaveTemplate}
              disabled={saving || savingTemplate}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                showSaveTemplateBox
                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Star className="w-3.5 h-3.5 text-amber-500" />
              자주 쓰는 내역으로 저장
            </button>

            <div className="flex items-center gap-2">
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
          </div>
        </form>
      </div>
    </div>
  );
};
