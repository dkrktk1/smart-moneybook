import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Star, Pencil, Trash2, Check, RotateCcw } from 'lucide-react';
import {
  Template,
  TemplateDraft,
  TransactionType,
} from '../types/ledger';
import { formatKRW, isWasteValue, splitCategory } from '../utils/format';
import { SeparatedCategories } from '../constants/categories';

interface TemplateManagerModalProps {
  isOpen: boolean;
  initialType: TransactionType;
  templates: Template[];
  separatedCategories: SeparatedCategories;
  bankOptions: string[];
  cardOptions: string[];
  onClose: () => void;
  onSelect: (template: Template) => void;
  onUpdate: (oldTemplate: Template, updatedDraft: TemplateDraft) => void;
  onDelete: (template: Template) => void;
}

export const TemplateManagerModal: React.FC<TemplateManagerModalProps> = ({
  isOpen,
  initialType,
  templates,
  separatedCategories,
  bankOptions,
  cardOptions,
  onClose,
  onSelect,
  onUpdate,
  onDelete,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [filterType, setFilterType] = useState<'all' | TransactionType>(initialType);
  const [editingTpl, setEditingTpl] = useState<Template | null>(null);

  // Edit form fields
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<TransactionType>('지출');
  const [editMerchant, setEditMerchant] = useState('');
  const [editMemo, setEditMemo] = useState('');
  const [editAmountStr, setEditAmountStr] = useState('');
  const [editCashStr, setEditCashStr] = useState('');
  const [editCardStr, setEditCardStr] = useState('');
  const [editBank, setEditBank] = useState('');
  const [editCardType, setEditCardType] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editTag, setEditTag] = useState('');
  const [editIsWaste, setEditIsWaste] = useState(false);
  const [editError, setEditError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setFilterType(initialType);
      setEditingTpl(null);
      setEditError('');
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, initialType]);

  const filteredTemplates = useMemo(() => {
    if (filterType === 'all') return templates;
    return templates.filter((tpl) => tpl.구분 === filterType);
  }, [templates, filterType]);

  const editCategoryOptions = useMemo(() => {
    return editType === '수입'
      ? separatedCategories.income.fullList
      : separatedCategories.expense.fullList;
  }, [editType, separatedCategories]);

  const startEditing = (tpl: Template) => {
    setEditingTpl(tpl);
    setEditName(tpl.템플릿명 || '');
    setEditType(tpl.구분);
    setEditMerchant(tpl.사용처 || '');
    setEditMemo(tpl.내역 || '');
    setEditAmountStr(tpl.금액 ? String(tpl.금액) : '');
    setEditCashStr(tpl.현금 ? String(tpl.현금) : '');
    setEditCardStr(tpl.카드 ? String(tpl.카드) : '');
    setEditBank(tpl.통장 || '');
    setEditCardType(tpl.카드분류 || '');
    setEditCategory(tpl.분류 || '');
    setEditTag(tpl.태그 || '');
    setEditIsWaste(tpl.구분 === '지출' && isWasteValue(tpl.낭비));
    setEditError('');
  };

  const cancelEditing = () => {
    setEditingTpl(null);
    setEditError('');
  };

  const parseNum = (val: string): number => {
    const clean = val.replace(/[^0-9-]/g, '');
    const num = Number(clean);
    return Number.isFinite(num) ? Math.max(0, num) : 0;
  };

  const handleEditCashChange = (val: string) => {
    setEditCashStr(val);
    if (editType === '지출') {
      const sum = parseNum(val) + parseNum(editCardStr);
      setEditAmountStr(sum > 0 ? String(sum) : '');
    }
  };

  const handleEditCardChange = (val: string) => {
    setEditCardStr(val);
    if (editType === '지출') {
      const sum = parseNum(editCashStr) + parseNum(val);
      setEditAmountStr(sum > 0 ? String(sum) : '');
    }
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTpl) return;

    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError('템플릿 이름을 입력해 주세요.');
      return;
    }

    const cash = editType === '지출' ? parseNum(editCashStr) : 0;
    const card = editType === '지출' ? parseNum(editCardStr) : 0;
    let amount = parseNum(editAmountStr);
    if (editType === '지출' && amount === 0 && cash + card > 0) {
      amount = cash + card;
    }

    const catInfo = editCategory.trim()
      ? splitCategory(editCategory)
      : { 분류: '' };

    const draft: TemplateDraft = {
      템플릿명: trimmedName,
      구분: editType,
      사용처: editMerchant.trim(),
      내역: editMemo.trim(),
      금액: amount,
      현금: cash,
      카드: card,
      통장: editBank.trim(),
      카드분류: editType === '지출' ? editCardType.trim() : '',
      분류: catInfo.분류,
      태그: editTag.trim(),
      낭비: editType === '지출' && editIsWaste ? 'Y' : '',
      ...(editingTpl.loan_id ? { loan_id: editingTpl.loan_id } : {}),
    };

    onUpdate(editingTpl, draft);
    setEditingTpl(null);
    setEditError('');
  };

  const isPointerOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="template-manager-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isPointerOutside(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isPointerOutside(e)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      className="m-auto w-[calc(100vw-2rem)] max-w-xl max-h-[88vh] p-0 bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden backdrop:bg-slate-900/55 backdrop:backdrop-blur-[2px] open:flex open:flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-500 shrink-0" />
          <div>
            <h1
              id="template-manager-title"
              className="text-base font-semibold text-slate-900"
            >
              {editingTpl ? '자주 쓰는 내역 수정' : '자주 쓰는 내역 불러오기'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {editingTpl
                ? '수정 후 저장하면 구글 시트 Templates에 즉시 반영됩니다.'
                : '항목을 선택하면 날짜를 제외한 내용이 자동으로 입력됩니다.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="팝업 닫기"
          className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {editingTpl ? (
        /* Edit Form View */
        <form
          onSubmit={handleSaveEdit}
          className="overflow-y-auto px-5 py-4 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-tpl-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                템플릿명
              </label>
              <input
                id="edit-tpl-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1">
                구분
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg h-10">
                <button
                  type="button"
                  onClick={() => setEditType('지출')}
                  className={`text-xs font-semibold rounded-md transition-colors ${
                    editType === '지출'
                      ? 'bg-white text-red-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  지출
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditType('수입');
                    setEditIsWaste(false);
                    setEditCardType('');
                  }}
                  className={`text-xs font-semibold rounded-md transition-colors ${
                    editType === '수입'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  수입
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-tpl-merchant"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {editType === '수입' ? '입금처 / 출처' : '사용처'}
              </label>
              <input
                id="edit-tpl-merchant"
                type="text"
                value={editMerchant}
                onChange={(e) => setEditMerchant(e.target.value)}
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="edit-tpl-memo"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                내역
              </label>
              <input
                id="edit-tpl-memo"
                type="text"
                value={editMemo}
                onChange={(e) => setEditMemo(e.target.value)}
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          {editType === '지출' ? (
            <div className="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label
                  htmlFor="edit-tpl-cash"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  현금 (원)
                </label>
                <input
                  id="edit-tpl-cash"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={editCashStr}
                  onChange={(e) => handleEditCashChange(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-tpl-card"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  카드 (원)
                </label>
                <input
                  id="edit-tpl-card"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={editCardStr}
                  onChange={(e) => handleEditCardChange(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-tpl-amount"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  총 금액 (원)
                </label>
                <input
                  id="edit-tpl-amount"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={editAmountStr}
                  onChange={(e) => setEditAmountStr(e.target.value)}
                  className="w-full h-9 px-2.5 text-sm font-mono-num font-semibold text-right text-red-600 bg-white border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="edit-tpl-income"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                수입 금액 (원)
              </label>
              <input
                id="edit-tpl-income"
                type="number"
                min="0"
                inputMode="numeric"
                value={editAmountStr}
                onChange={(e) => setEditAmountStr(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono-num font-semibold text-right text-blue-600 bg-white border border-slate-200 rounded-lg"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="edit-tpl-category"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              분류 (대분류&gt;소분류)
            </label>
            <input
              id="edit-tpl-category"
              type="text"
              list="edit-tpl-cat-list"
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              placeholder="예: 식비>커피/음료"
              className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            <datalist id="edit-tpl-cat-list">
              {editCategoryOptions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-tpl-bank"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {editType === '수입' ? '입금통장' : '출금통장'}
              </label>
              <input
                id="edit-tpl-bank"
                type="text"
                list="edit-tpl-bank-list"
                value={editBank}
                onChange={(e) => setEditBank(e.target.value)}
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg"
              />
              <datalist id="edit-tpl-bank-list">
                {bankOptions.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>

            {editType === '지출' && (
              <div>
                <label
                  htmlFor="edit-tpl-cardtype"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  카드분류
                </label>
                <input
                  id="edit-tpl-cardtype"
                  type="text"
                  list="edit-tpl-card-list"
                  value={editCardType}
                  onChange={(e) => setEditCardType(e.target.value)}
                  className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg"
                />
                <datalist id="edit-tpl-card-list">
                  {cardOptions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor="edit-tpl-tag"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                태그
              </label>
              <input
                id="edit-tpl-tag"
                type="text"
                value={editTag}
                onChange={(e) => setEditTag(e.target.value)}
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg"
              />
            </div>

            {editType === '지출' && (
              <label className="flex items-center gap-2 h-10 px-3 rounded-lg border border-slate-200 bg-white cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={editIsWaste}
                  onChange={(e) => setEditIsWaste(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span className="text-xs font-medium text-slate-700">
                  낭비 지출로 표시
                </span>
              </label>
            )}
          </div>

          {editError && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {editError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={cancelEditing}
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              목록으로
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              수정 저장
            </button>
          </div>
        </form>
      ) : (
        /* Template List View */
        <>
          {/* Filter tabs */}
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
              {(['all', '지출', '수입'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterType(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filterType === tab
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all' ? `전체 (${templates.length})` : tab}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {filteredTemplates.length}개 항목
            </span>
          </div>

          {/* Scrollable List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredTemplates.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <p className="text-sm font-medium text-slate-600">
                  저장된 자주 쓰는 내역이 없습니다.
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  거래 입력 화면 하단의 &apos;자주 쓰는 내역으로 저장&apos; 버튼으로 템플릿을 추가해 보세요.
                </p>
              </div>
            ) : (
              filteredTemplates.map((tpl) => {
                const paymentText = [tpl.통장, tpl.카드분류]
                  .filter(Boolean)
                  .join(' · ');
                const subText = [tpl.사용처, tpl.내역]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div
                    key={tpl.template_id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(tpl);
                        onClose();
                      }}
                      className="flex-1 min-w-0 text-left group"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                            tpl.구분 === '수입'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-red-50 text-red-600'
                          }`}
                        >
                          {tpl.구분}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                          {tpl.템플릿명}
                        </span>
                        {tpl.금액 > 0 && (
                          <span
                            className={`text-xs font-mono-num font-semibold ${
                              tpl.구분 === '수입'
                                ? 'text-blue-600'
                                : 'text-slate-800'
                            }`}
                          >
                            {tpl.구분 === '수입' ? '+' : '-'}
                            {formatKRW(tpl.금액)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                        {tpl.분류 && <span>{tpl.분류}</span>}
                        {tpl.분류 && subText && <span aria-hidden="true">·</span>}
                        {subText && <span className="truncate">{subText}</span>}
                        {paymentText && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-400">{paymentText}</span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditing(tpl)}
                        title="수정"
                        aria-label={`${tpl.템플릿명} 수정`}
                        className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(tpl)}
                        title="삭제"
                        aria-label={`${tpl.템플릿명} 삭제`}
                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              닫기
            </button>
          </div>
        </>
      )}
    </dialog>
  );
};
