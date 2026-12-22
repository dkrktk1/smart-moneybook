import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, ArrowUpRight, AlertTriangle, Settings2 } from 'lucide-react';
import { MetaRow, SummaryRow, Transaction } from '../types/ledger';
import {
  formatCompactNumber,
  formatKRW,
  getMonthFromDate,
  isWasteValue,
  parseNumber,
} from '../utils/format';

interface DashboardTabProps {
  years: string[];
  selectedYear: string;
  selectedMonth: number | 'all';
  transactions: Transaction[];
  summaryRows: SummaryRow[];
  metaRows: MetaRow[];
  loading: boolean;
  isFullYearLoaded?: boolean;
  isConfigured: boolean;
  onYearChange: (year: string) => void;
  onMonthChange: (month: number | 'all') => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onInspectCategory: (majorCategory: string) => void;
}

const DONUT_COLORS = [
  '#2563EB', // blue-600
  '#0F172A', // slate-900
  '#EA580C', // orange-600
  '#0D9488', // teal-600
  '#DC2626', // red-600
  '#4F46E5', // indigo-600
  '#D97706', // amber-600
  '#64748B', // slate-500
];

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const DashboardTab: React.FC<DashboardTabProps> = ({
  years,
  selectedYear,
  selectedMonth,
  transactions,
  summaryRows,
  metaRows,
  loading,
  isFullYearLoaded = true,
  isConfigured,
  onYearChange,
  onMonthChange,
  onRefresh,
  onOpenSettings,
  onInspectCategory,
}) => {
  // Filter transactions by selected month
  const periodTransactions = useMemo(() => {
    if (selectedMonth === 'all') return transactions;
    return transactions.filter((tx) => getMonthFromDate(tx.날짜) === selectedMonth);
  }, [transactions, selectedMonth]);

  // 4 KPI metrics
  const kpi = useMemo(() => {
    let totalIncome = 0;
    let incomeCount = 0;
    let totalExpense = 0;
    let expenseCount = 0;
    let totalCash = 0;
    let totalCard = 0;
    let totalWaste = 0;
    let wasteCount = 0;

    for (const tx of periodTransactions) {
      if (tx.구분 === '수입') {
        totalIncome += tx.금액;
        incomeCount += 1;
      } else {
        totalExpense += tx.금액;
        expenseCount += 1;
        totalCash += tx.현금;
        totalCard += tx.카드;
        if (isWasteValue(tx.낭비)) {
          totalWaste += tx.금액;
          wasteCount += 1;
        }
      }
    }

    const netSavings = totalIncome - totalExpense;
    const savingsRate =
      totalIncome > 0 ? Math.round((netSavings / totalIncome) * 1000) / 10 : 0;
    const payTotal = totalCash + totalCard;
    const cashRatio = payTotal > 0 ? Math.round((totalCash / payTotal) * 100) : 0;
    const cardRatio = payTotal > 0 ? 100 - cashRatio : 0;
    const wasteRatio =
      totalExpense > 0 ? Math.round((totalWaste / totalExpense) * 1000) / 10 : 0;

    return {
      totalIncome,
      incomeCount,
      totalExpense,
      expenseCount,
      totalCash,
      totalCard,
      cashRatio,
      cardRatio,
      netSavings,
      savingsRate,
      totalWaste,
      wasteCount,
      wasteRatio,
    };
  }, [periodTransactions]);

  // Chart 1: Expense breakdown by major category
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; value: number; count: number }>();
    for (const tx of periodTransactions) {
      if (tx.구분 !== '지출') continue;
      const major = tx.대분류 || '미분류';
      const entry = map.get(major) || { name: major, value: 0, count: 0 };
      entry.value += tx.금액;
      entry.count += 1;
      map.set(major, entry);
    }

    const sorted = [...map.values()].sort((a, b) => b.value - a.value);
    const total = sorted.reduce((acc, item) => acc + item.value, 0);

    return sorted.map((item, idx) => ({
      ...item,
      ratio: total > 0 ? (item.value / total) * 100 : 0,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    }));
  }, [periodTransactions]);

  const donutData = useMemo(() => {
    if (categoryBreakdown.length <= 7) return categoryBreakdown;
    const top = categoryBreakdown.slice(0, 7);
    const rest = categoryBreakdown.slice(7);
    const restVal = rest.reduce((acc, item) => acc + item.value, 0);
    const restCount = rest.reduce((acc, item) => acc + item.count, 0);
    const total = categoryBreakdown.reduce((acc, item) => acc + item.value, 0);
    return [
      ...top,
      {
        name: '기타',
        value: restVal,
        count: restCount,
        ratio: total > 0 ? (restVal / total) * 100 : 0,
        color: '#94A3B8',
      },
    ];
  }, [categoryBreakdown]);

  // Chart 2: Monthly income vs expense for selectedYear
  // During Step 1 (bootstrap monthTransactions only), use summaryRows so all 12 months render immediately.
  const monthlyData = useMemo(() => {
    const arr = MONTHS.map((m) => ({
      month: m,
      label: `${m}월`,
      수입: 0,
      지출: 0,
      순저축: 0,
    }));

    const yearSummaryRows = !isFullYearLoaded
      ? summaryRows.filter((row) => {
          const yr = row.연도 || (row.연월 ? row.연월.slice(0, 4) : '');
          return yr === selectedYear;
        })
      : [];

    if (!isFullYearLoaded && yearSummaryRows.length > 0) {
      for (const row of yearSummaryRows) {
        const m = row.연월 && row.연월.length >= 7 ? Number(row.연월.slice(5, 7)) : 0;
        if (m >= 1 && m <= 12) {
          if (row.구분 === '수입') arr[m - 1].수입 += row.합계금액;
          else arr[m - 1].지출 += row.합계금액;
        }
      }
    } else {
      for (const tx of transactions) {
        const m = getMonthFromDate(tx.날짜);
        if (m >= 1 && m <= 12) {
          if (tx.구분 === '수입') arr[m - 1].수입 += tx.금액;
          else arr[m - 1].지출 += tx.금액;
        }
      }
    }

    for (const item of arr) {
      item.순저축 = item.수입 - item.지출;
    }
    return arr;
  }, [transactions, summaryRows, selectedYear, isFullYearLoaded]);

  // Chart 3: Multi-year trend from Summary_All
  const multiYearData = useMemo(() => {
    const map = new Map<string, { year: string; 수입: number; 지출: number; 순저축: number }>();

    for (const row of summaryRows) {
      const yr = row.연도 || (row.연월 ? row.연월.slice(0, 4) : '');
      if (!yr) continue;
      const entry = map.get(yr) || { year: yr, 수입: 0, 지출: 0, 순저축: 0 };
      if (row.구분 === '수입') entry.수입 += row.합계금액;
      else entry.지출 += row.합계금액;
      map.set(yr, entry);
    }

    return [...map.values()]
      .sort((a, b) => a.year.localeCompare(b.year))
      .map((item) => ({
        ...item,
        순저축: item.수입 - item.지출,
      }));
  }, [summaryRows]);

  // Budget progress bars from Meta_Config
  const budgetProgress = useMemo(() => {
    const budgetMap = new Map<string, number>();
    for (const row of metaRows) {
      if (row.유형 !== '예산') continue;
      const category = row.값.trim();
      const amount = parseNumber(row.비고);
      if (category && amount > 0) {
        budgetMap.set(category, amount);
      }
    }

    if (budgetMap.size === 0) return [];

    // Calculate spent per category for current period
    const spentMap = new Map<string, number>();
    for (const tx of periodTransactions) {
      if (tx.구분 !== '지출') continue;
      const major = tx.대분류 || '미분류';
      spentMap.set(major, (spentMap.get(major) || 0) + tx.금액);
    }

    const multiplier = selectedMonth === 'all' ? 12 : 1;

    return [...budgetMap.entries()]
      .map(([category, monthlyBudget]) => {
        const targetBudget = monthlyBudget * multiplier;
        const spent = spentMap.get(category) || 0;
        const pct = targetBudget > 0 ? (spent / targetBudget) * 100 : 0;
        const remaining = targetBudget - spent;
        return {
          category,
          monthlyBudget,
          targetBudget,
          spent,
          pct,
          remaining,
          isOver: spent > targetBudget,
          isWarning: spent <= targetBudget && pct >= 80,
        };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [metaRows, periodTransactions, selectedMonth]);

  const periodLabel =
    selectedMonth === 'all'
      ? `${selectedYear}년 전체`
      : `${selectedYear}년 ${selectedMonth}월`;

  if (!isConfigured) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6">
        <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-4">
          <Settings2 className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          구글 시트 API 연결이 필요합니다
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          설정 탭에서 Google Apps Script 웹 앱 URL과 API 비밀번호를 입력하면
          연도별 지출 분석, 월별 추이, 예산 소진율 대시보드가 즉시 활성화됩니다.
        </p>
        <button
          type="button"
          onClick={onOpenSettings}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          API 연결 설정하기
          <ArrowUpRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Period Selector Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="dash-year" className="text-xs font-medium text-slate-500 whitespace-nowrap">
              연도
            </label>
            <select
              id="dash-year"
              value={selectedYear}
              onChange={(e) => onYearChange(e.target.value)}
              className="h-9 pl-3 pr-8 text-sm font-semibold font-mono-num text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            >
              {(years.length > 0 ? years : [selectedYear]).map((yr) => (
                <option key={yr} value={yr}>
                  {yr}년
                </option>
              ))}
            </select>
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" />

          <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 max-w-full">
            <button
              type="button"
              onClick={() => onMonthChange('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                selectedMonth === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              연간 전체
            </button>
            {MONTHS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onMonthChange(m)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  selectedMonth === m
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {m}월
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
          <span className="text-xs text-slate-500 tabular-nums">
            {periodLabel} · 총 {periodTransactions.length.toLocaleString('ko-KR')}건
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            새로고침
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      {loading && transactions.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-white border border-slate-200 rounded-2xl p-5 h-32 animate-pulse"
            >
              <div className="h-3.5 w-20 bg-slate-200 rounded mb-4" />
              <div className="h-7 w-36 bg-slate-200 rounded mb-3" />
              <div className="h-3 w-28 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* 총수입 */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">총수입</span>
              <span className="text-xs text-slate-400 tabular-nums">
                {kpi.incomeCount}건
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold font-mono-num text-blue-600 tracking-tight">
              {formatKRW(kpi.totalIncome)}
            </p>
            <p className="mt-2.5 text-xs text-slate-500">
              {periodLabel} 누적 수입
            </p>
          </div>

          {/* 총지출 */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">총지출</span>
              <span className="text-xs text-slate-400 tabular-nums">
                {kpi.expenseCount}건
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold font-mono-num text-red-600 tracking-tight">
              {formatKRW(kpi.totalExpense)}
            </p>
            <div className="mt-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                <span>현금 {kpi.cashRatio}%</span>
                <span>카드 {kpi.cardRatio}%</span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
                <div
                  className="bg-slate-600 h-full transition-all duration-300"
                  style={{ width: `${kpi.cashRatio}%` }}
                />
                <div
                  className="bg-red-500 h-full transition-all duration-300"
                  style={{ width: `${kpi.cardRatio}%` }}
                />
              </div>
            </div>
          </div>

          {/* 순저축 */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                순저축 (수입 - 지출)
              </span>
              <span
                className={`text-xs font-medium tabular-nums ${
                  kpi.netSavings >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                저축률 {kpi.savingsRate}%
              </span>
            </div>
            <p
              className={`mt-3 text-2xl font-bold font-mono-num tracking-tight ${
                kpi.netSavings >= 0 ? 'text-slate-900' : 'text-red-600'
              }`}
            >
              {formatKRW(kpi.netSavings, true)}
            </p>
            <p className="mt-2.5 text-xs text-slate-500">
              {kpi.netSavings >= 0 ? '흑자 운영 중' : '지출이 수입을 초과함'}
            </p>
          </div>

          {/* 낭비 지출 합계 */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                낭비 지출 합계
              </span>
              <span className="text-xs text-orange-600 font-medium tabular-nums">
                {kpi.wasteCount}건
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold font-mono-num text-orange-600 tracking-tight">
              {formatKRW(kpi.totalWaste)}
            </p>
            <p className="mt-2.5 text-xs text-slate-500 tabular-nums">
              총지출 대비 {kpi.wasteRatio}% 비중
            </p>
          </div>
        </div>
      )}

      {/* Charts Row 1: Category Donut + Monthly Bar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Donut Chart + Top Categories */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <div className="flex items-baseline justify-between gap-2 mb-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                대분류별 지출 비중
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {periodLabel} · 항목 클릭 시 상세 거래내역 조회
              </p>
            </div>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm font-medium text-slate-600">
                선택 기간의 지출 데이터가 없습니다.
              </p>
              <p className="text-xs text-slate-400 mt-1">
                다른 연월을 선택하거나 새 거래를 추가해 보세요.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center flex-1">
              <div className="h-56 w-full relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number) => [formatKRW(value), '지출']}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E2E8F0',
                        borderRadius: '10px',
                        fontSize: '12px',
                        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                  <span className="text-[11px] text-slate-400">지출 합계</span>
                  <span className="text-sm font-bold font-mono-num text-slate-900 mt-0.5">
                    {formatCompactNumber(kpi.totalExpense)}원
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {categoryBreakdown.slice(0, 8).map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => onInspectCategory(item.name)}
                    className="w-full text-left group p-1.5 -mx-1.5 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="font-medium text-slate-800 truncate group-hover:text-blue-600 transition-colors">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-mono-num font-semibold text-slate-900 shrink-0">
                        {formatKRW(item.value)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 pl-4">
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, item.ratio)}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                      <span className="text-[11px] font-mono-num text-slate-500 w-10 text-right shrink-0">
                        {item.ratio.toFixed(1)}%
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Monthly Bar Chart */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <div className="flex items-baseline justify-between gap-2 mb-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {selectedYear}년 월별 수입 vs 지출
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                막대를 클릭하면 해당 월로 필터링됩니다
              </p>
            </div>
            {selectedMonth !== 'all' && (
              <button
                type="button"
                onClick={() => onMonthChange('all')}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                연간 전체 보기
              </button>
            )}
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyData}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                onClick={(state) => {
                  const payload = state?.activePayload?.[0]?.payload as
                    | { month: number }
                    | undefined;
                  if (payload?.month) {
                    onMonthChange(
                      selectedMonth === payload.month ? 'all' : payload.month
                    );
                  }
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: '#64748B' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactNumber(v)}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  cursor={{ fill: '#F1F5F9' }}
                  formatter={(value: number, name: string) => [formatKRW(value), name]}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '10px',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                  }}
                />
                <Legend
                  iconType="square"
                  iconSize={10}
                  wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                />
                <Bar
                  dataKey="수입"
                  fill="#2563EB"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  className="cursor-pointer"
                />
                <Bar
                  dataKey="지출"
                  fill="#DC2626"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={22}
                  className="cursor-pointer"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Charts Row 2: Multi-year Trend + Budget Progress Bars */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Multi-year Summary_All Chart */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <div className="mb-5">
            <h3 className="text-base font-semibold text-slate-900">
              연도별 총수입 · 총지출 · 순저축 추이
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Summary_All 집계 시트 기반 다년간 재무 흐름
            </p>
          </div>

          {multiYearData.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm font-medium text-slate-600">
                연도별 요약 데이터가 없습니다.
              </p>
              <p className="text-xs text-slate-400 mt-1">
                설정 탭에서 요약 시트를 재구축하면 다년간 추이가 표시됩니다.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={multiYearData}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#E2E8F0"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="year"
                    tickFormatter={(v) => `${v}년`}
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactNumber(v)}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    labelFormatter={(label) => `${label}년`}
                    formatter={(value: number, name: string) => [formatKRW(value), name]}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                    }}
                  />
                  <Legend
                    iconSize={10}
                    wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                  />
                  <Bar
                    dataKey="수입"
                    name="총수입"
                    fill="#3B82F6"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="지출"
                    name="총지출"
                    fill="#EF4444"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Line
                    type="monotone"
                    dataKey="순저축"
                    name="순저축"
                    stroke="#0F172A"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#0F172A', strokeWidth: 2, stroke: '#FFFFFF' }}
                    activeDot={{ r: 6 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Budget Progress Section */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                대분류별 예산 소진율
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedMonth === 'all'
                  ? `${selectedYear}년 연간 기준 (월 예산 × 12)`
                  : `${selectedYear}년 ${selectedMonth}월 예산 대비 지출`}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              예산 설정
            </button>
          </div>

          {budgetProgress.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <p className="text-sm font-medium text-slate-600">
                설정된 월별 예산이 없습니다.
              </p>
              <p className="text-xs text-slate-400 mt-1">
                설정 탭에서 대분류별 월 목표 예산을 입력해 보세요.
              </p>
              <button
                type="button"
                onClick={onOpenSettings}
                className="mt-4 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                예산 설정하러 가기
              </button>
            </div>
          ) : (
            <div className="space-y-4 overflow-y-auto max-h-72 pr-1">
              {budgetProgress.map((item) => {
                const clampedPct = Math.min(100, Math.max(0, item.pct));
                const barColor = item.isOver
                  ? 'bg-red-600'
                  : item.isWarning
                    ? 'bg-amber-500'
                    : 'bg-blue-600';

                return (
                  <div key={item.category} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-slate-800 truncate">
                          {item.category}
                        </span>
                        {item.isOver && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-red-600 shrink-0">
                            <AlertTriangle className="w-3 h-3" />
                            예산 초과
                          </span>
                        )}
                      </div>
                      <span
                        className={`font-mono-num font-semibold shrink-0 ${
                          item.isOver
                            ? 'text-red-600'
                            : item.isWarning
                              ? 'text-amber-700'
                              : 'text-slate-700'
                        }`}
                      >
                        {Math.round(item.pct)}%
                      </span>
                    </div>

                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${clampedPct}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono-num">
                      <span>
                        사용 {formatKRW(item.spent)} / 목표 {formatKRW(item.targetBudget)}
                      </span>
                      <span
                        className={
                          item.isOver ? 'text-red-600 font-medium' : 'text-slate-500'
                        }
                      >
                        {item.isOver
                          ? `${formatKRW(Math.abs(item.remaining))} 초과`
                          : `${formatKRW(item.remaining)} 남음`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
