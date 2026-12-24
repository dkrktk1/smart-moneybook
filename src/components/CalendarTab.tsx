import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Pencil,
  Trash2,
  Settings2,
} from 'lucide-react';
import { Transaction } from '../types/ledger';
import {
  formatCompactNumber,
  formatKRW,
  getTodayISO,
  isWasteValue,
} from '../utils/format';

interface CalendarTabProps {
  years: string[];
  selectedYear: string;
  transactions: Transaction[];
  loading: boolean;
  isConfigured: boolean;
  onYearChange: (year: string) => void;
  onAddTransactionForDate: (dateISO: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
  onOpenSettings: () => void;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export const CalendarTab: React.FC<CalendarTabProps> = ({
  years,
  selectedYear,
  transactions,
  loading,
  isConfigured,
  onYearChange,
  onAddTransactionForDate,
  onEditTransaction,
  onDeleteTransaction,
  onOpenSettings,
}) => {
  const todayISO = getTodayISO();
  const todayYear = todayISO.slice(0, 4);
  const todayMonth = Number(todayISO.slice(5, 7));

  const [month, setMonth] = useState<number>(() =>
    selectedYear === todayYear ? todayMonth : 1
  );
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    selectedYear === todayYear ? todayISO : `${selectedYear}-01-01`
  );

  // Keep selectedDate year synced when selectedYear changes externally
  useEffect(() => {
    if (!selectedDate.startsWith(selectedYear)) {
      const nextMonth = selectedYear === todayYear ? todayMonth : month;
      const nextDate =
        selectedYear === todayYear && nextMonth === todayMonth
          ? todayISO
          : `${selectedYear}-${String(nextMonth).padStart(2, '0')}-01`;
      setMonth(nextMonth);
      setSelectedDate(nextDate);
    }
  }, [selectedYear, todayYear, todayMonth, todayISO]);

  // Group transactions by YYYY-MM-DD
  const dailyMap = useMemo(() => {
    const map = new Map<
      string,
      { income: number; expense: number; waste: number; items: Transaction[] }
    >();
    const prefix = `${selectedYear}-${String(month).padStart(2, '0')}-`;

    for (const tx of transactions) {
      if (!tx.날짜.startsWith(prefix)) continue;
      const entry = map.get(tx.날짜) || {
        income: 0,
        expense: 0,
        waste: 0,
        items: [],
      };
      if (tx.구분 === '수입') entry.income += tx.금액;
      else {
        entry.expense += tx.금액;
        if (isWasteValue(tx.낭비)) entry.waste += tx.금액;
      }
      entry.items.push(tx);
      map.set(tx.날짜, entry);
    }
    return map;
  }, [transactions, selectedYear, month]);

  const monthTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const day of dailyMap.values()) {
      income += day.income;
      expense += day.expense;
    }
    return { income, expense, net: income - expense };
  }, [dailyMap]);

  const calendarCells = useMemo(() => {
    const yearNum = Number(selectedYear) || new Date().getFullYear();
    const firstDayOfWeek = new Date(yearNum, month - 1, 1).getDay();
    const daysInMonth = new Date(yearNum, month, 0).getDate();

    const cells: Array<{ dateISO: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ dateISO: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${selectedYear}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateISO: iso, dayNum: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ dateISO: null, dayNum: null });
    }
    return cells;
  }, [selectedYear, month]);

  const handlePrevMonth = () => {
    if (month === 1) {
      const prevYear = String(Number(selectedYear) - 1);
      onYearChange(prevYear);
      setMonth(12);
      setSelectedDate(`${prevYear}-12-01`);
    } else {
      const nextM = month - 1;
      setMonth(nextM);
      setSelectedDate(`${selectedYear}-${String(nextM).padStart(2, '0')}-01`);
    }
  };

  const handleNextMonth = () => {
    if (month === 12) {
      const nextYear = String(Number(selectedYear) + 1);
      onYearChange(nextYear);
      setMonth(1);
      setSelectedDate(`${nextYear}-01-01`);
    } else {
      const nextM = month + 1;
      setMonth(nextM);
      setSelectedDate(`${selectedYear}-${String(nextM).padStart(2, '0')}-01`);
    }
  };

  const handleGoToday = () => {
    if (selectedYear !== todayYear) {
      onYearChange(todayYear);
    }
    setMonth(todayMonth);
    setSelectedDate(todayISO);
  };

  const selectedDayInfo = dailyMap.get(selectedDate) || {
    income: 0,
    expense: 0,
    waste: 0,
    items: [],
  };

  const selectedDateDisplay = useMemo(() => {
    const parts = selectedDate.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return selectedDate;
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    const dow = WEEKDAYS[dt.getDay()];
    return `${parts[0]}년 ${parts[1]}월 ${parts[2]}일 (${dow})`;
  }, [selectedDate]);

  if (!isConfigured) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6">
        <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-4">
          <Settings2 className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          달력을 사용하려면 API를 연결해 주세요
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          설정 탭에서 구글 시트 API를 연결하면 일자별 수입·지출 현황을 달력으로 확인할 수 있습니다.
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
      {/* Month Navigator & Monthly Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="이전 달"
            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <select
            aria-label="연도 선택"
            value={selectedYear}
            onChange={(e) => {
              const yr = e.target.value;
              onYearChange(yr);
              setSelectedDate(`${yr}-${String(month).padStart(2, '0')}-01`);
            }}
            className="h-9 px-2.5 text-sm font-semibold font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            {[...new Set([selectedYear, ...years])]
              .sort((a, b) => b.localeCompare(a))
              .map((yr) => (
                <option key={yr} value={yr}>
                  {yr}년
                </option>
              ))}
          </select>

          <select
            aria-label="월 선택"
            value={month}
            onChange={(e) => {
              const m = Number(e.target.value);
              setMonth(m);
              setSelectedDate(`${selectedYear}-${String(m).padStart(2, '0')}-01`);
            }}
            className="h-9 px-2.5 text-sm font-semibold font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {m}월
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="다음 달"
            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleGoToday}
            className="ml-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            오늘
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono-num">
          <span className="text-slate-600">
            월 수입{' '}
            <strong className="font-semibold text-blue-600">
              {formatKRW(monthTotals.income)}
            </strong>
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-600">
            월 지출{' '}
            <strong className="font-semibold text-red-600">
              {formatKRW(monthTotals.expense)}
            </strong>
          </span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-600 hidden sm:inline">
            순저축{' '}
            <strong
              className={`font-semibold ${
                monthTotals.net >= 0 ? 'text-slate-900' : 'text-red-600'
              }`}
            >
              {formatKRW(monthTotals.net, true)}
            </strong>
          </span>
        </div>
      </div>

      {/* Main Split: Calendar Grid (Left) + Daily Detail Panel (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Calendar Grid */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {WEEKDAYS.map((day, idx) => (
              <div
                key={day}
                className={`py-2.5 text-center text-xs font-semibold ${
                  idx === 0
                    ? 'text-red-600'
                    : idx === 6
                      ? 'text-blue-600'
                      : 'text-slate-600'
                }`}
              >
                {day}
              </div>
            ))}
          </div>

          {loading && transactions.length === 0 ? (
            <div className="p-6 grid grid-cols-7 gap-2">
              {Array.from({ length: 35 }).map((_, i) => (
                <div key={i} className="h-20 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-7">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateISO || cell.dayNum === null) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[78px] sm:min-h-[96px] border-b border-r border-slate-100 bg-slate-50/40"
                    />
                  );
                }

                const dayData = dailyMap.get(cell.dateISO);
                const isSelected = cell.dateISO === selectedDate;
                const isToday = cell.dateISO === todayISO;
                const dow = idx % 7;

                return (
                  <button
                    key={cell.dateISO}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateISO!)}
                    className={`min-h-[78px] sm:min-h-[96px] p-1.5 sm:p-2 border-b border-r border-slate-100 text-left flex flex-col justify-between transition-colors focus:outline-none ${
                      isSelected
                        ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-500'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 text-xs font-mono-num font-semibold rounded-full ${
                          isToday
                            ? 'bg-slate-900 text-white'
                            : dow === 0
                              ? 'text-red-600'
                              : dow === 6
                                ? 'text-blue-600'
                                : 'text-slate-700'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {dayData && dayData.items.length > 0 && (
                        <span className="text-[10px] font-mono-num text-slate-400 hidden sm:inline">
                          {dayData.items.length}건
                        </span>
                      )}
                    </div>

                    <div className="w-full space-y-0.5 mt-1">
                      {dayData && dayData.income > 0 && (
                        <div className="text-[10px] sm:text-[11px] font-mono-num font-medium text-blue-600 truncate">
                          <span className="hidden sm:inline">
                            +{dayData.income.toLocaleString('ko-KR')}
                          </span>
                          <span className="sm:hidden">
                            +{formatCompactNumber(dayData.income)}
                          </span>
                        </div>
                      )}
                      {dayData && dayData.expense > 0 && (
                        <div className="text-[10px] sm:text-[11px] font-mono-num font-medium text-red-600 truncate">
                          <span className="hidden sm:inline">
                            -{dayData.expense.toLocaleString('ko-KR')}
                          </span>
                          <span className="sm:hidden">
                            -{formatCompactNumber(dayData.expense)}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {selectedDateDisplay}
              </h3>
              <div className="mt-1.5 flex items-center gap-3 text-xs font-mono-num">
                <span className="text-blue-600 font-medium">
                  수입 {formatKRW(selectedDayInfo.income)}
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-red-600 font-medium">
                  지출 {formatKRW(selectedDayInfo.expense)}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onAddTransactionForDate(selectedDate)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              추가
            </button>
          </div>

          {selectedDayInfo.items.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-600">
                이 날짜에 기록된 거래가 없습니다.
              </p>
              <button
                type="button"
                onClick={() => onAddTransactionForDate(selectedDate)}
                className="mt-3 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                + 이 날짜에 거래 추가
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {selectedDayInfo.items.map((tx) => {
                const waste = isWasteValue(tx.낭비);
                const payment = [tx.통장, tx.카드분류].filter(Boolean).join(' · ');

                return (
                  <div
                    key={tx.id}
                    className="p-4 hover:bg-slate-50/70 transition-colors"
                  >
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
                          {tx.내역 || tx.사용처 || '-'}
                        </p>
                        {tx.내역 && tx.사용처 && (
                          <p className="text-xs text-slate-500 mt-0.5 break-words">
                            {tx.사용처}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <p
                          className={`text-sm font-bold font-mono-num ${
                            tx.구분 === '수입' ? 'text-blue-600' : 'text-red-600'
                          }`}
                        >
                          {tx.구분 === '수입' ? '+' : '-'}
                          {formatKRW(tx.금액)}
                        </p>
                        {payment && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {payment}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400 truncate">
                        {tx.태그 || ''}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          aria-label="수정"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          수정
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx)}
                          aria-label="삭제"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                          삭제
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
