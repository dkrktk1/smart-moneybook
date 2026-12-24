import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Settings2,
} from 'lucide-react';
import { MetaRow, Transaction } from '../types/ledger';
import {
  formatKRW,
  getMonthFromDate,
  isWasteValue,
} from '../utils/format';
import { buildSeparatedCategories } from '../constants/categories';

interface TransactionsTabProps {
  years: string[];
  selectedYear: string;
  transactions: Transaction[];
  metaRows: MetaRow[];
  loading: boolean;
  isConfigured: boolean;
  initialMajorFilter?: string;
  initialMonthFilter?: number | 'all' | null;
  onClearInitialMajorFilter?: () => void;
  onYearChange: (year: string) => void;
  onAddTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
  onOpenSettings: () => void;
}

const PAGE_SIZE = 50;

export const TransactionsTab: React.FC<TransactionsTabProps> = ({
  years,
  selectedYear,
  transactions,
  metaRows,
  loading,
  isConfigured,
  initialMajorFilter,
  initialMonthFilter,
  onClearInitialMajorFilter,
  onYearChange,
  onAddTransaction,
  onEditTransaction,
  onDeleteTransaction,
  onOpenSettings,
}) => {
  const currentMonthStr = String(new Date().getMonth() + 1);
  const [monthFilter, setMonthFilter] = useState<string>(() =>
    initialMonthFilter === 'all'
      ? 'all'
      : typeof initialMonthFilter === 'number'
        ? String(initialMonthFilter)
        : currentMonthStr
  );
  const [typeFilter, setTypeFilter] = useState<'all' | '지출' | '수입'>('all');
  const [majorFilter, setMajorFilter] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [wasteOnly, setWasteOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  useEffect(() => {
    if (initialMajorFilter) {
      setMajorFilter(initialMajorFilter);
      setTypeFilter('지출');
      if (initialMonthFilter === 'all') {
        setMonthFilter('all');
      } else if (typeof initialMonthFilter === 'number') {
        setMonthFilter(String(initialMonthFilter));
      }
      setPage(1);
      onClearInitialMajorFilter?.();
    }
  }, [initialMajorFilter, initialMonthFilter, onClearInitialMajorFilter]);

  useEffect(() => {
    setPage(1);
  }, [
    selectedYear,
    monthFilter,
    typeFilter,
    majorFilter,
    paymentFilter,
    wasteOnly,
    searchQuery,
  ]);

  const separatedCategories = useMemo(
    () => buildSeparatedCategories(transactions, metaRows),
    [transactions, metaRows]
  );

  const { expenseMajors, incomeMajors, paymentOptions } = useMemo(() => {
    const payments = new Set<string>();

    for (const row of metaRows) {
      if ((row.유형 === '통장' || row.유형 === '카드분류') && row.값) {
        payments.add(row.값.trim());
      }
    }

    for (const tx of transactions) {
      if (tx.통장) payments.add(tx.통장);
      if (tx.카드분류) payments.add(tx.카드분류);
    }

    return {
      expenseMajors: separatedCategories.expense.majors,
      incomeMajors: separatedCategories.income.majors,
      paymentOptions: [...payments].sort((a, b) => a.localeCompare(b, 'ko')),
    };
  }, [metaRows, transactions, separatedCategories]);

  // Reset majorFilter if it doesn't exist in the newly selected typeFilter's category list
  useEffect(() => {
    if (majorFilter === 'all') return;
    if (typeFilter === '지출' && !expenseMajors.includes(majorFilter)) {
      setMajorFilter('all');
    } else if (typeFilter === '수입' && !incomeMajors.includes(majorFilter)) {
      setMajorFilter('all');
    }
  }, [typeFilter, majorFilter, expenseMajors, incomeMajors]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return transactions
      .filter((tx) => {
        if (monthFilter !== 'all' && getMonthFromDate(tx.날짜) !== Number(monthFilter)) {
          return false;
        }
        if (typeFilter !== 'all' && tx.구분 !== typeFilter) {
          return false;
        }
        if (majorFilter !== 'all' && tx.대분류 !== majorFilter) {
          return false;
        }
        if (
          paymentFilter !== 'all' &&
          tx.통장 !== paymentFilter &&
          tx.카드분류 !== paymentFilter
        ) {
          return false;
        }
        if (wasteOnly && !isWasteValue(tx.낭비)) {
          return false;
        }
        if (q) {
          const hay = [
            tx.사용처,
            tx.내역,
            tx.태그,
            tx.분류,
            tx.통장,
            tx.카드분류,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateCmp = b.날짜.localeCompare(a.날짜);
        if (dateCmp !== 0) return dateCmp;
        return b.id.localeCompare(a.id);
      });
  }, [
    transactions,
    monthFilter,
    typeFilter,
    majorFilter,
    paymentFilter,
    wasteOnly,
    searchQuery,
  ]);

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filteredTransactions) {
      if (tx.구분 === '수입') income += tx.금액;
      else expense += tx.금액;
    }
    return {
      count: filteredTransactions.length,
      income,
      expense,
      net: income - expense,
    };
  }, [filteredTransactions]);

  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredTransactions.slice(start, start + PAGE_SIZE);
  }, [filteredTransactions, safePage]);

  const groupedByDate = useMemo(() => {
    const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
    const formatDisplayDate = (dateISO: string): string => {
      const parts = dateISO.split('-').map(Number);
      if (parts.length !== 3 || parts.some(Number.isNaN)) return dateISO;
      const dt = new Date(parts[0], parts[1] - 1, parts[2]);
      return `${parts[0]}년 ${parts[1]}월 ${parts[2]}일 (${weekdays[dt.getDay()]})`;
    };

    const map = new Map<
      string,
      {
        date: string;
        displayDate: string;
        income: number;
        expense: number;
        items: Transaction[];
      }
    >();

    for (const tx of pagedRows) {
      const key = tx.날짜 || '날짜 미상';
      let group = map.get(key);
      if (!group) {
        group = {
          date: key,
          displayDate: formatDisplayDate(key),
          income: 0,
          expense: 0,
          items: [],
        };
        map.set(key, group);
      }
      if (tx.구분 === '수입') group.income += tx.금액;
      else group.expense += tx.금액;
      group.items.push(tx);
    }

    return [...map.values()];
  }, [pagedRows]);

  const hasActiveFilters =
    monthFilter !== currentMonthStr ||
    typeFilter !== 'all' ||
    majorFilter !== 'all' ||
    paymentFilter !== 'all' ||
    wasteOnly ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setMonthFilter(currentMonthStr);
    setTypeFilter('all');
    setMajorFilter('all');
    setPaymentFilter('all');
    setWasteOnly(false);
    setSearchQuery('');
  };

  if (!isConfigured) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6">
        <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-4">
          <Settings2 className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          거래내역을 불러오려면 API를 연결해 주세요
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          설정 탭에서 Apps Script 웹 앱 URL과 비밀번호를 저장하면 구글 시트 거래내역을 조회·편집할 수 있습니다.
        </p>
        <button
          type="button"
          onClick={onOpenSettings}
          className="mt-6 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
        >
          설정으로 이동
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Filter Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* Segmented Type Filter */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {(['all', '지출', '수입'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setTypeFilter(item)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    typeFilter === item
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item === 'all' ? '전체' : item}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white cursor-pointer hover:bg-slate-50 transition-colors select-none">
              <input
                type="checkbox"
                checked={wasteOnly}
                onChange={(e) => setWasteOnly(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
                낭비 내역만 보기
              </span>
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                필터 초기화
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onAddTransaction}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            거래 추가
          </button>
        </div>

        {/* Dropdowns & Search */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-2">
            <label htmlFor="tx-filter-year" className="sr-only">
              연도
            </label>
            <select
              id="tx-filter-year"
              value={selectedYear}
              onChange={(e) => onYearChange(e.target.value)}
              className="w-full h-10 px-3 text-sm font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              {(years.length > 0 ? years : [selectedYear]).map((yr) => (
                <option key={yr} value={yr}>
                  {yr}년
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="tx-filter-month" className="sr-only">
              월 필터
            </label>
            <select
              id="tx-filter-month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              <option value="all">전체 월</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={String(m)}>
                  {m}월
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="tx-filter-major" className="sr-only">
              대분류
            </label>
            <select
              id="tx-filter-major"
              value={majorFilter}
              onChange={(e) => setMajorFilter(e.target.value)}
              className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              <option value="all">
                {typeFilter === '지출'
                  ? '모든 지출 대분류'
                  : typeFilter === '수입'
                    ? '모든 수입 대분류'
                    : '모든 대분류'}
              </option>
              {typeFilter === '지출' &&
                expenseMajors.map((cat) => (
                  <option key={`exp-${cat}`} value={cat}>
                    {cat}
                  </option>
                ))}
              {typeFilter === '수입' &&
                incomeMajors.map((cat) => (
                  <option key={`inc-${cat}`} value={cat}>
                    {cat}
                  </option>
                ))}
              {typeFilter === 'all' && (
                <>
                  <optgroup label="지출 분류">
                    {expenseMajors.map((cat) => (
                      <option key={`all-exp-${cat}`} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="수입 분류">
                    {incomeMajors.map((cat) => (
                      <option key={`all-inc-${cat}`} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </optgroup>
                </>
              )}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="tx-filter-payment" className="sr-only">
              통장/카드
            </label>
            <select
              id="tx-filter-payment"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              <option value="all">모든 통장/카드</option>
              {paymentOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="사용처, 내역, 태그 검색..."
              className="w-full h-10 pl-9 pr-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Filtered Summary Strip + Table Container */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {/* Live Summary Bar */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs font-medium text-slate-600 tabular-nums">
            검색 결과 <span className="font-bold text-slate-900">{summary.count.toLocaleString('ko-KR')}건</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono-num">
            <span className="text-slate-600">
              수입 합계{' '}
              <strong className="font-semibold text-blue-600">
                {formatKRW(summary.income)}
              </strong>
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-600">
              지출 합계{' '}
              <strong className="font-semibold text-red-600">
                {formatKRW(summary.expense)}
              </strong>
            </span>
            <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-600 hidden sm:inline">
              순합계{' '}
              <strong
                className={`font-semibold ${
                  summary.net >= 0 ? 'text-slate-900' : 'text-red-600'
                }`}
              >
                {formatKRW(summary.net, true)}
              </strong>
            </span>
          </div>
        </div>

        {/* Loading / Empty / Data */}
        {loading && transactions.length === 0 ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <div key={idx} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="text-sm font-medium text-slate-700">
              조건에 맞는 거래내역이 없습니다.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasActiveFilters
                ? '필터 조건을 완화하거나 초기화해 보세요.'
                : '상단의 거래 추가 버튼으로 첫 거래를 기록해 보세요.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  필터 초기화
                </button>
              )}
              <button
                type="button"
                onClick={onAddTransaction}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                + 거래 추가
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Date-Grouped List */}
            <div className="hidden md:block divide-y divide-slate-200">
              {groupedByDate.map((group) => (
                <section key={group.date} aria-label={group.displayDate}>
                  <div className="px-5 py-2.5 bg-slate-50/90 border-b border-slate-100 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        {group.displayDate}
                      </span>
                      <span className="text-[11px] font-mono-num text-slate-400">
                        {group.items.length}건
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono-num">
                      {group.income > 0 && (
                        <span className="font-semibold text-blue-600">
                          +{formatKRW(group.income)}
                        </span>
                      )}
                      {group.expense > 0 && (
                        <span className="font-semibold text-red-600">
                          -{formatKRW(group.expense)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {group.items.map((tx) => {
                          const waste = isWasteValue(tx.낭비);
                          const paymentText = [tx.통장, tx.카드분류]
                            .filter(Boolean)
                            .join(' · ');

                          return (
                            <tr
                              key={tx.id}
                              className="hover:bg-slate-50/80 transition-colors group"
                            >
                              <td className="py-3 pl-5 pr-3 w-16 whitespace-nowrap">
                                <span
                                  className={`text-xs font-semibold ${
                                    tx.구분 === '수입'
                                      ? 'text-blue-600'
                                      : 'text-red-600'
                                  }`}
                                >
                                  {tx.구분}
                                </span>
                              </td>
                              <td className="py-3 px-3 w-40 whitespace-nowrap">
                                <div className="text-xs font-medium text-slate-800">
                                  {tx.대분류}
                                </div>
                                {tx.소분류 && (
                                  <div className="text-[11px] text-slate-400">
                                    {tx.소분류}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 max-w-xs">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-slate-900 truncate">
                                    {tx.사용처 || tx.내역 || '-'}
                                  </span>
                                  {waste && (
                                    <span className="text-[11px] font-semibold text-orange-600 shrink-0">
                                      낭비
                                    </span>
                                  )}
                                </div>
                                {(tx.사용처 && tx.내역) || tx.태그 ? (
                                  <div className="text-xs text-slate-500 truncate mt-0.5">
                                    {tx.사용처 && tx.내역 ? tx.내역 : ''}
                                    {tx.사용처 && tx.내역 && tx.태그 ? ' · ' : ''}
                                    {tx.태그 && (
                                      <span className="text-slate-400">
                                        {tx.태그}
                                      </span>
                                    )}
                                  </div>
                                ) : null}
                              </td>
                              <td className="py-3 px-3 w-36 text-xs text-slate-600 whitespace-nowrap">
                                {paymentText || '-'}
                              </td>
                              <td className="py-3 px-3 w-40 text-right whitespace-nowrap">
                                <div
                                  className={`font-mono-num font-semibold ${
                                    tx.구분 === '수입'
                                      ? 'text-blue-600'
                                      : 'text-slate-900'
                                  }`}
                                >
                                  {tx.구분 === '수입' ? '+' : '-'}
                                  {formatKRW(tx.금액)}
                                </div>
                                {tx.구분 === '지출' &&
                                  (tx.현금 > 0 || tx.카드 > 0) && (
                                    <div className="text-[11px] font-mono-num text-slate-400">
                                      {tx.현금 > 0 &&
                                        `현금 ${tx.현금.toLocaleString('ko-KR')}`}
                                      {tx.현금 > 0 && tx.카드 > 0 && ' · '}
                                      {tx.카드 > 0 &&
                                        `카드 ${tx.카드.toLocaleString('ko-KR')}`}
                                    </div>
                                  )}
                              </td>
                              <td className="py-3 pl-3 pr-5 w-24 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onEditTransaction(tx)}
                                    title="수정"
                                    aria-label="거래 수정"
                                    className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteTransaction(tx)}
                                    title="삭제"
                                    aria-label="거래 삭제"
                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              ))}
            </div>

            {/* Mobile Date-Grouped Card List */}
            <div className="md:hidden divide-y divide-slate-200">
              {groupedByDate.map((group) => (
                <section key={group.date} aria-label={group.displayDate}>
                  <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-800">
                        {group.displayDate}
                      </span>
                      <span className="text-[11px] font-mono-num text-slate-400">
                        {group.items.length}건
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-mono-num">
                      {group.income > 0 && (
                        <span className="font-semibold text-blue-600">
                          +{formatKRW(group.income)}
                        </span>
                      )}
                      {group.expense > 0 && (
                        <span className="font-semibold text-red-600">
                          -{formatKRW(group.expense)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {group.items.map((tx) => {
                      const waste = isWasteValue(tx.낭비);
                      const paymentText = [tx.통장, tx.카드분류]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <div key={tx.id} className="px-4 py-3 space-y-1.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                                <span>{tx.분류}</span>
                                {waste && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-orange-600">
                                      낭비
                                    </span>
                                  </>
                                )}
                              </div>
                              <p className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                                {tx.사용처 || tx.내역 || '-'}
                              </p>
                              {tx.사용처 && tx.내역 && (
                                <p className="text-xs text-slate-500 truncate">
                                  {tx.내역}
                                </p>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <p
                                className={`text-sm font-bold font-mono-num ${
                                  tx.구분 === '수입'
                                    ? 'text-blue-600'
                                    : 'text-red-600'
                                }`}
                              >
                                {tx.구분 === '수입' ? '+' : '-'}
                                {formatKRW(tx.금액)}
                              </p>
                              {paymentText && (
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                  {paymentText}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-0.5">
                            <span className="text-[11px] text-slate-400 truncate">
                              {tx.태그 || ''}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => onEditTransaction(tx)}
                                className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded hover:bg-slate-100"
                              >
                                수정
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteTransaction(tx)}
                                className="text-xs font-medium text-red-600 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50"
                              >
                                삭제
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between bg-slate-50/50">
                <span className="text-xs text-slate-500 font-mono-num">
                  {page} / {totalPages} 페이지
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    이전
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors"
                  >
                    다음
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
