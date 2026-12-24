import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  ListOrdered,
  CalendarDays,
  Landmark,
  Settings,
  Plus,
  Wallet,
  LogOut,
  Lock,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import {
  ApiConfig,
  ConfirmModalState,
  LoanInput,
  LoanWithStats,
  MetaRow,
  SummaryRow,
  TabId,
  Template,
  TemplateDraft,
  ToastMessage,
  ToastVariant,
  Transaction,
  TransactionDraft,
} from './types/ledger';
import {
  DEFAULT_GAS_URL,
  apiAddLoan,
  apiAddTemplate,
  apiAddTransaction,
  apiAddTransactions,
  apiBootstrap,
  apiDeleteLoan,
  apiDeleteTemplate,
  apiDeleteTransaction,
  apiGetLoans,
  apiGetMeta,
  apiGetSummary,
  apiGetTransactions,
  apiGetYears,
  apiUpdateLoan,
  apiUpdateTransaction,
  clearAuthTokens,
  hasApiConfig,
  loadGasUrl,
} from './services/gasApi';
import {
  clearLedgerCache,
  loadLedgerCache,
  saveLedgerCache,
} from './services/ledgerCache';
import { getMonthFromDate, getYearFromDate } from './utils/format';
import {
  applyTransactionsDeltaToSummary,
  generateClientUUID,
  mergeFetchedTransactionsWithPending,
} from './utils/summaryOptimistic';
import { ToastContainer } from './components/ToastContainer';
import { ConfirmModal } from './components/ConfirmModal';
import { TransactionModal } from './components/TransactionModal';
import { LoginLockScreen } from './components/LoginLockScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { DashboardTab } from './components/DashboardTab';
import { TransactionsTab } from './components/TransactionsTab';
import { CalendarTab } from './components/CalendarTab';
import { LoansTab } from './components/LoansTab';
import { SettingsTab } from './components/SettingsTab';

const VALID_TABS: TabId[] = [
  'dashboard',
  'transactions',
  'calendar',
  'loans',
  'settings',
];

type AuthState = 'locked' | 'authenticated';

function getInitialTabFromHash(): TabId {
  const hash = window.location.hash.replace(/^#\/?/, '').trim() as TabId;
  return VALID_TABS.includes(hash) ? hash : 'transactions';
}

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  mobileLabel: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: '대시보드', mobileLabel: '대시보드', Icon: LayoutDashboard },
  { id: 'transactions', label: '거래내역', mobileLabel: '거래내역', Icon: ListOrdered },
  { id: 'calendar', label: '달력', mobileLabel: '달력', Icon: CalendarDays },
  { id: 'loans', label: '대출 관리', mobileLabel: '대출', Icon: Landmark },
  { id: 'settings', label: '데이터 관리 · 설정', mobileLabel: '설정', Icon: Settings },
];

export default function App() {
  const currentYearFallback = String(new Date().getFullYear());
  const currentMonthFallback = new Date().getMonth() + 1;

  // Always start locked; token is kept in memory only and never persisted
  const [authState, setAuthState] = useState<AuthState>('locked');
  const [lockNotice, setLockNotice] = useState<string>('');
  const [apiConfig, setApiConfig] = useState<ApiConfig>(() => ({
    url: loadGasUrl(),
    token: '',
  }));

  // Navigation (State + Hash sync — safe for GitHub Pages without BrowserRouter)
  const [activeTab, setActiveTab] = useState<TabId>(getInitialTabFromHash);

  // Ledger state & year-level memory cache
  const [years, setYears] = useState<string[]>([currentYearFallback]);
  const [selectedYear, setSelectedYear] = useState<string>(currentYearFallback);
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>(
    currentMonthFallback
  );
  const [txCache, setTxCache] = useState<Record<string, Transaction[]>>({});
  const [loadedFullYears, setLoadedFullYears] = useState<Record<string, boolean>>({});
  const [summaryRows, setSummaryRows] = useState<SummaryRow[]>([]);
  const [metaRows, setMetaRows] = useState<MetaRow[]>([]);
  const [loans, setLoans] = useState<LoanWithStats[]>([]);
  const [loansLoading, setLoansLoading] = useState<boolean>(false);
  const [templates, setTemplates] = useState<Template[]>([]);

  // Loading states:
  // - initialBlockingLoading: full-screen overlay ONLY on first login when no local cache exists
  // - syncCount: non-blocking header "동기화 중" badge for background sync & optimistic saves
  // - yearLoading: lightweight skeleton only when switching to an uncached year
  const [initialBlockingLoading, setInitialBlockingLoading] = useState<boolean>(false);
  const [syncCount, setSyncCount] = useState<number>(0);
  const [yearLoading, setYearLoading] = useState<boolean>(false);

  // Deep-link filter when clicking category in Dashboard
  const [pendingMajorFilter, setPendingMajorFilter] = useState<string>('');
  const [pendingMonthFilter, setPendingMonthFilter] = useState<
    number | 'all' | null
  >(null);

  // Modals & Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);
  const [txModalOpen, setTxModalOpen] = useState<boolean>(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string | undefined>(
    undefined
  );

  // Refs for concurrency safety, optimistic reconciliation, and SWR cache persistence
  const txCacheRef = useRef(txCache);
  txCacheRef.current = txCache;

  const loadedFullYearsRef = useRef(loadedFullYears);
  loadedFullYearsRef.current = loadedFullYears;

  const sessionEpochRef = useRef(0);
  const cacheReadyRef = useRef(false);
  const activeCacheYearRef = useRef<string>(currentYearFallback);

  const pendingAddedTxRef = useRef<Map<string, Transaction>>(new Map());
  const pendingUpdatedTxRef = useRef<Map<string, Transaction>>(new Map());
  const pendingDeletedTxIdsRef = useRef<Set<string>>(new Set());

  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const beginSync = useCallback(() => {
    setSyncCount((c) => c + 1);
  }, []);

  const endSync = useCallback((epoch?: number) => {
    if (epoch !== undefined && epoch !== sessionEpochRef.current) return;
    setSyncCount((c) => Math.max(0, c - 1));
  }, []);

  const clearToastTimer = useCallback((id: string) => {
    const existing = toastTimersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const scheduleToastDismiss = useCallback(
    (id: string, duration = 4200) => {
      clearToastTimer(id);
      const timer = setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
        toastTimersRef.current.delete(id);
      }, duration);
      toastTimersRef.current.set(id, timer);
    },
    [clearToastTimer]
  );

  const showToast = useCallback(
    (
      variant: ToastVariant,
      title: string,
      description?: string,
      options?: { persist?: boolean; duration?: number }
    ): string => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, variant, title, description }]);
      if (!options?.persist) {
        scheduleToastDismiss(id, options?.duration ?? 4200);
      }
      return id;
    },
    [scheduleToastDismiss]
  );

  const updateToast = useCallback(
    (
      id: string,
      variant: ToastVariant,
      title: string,
      description?: string,
      duration = 3200
    ) => {
      setToasts((prev) => {
        const exists = prev.some((item) => item.id === id);
        if (!exists) {
          return [...prev, { id, variant, title, description }];
        }
        return prev.map((item) =>
          item.id === id ? { ...item, variant, title, description } : item
        );
      });
      if (variant !== 'loading') {
        scheduleToastDismiss(id, duration);
      }
    },
    [scheduleToastDismiss]
  );

  const dismissToast = useCallback(
    (id: string) => {
      clearToastTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearToastTimer]
  );

  const requestConfirm = useCallback(
    (opts: {
      title: string;
      description: string;
      confirmLabel?: string;
      cancelLabel?: string;
      tone?: 'danger' | 'primary';
      onConfirm: () => Promise<void> | void;
    }) => {
      setConfirmModal({
        isOpen: true,
        ...opts,
      });
    },
    []
  );

  // Persist latest authenticated snapshot into localStorage (`moneybook_cache_v1`) for SWR instant boot
  useEffect(() => {
    if (authState !== 'authenticated') return;
    if (!cacheReadyRef.current) return;
    if (!apiConfig.url.trim()) return;

    const cacheYear = activeCacheYearRef.current || selectedYear;
    const cacheTransactions = txCache[cacheYear] || [];

    saveLedgerCache({
      version: 1,
      url: apiConfig.url.trim(),
      updatedAt: Date.now(),
      years,
      activeYear: cacheYear,
      activeMonth:
        typeof selectedMonth === 'number' ? selectedMonth : currentMonthFallback,
      transactions: cacheTransactions,
      isFullYear: Boolean(loadedFullYears[cacheYear]),
      summary: summaryRows,
      meta: metaRows,
      templates,
      loans,
    });
  }, [
    authState,
    apiConfig.url,
    years,
    selectedYear,
    selectedMonth,
    currentMonthFallback,
    txCache,
    loadedFullYears,
    summaryRows,
    metaRows,
    templates,
    loans,
  ]);

  const refreshLoans = useCallback(
    async (configOverride?: ApiConfig, silent = false) => {
      const cfg = configOverride || apiConfig;
      if (!hasApiConfig(cfg)) return;
      const epoch = sessionEpochRef.current;
      setLoansLoading(true);
      beginSync();
      try {
        const data = await apiGetLoans(cfg);
        if (epoch !== sessionEpochRef.current) return;
        setLoans(data);
      } catch (err) {
        if (epoch !== sessionEpochRef.current) return;
        if (!silent) {
          showToast(
            'error',
            '대출 목록 불러오기 실패',
            err instanceof Error ? err.message : '오류가 발생했습니다.'
          );
        }
      } finally {
        if (epoch === sessionEpochRef.current) {
          setLoansLoading(false);
        }
        endSync(epoch);
      }
    },
    [apiConfig, beginSync, endSync, showToast]
  );

  const navigateTab = useCallback(
    (tab: TabId) => {
      setActiveTab(tab);
      if (window.location.hash !== `#${tab}`) {
        window.history.replaceState(null, '', `#${tab}`);
      }
      if (tab === 'loans' && authState === 'authenticated') {
        void refreshLoans(undefined, true);
      }
    },
    [authState, refreshLoans]
  );

  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(getInitialTabFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  /**
   * 2-Stage Fast Bootstrap + Stale-While-Revalidate Cache:
   * - If `moneybook_cache_v1` exists for this URL, render cached dashboard immediately (<0.1s)
   *   and refresh quietly in background with only the top-right "동기화 중" badge.
   * - Stage 1 (Single API call): `bootstrap` -> active month transactions, summary, meta, templates, years
   * - Stage 2 (Background sequential lazy load):
   *   1) `get_transactions&year={activeYear}` -> upgrade active year cache to full year
   *   2) `get_loans` -> populate loans dashboard
   */
  const runFastBootstrap = useCallback(
    async (
      config: ApiConfig,
      options?: {
        preferredYear?: string;
        useCache?: boolean;
        preloadedYears?: string[];
      }
    ) => {
      if (!hasApiConfig(config)) return;
      const epoch = sessionEpochRef.current;
      const shouldUseCache = options?.useCache !== false;

      const cached = shouldUseCache ? loadLedgerCache(config.url) : null;
      const hadCache = Boolean(cached);

      if (cached) {
        const cachedYears =
          cached.years.length > 0 ? cached.years : [currentYearFallback];
        const cachedYear = cached.activeYear || cachedYears[0];
        activeCacheYearRef.current = cachedYear;
        setYears(cachedYears);
        setSelectedYear(cachedYear);
        setSelectedMonth(currentMonthFallback);
        setTxCache({ [cachedYear]: cached.transactions });
        setLoadedFullYears(cached.isFullYear ? { [cachedYear]: true } : {});
        setSummaryRows(cached.summary);
        setMetaRows(cached.meta);
        setTemplates(cached.templates);
        setLoans(cached.loans);
        cacheReadyRef.current = true;
        setInitialBlockingLoading(false);
      } else {
        setInitialBlockingLoading(true);
      }

      const reqYear =
        options?.preferredYear ||
        (options?.preloadedYears && options.preloadedYears[0]) ||
        currentYearFallback;
      const reqMonth = currentMonthFallback;

      // Stage 1: Single bootstrap API call
      let activeYear = reqYear;
      beginSync();
      try {
        const res = await apiBootstrap(config, reqYear, reqMonth);
        if (epoch !== sessionEpochRef.current) return;

        const normalizedYears =
          res.years.length > 0
            ? res.years
            : options?.preloadedYears && options.preloadedYears.length > 0
              ? options.preloadedYears
              : [reqYear];

        activeYear = res.activeYear || normalizedYears[0] || currentYearFallback;
        const activeMonthNum = Number(res.activeMonth) || currentMonthFallback;
        activeCacheYearRef.current = activeYear;

        setYears(normalizedYears);
        if (!hadCache || options?.preferredYear) {
          setSelectedYear(activeYear);
          setSelectedMonth(activeMonthNum);
        }

        // Preserve full-year cached transactions for other months until Stage 2 finishes
        setTxCache((prev) => {
          const existingForYear = prev[activeYear];
          const wasFull = Boolean(loadedFullYearsRef.current[activeYear]);
          if (wasFull && existingForYear && existingForYear.length > 0) {
            const nonTargetMonthRows = existingForYear.filter(
              (tx) => getMonthFromDate(tx.날짜) !== activeMonthNum
            );
            const mergedMonth = mergeFetchedTransactionsWithPending(
              activeYear,
              res.monthTransactions,
              pendingAddedTxRef.current,
              pendingUpdatedTxRef.current,
              pendingDeletedTxIdsRef.current
            ).filter((tx) => getMonthFromDate(tx.날짜) === activeMonthNum);
            return {
              ...prev,
              [activeYear]: [...mergedMonth, ...nonTargetMonthRows],
            };
          }

          const merged = mergeFetchedTransactionsWithPending(
            activeYear,
            res.monthTransactions,
            pendingAddedTxRef.current,
            pendingUpdatedTxRef.current,
            pendingDeletedTxIdsRef.current
          );
          return { ...prev, [activeYear]: merged };
        });

        const pendingAddedList = [...pendingAddedTxRef.current.values()];
        setSummaryRows(
          pendingAddedList.length > 0
            ? applyTransactionsDeltaToSummary(res.summary, pendingAddedList, [])
            : res.summary
        );
        setMetaRows(res.meta);
        setTemplates(res.templates);
        cacheReadyRef.current = true;
      } catch (err) {
        if (epoch !== sessionEpochRef.current) return;
        showToast(
          'error',
          '데이터 불러오기 실패',
          err instanceof Error
            ? err.message
            : '구글 시트 API 연결 상태를 확인해 주세요.'
        );
        return;
      } finally {
        if (epoch === sessionEpochRef.current) {
          setInitialBlockingLoading(false);
        }
        endSync(epoch);
      }

      // Stage 2: Non-blocking sequential background lazy loading
      void (async () => {
        beginSync();
        try {
          // 2-1. Full year transactions for activeYear
          const fullYearRows = await apiGetTransactions(config, activeYear);
          if (epoch !== sessionEpochRef.current) return;

          const mergedFullYear = mergeFetchedTransactionsWithPending(
            activeYear,
            fullYearRows,
            pendingAddedTxRef.current,
            pendingUpdatedTxRef.current,
            pendingDeletedTxIdsRef.current
          );
          setTxCache((prev) => ({ ...prev, [activeYear]: mergedFullYear }));
          setLoadedFullYears((prev) => ({ ...prev, [activeYear]: true }));

          // 2-2. Loans data (sequential)
          setLoansLoading(true);
          try {
            const loanData = await apiGetLoans(config);
            if (epoch !== sessionEpochRef.current) return;
            setLoans(loanData);
          } catch {
            // Silent background failure; user can retry in Loans tab
          } finally {
            if (epoch === sessionEpochRef.current) {
              setLoansLoading(false);
            }
          }
        } catch {
          // Non-blocking background sync error; current month view stays usable
        } finally {
          endSync(epoch);
        }
      })();
    },
    [currentYearFallback, currentMonthFallback, beginSync, endSync, showToast]
  );

  // Purge any previously saved tokens on initial mount
  useEffect(() => {
    clearAuthTokens();
  }, []);

  const lockAppNow = useCallback(
    (
      reasonNotice = '',
      options?: { showLockToast?: boolean; purgeLocalCache?: boolean }
    ) => {
      sessionEpochRef.current += 1;
      cacheReadyRef.current = false;
      clearAuthTokens();
      if (options?.purgeLocalCache) {
        clearLedgerCache();
      }
      pendingAddedTxRef.current.clear();
      pendingUpdatedTxRef.current.clear();
      pendingDeletedTxIdsRef.current.clear();

      setApiConfig({ url: loadGasUrl(), token: '' });
      setTxCache({});
      setLoadedFullYears({});
      setSummaryRows([]);
      setMetaRows([]);
      setLoans([]);
      setTemplates([]);
      setYears([currentYearFallback]);
      setSelectedYear(currentYearFallback);
      setSelectedMonth(currentMonthFallback);
      setInitialBlockingLoading(false);
      setSyncCount(0);
      setYearLoading(false);
      setLoansLoading(false);
      setTxModalOpen(false);
      setEditingTx(null);
      setConfirmModal(null);
      setLockNotice(reasonNotice);
      setAuthState('locked');
      if (options?.showLockToast) {
        showToast('info', '안전하게 로그아웃 및 잠금 처리되었습니다.');
      }
    },
    [currentYearFallback, currentMonthFallback, showToast]
  );

  // Automatically lock whenever the user leaves/backgrounds the app or tab
  useEffect(() => {
    if (authState !== 'authenticated') return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        lockAppNow(
          '앱에서 빠져나가 보안을 위해 자동 잠금되었습니다. 비밀번호를 다시 입력해 주세요.',
          { showLockToast: false, purgeLocalCache: false }
        );
      }
    };

    const handlePageHide = () => {
      lockAppNow(
        '앱에서 빠져나가 보안을 위해 자동 잠금되었습니다. 비밀번호를 다시 입력해 주세요.',
        { showLockToast: false, purgeLocalCache: false }
      );
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authState, lockAppNow]);

  const handleUnlocked = useCallback(
    ({
      url,
      token,
      years: pingYears,
    }: {
      url: string;
      token: string;
      years: string[];
    }) => {
      const nextConfig: ApiConfig = { url, token };
      setApiConfig(nextConfig);
      setLockNotice('');
      setAuthState('authenticated');
      void runFastBootstrap(nextConfig, {
        useCache: true,
        preloadedYears: pingYears,
      });
    },
    [runFastBootstrap]
  );

  // Explicit logout/lock MUST remove both auth tokens AND `moneybook_cache_v1`
  const handleLogoutLock = useCallback(() => {
    lockAppNow('', { showLockToast: true, purgeLocalCache: true });
  }, [lockAppNow]);

  // Memory-cached year loader: skips network request if full year is already cached
  const loadYearIfNeeded = useCallback(
    async (year: string, force = false) => {
      if (!hasApiConfig(apiConfig)) return;
      if (!force && loadedFullYearsRef.current[year]) return;

      const epoch = sessionEpochRef.current;
      const hasExistingRows =
        Array.isArray(txCacheRef.current[year]) &&
        txCacheRef.current[year].length > 0;

      if (!hasExistingRows) {
        setYearLoading(true);
      }
      beginSync();
      try {
        const data = await apiGetTransactions(apiConfig, year);
        if (epoch !== sessionEpochRef.current) return;
        const merged = mergeFetchedTransactionsWithPending(
          year,
          data,
          pendingAddedTxRef.current,
          pendingUpdatedTxRef.current,
          pendingDeletedTxIdsRef.current
        );
        setTxCache((prev) => ({ ...prev, [year]: merged }));
        setLoadedFullYears((prev) => ({ ...prev, [year]: true }));
      } catch (err) {
        if (epoch !== sessionEpochRef.current) return;
        showToast(
          'error',
          `${year}년 거래내역 조회 실패`,
          err instanceof Error ? err.message : '오류가 발생했습니다.'
        );
      } finally {
        if (epoch === sessionEpochRef.current) {
          setYearLoading(false);
        }
        endSync(epoch);
      }
    },
    [apiConfig, beginSync, endSync, showToast]
  );

  const handleYearChange = useCallback(
    (year: string) => {
      setSelectedYear(year);
      void loadYearIfNeeded(year, false);
    },
    [loadYearIfNeeded]
  );

  const handleRefreshCurrent = useCallback(async () => {
    if (!hasApiConfig(apiConfig)) return;
    const epoch = sessionEpochRef.current;
    const monthForReq =
      typeof selectedMonth === 'number' ? selectedMonth : currentMonthFallback;
    beginSync();
    try {
      const res = await apiBootstrap(apiConfig, selectedYear, monthForReq);
      if (epoch !== sessionEpochRef.current) return;

      if (res.years.length > 0) setYears(res.years);
      setSummaryRows(res.summary);
      setMetaRows(res.meta);
      setTemplates(res.templates);

      const fullYearRows = await apiGetTransactions(apiConfig, selectedYear);
      if (epoch !== sessionEpochRef.current) return;
      const merged = mergeFetchedTransactionsWithPending(
        selectedYear,
        fullYearRows,
        pendingAddedTxRef.current,
        pendingUpdatedTxRef.current,
        pendingDeletedTxIdsRef.current
      );
      setTxCache((prev) => ({ ...prev, [selectedYear]: merged }));
      setLoadedFullYears((prev) => ({ ...prev, [selectedYear]: true }));

      try {
        const loanData = await apiGetLoans(apiConfig);
        if (epoch === sessionEpochRef.current) {
          setLoans(loanData);
        }
      } catch {
        // Non-fatal
      }

      showToast('success', '최신 데이터를 불러왔습니다.');
    } catch (err) {
      if (epoch !== sessionEpochRef.current) return;
      showToast(
        'error',
        '새로고침 실패',
        err instanceof Error ? err.message : '오류가 발생했습니다.'
      );
    } finally {
      endSync(epoch);
    }
  }, [apiConfig, selectedYear, selectedMonth, currentMonthFallback, beginSync, endSync, showToast]);

  const refreshSummaryAndMetaBackground = useCallback(async () => {
    if (!hasApiConfig(apiConfig)) return;
    const epoch = sessionEpochRef.current;
    beginSync();
    try {
      const [sumData, mData] = await Promise.all([
        apiGetSummary(apiConfig),
        apiGetMeta(apiConfig),
      ]);
      if (epoch !== sessionEpochRef.current) return;
      setSummaryRows(sumData);
      setMetaRows(mData);
    } catch {
      // Non-blocking background sync
    } finally {
      endSync(epoch);
    }
  }, [apiConfig, beginSync, endSync]);

  // --- Optimistic Transaction CRUD handlers ---
  const handleOpenAddModal = useCallback((defaultDate?: string) => {
    setEditingTx(null);
    setModalDefaultDate(defaultDate);
    setTxModalOpen(true);
  }, []);

  const handleOpenEditModal = useCallback((tx: Transaction) => {
    setEditingTx(tx);
    setModalDefaultDate(undefined);
    setTxModalOpen(true);
  }, []);

  const handleSaveTransaction = useCallback(
    ({
      isEdit,
      oldYear,
      oldLoanId,
      oldTransaction,
      row,
    }: {
      isEdit: boolean;
      oldYear?: string;
      oldLoanId?: string;
      oldTransaction?: Transaction;
      row: TransactionDraft;
    }) => {
      if (!hasApiConfig(apiConfig)) {
        showToast('error', '인증 정보가 유효하지 않습니다. 다시 로그인해 주세요.');
        return;
      }

      const epoch = sessionEpochRef.current;
      const targetYear = getYearFromDate(row.날짜);
      const involvesLoan = Boolean(row.loan_id || oldLoanId);

      if (isEdit && row.id) {
        const prevYear = oldYear || targetYear;
        const prevTx =
          oldTransaction ||
          txCacheRef.current[prevYear]?.find((t) => t.id === row.id);

        const optimisticTx: Transaction = {
          id: row.id,
          구분: row.구분,
          날짜: row.날짜,
          사용처: row.사용처,
          내역: row.내역,
          금액: row.금액,
          현금: row.현금,
          카드: row.카드,
          통장: row.통장,
          카드분류: row.카드분류,
          분류: row.분류,
          대분류: row.대분류,
          소분류: row.소분류,
          태그: row.태그,
          낭비: row.낭비,
          dedup_key: row.dedup_key || prevTx?.dedup_key || '',
          ...(row.loan_id ? { loan_id: row.loan_id } : {}),
        };

        // 1. Optimistic local state update (transactions + summary)
        pendingUpdatedTxRef.current.set(optimisticTx.id, optimisticTx);
        setTxCache((prev) => {
          const next = { ...prev };
          if (prevYear !== targetYear && next[prevYear]) {
            next[prevYear] = next[prevYear].filter((t) => t.id !== optimisticTx.id);
          }
          if (next[targetYear]) {
            const exists = next[targetYear].some((t) => t.id === optimisticTx.id);
            next[targetYear] = exists
              ? next[targetYear].map((t) =>
                  t.id === optimisticTx.id ? optimisticTx : t
                )
              : [optimisticTx, ...next[targetYear]];
          } else if (targetYear === selectedYear) {
            next[targetYear] = [optimisticTx];
          }
          return next;
        });

        if (prevTx) {
          setSummaryRows((prev) =>
            applyTransactionsDeltaToSummary(prev, [optimisticTx], [prevTx])
          );
        }

        setYears((prev) =>
          prev.includes(targetYear)
            ? prev
            : [...prev, targetYear].sort((a, b) => b.localeCompare(a))
        );

        // 2. Non-blocking background POST
        const toastId = showToast('loading', '저장 중...', undefined, {
          persist: true,
        });
        beginSync();

        void (async () => {
          try {
            const saved = await apiUpdateTransaction(
              apiConfig,
              prevYear,
              optimisticTx
            );
            pendingUpdatedTxRef.current.delete(optimisticTx.id);
            if (epoch !== sessionEpochRef.current) return;

            setTxCache((prev) => {
              const next = { ...prev };
              if (next[targetYear]) {
                next[targetYear] = next[targetYear].map((t) =>
                  t.id === optimisticTx.id ? saved : t
                );
              }
              return next;
            });

            updateToast(toastId, 'success', '저장 완료');
            if (involvesLoan) {
              void refreshLoans(apiConfig, true);
            }
          } catch (err) {
            pendingUpdatedTxRef.current.delete(optimisticTx.id);
            if (epoch !== sessionEpochRef.current) return;

            // Exact rollback to prevTx
            if (prevTx) {
              setTxCache((prev) => {
                const next = { ...prev };
                if (prevYear !== targetYear && next[targetYear]) {
                  next[targetYear] = next[targetYear].filter(
                    (t) => t.id !== optimisticTx.id
                  );
                }
                if (next[prevYear]) {
                  const exists = next[prevYear].some((t) => t.id === prevTx.id);
                  next[prevYear] = exists
                    ? next[prevYear].map((t) => (t.id === prevTx.id ? prevTx : t))
                    : [prevTx, ...next[prevYear]];
                }
                return next;
              });
              setSummaryRows((prev) =>
                applyTransactionsDeltaToSummary(prev, [prevTx], [optimisticTx])
              );
            }

            updateToast(
              toastId,
              'error',
              '거래 수정 실패',
              err instanceof Error
                ? `${err.message} (이전 내용으로 복구되었습니다)`
                : '이전 내용으로 복구되었습니다.',
              5000
            );
          } finally {
            endSync(epoch);
          }
        })();
      } else {
        // Optimistic Add with pre-generated client UUID
        const clientId = row.id || generateClientUUID();
        const optimisticTx: Transaction = {
          id: clientId,
          구분: row.구분,
          날짜: row.날짜,
          사용처: row.사용처,
          내역: row.내역,
          금액: row.금액,
          현금: row.현금,
          카드: row.카드,
          통장: row.통장,
          카드분류: row.카드분류,
          분류: row.분류,
          대분류: row.대분류,
          소분류: row.소분류,
          태그: row.태그,
          낭비: row.낭비,
          dedup_key: row.dedup_key || '',
          ...(row.loan_id ? { loan_id: row.loan_id } : {}),
        };

        // 1. Optimistic local state update (transactions + summary)
        pendingAddedTxRef.current.set(clientId, optimisticTx);
        setTxCache((prev) => {
          const next = { ...prev };
          if (next[targetYear]) {
            next[targetYear] = [optimisticTx, ...next[targetYear]];
          } else if (targetYear === selectedYear) {
            next[targetYear] = [optimisticTx];
          }
          return next;
        });
        setSummaryRows((prev) =>
          applyTransactionsDeltaToSummary(prev, [optimisticTx], [])
        );
        setYears((prev) =>
          prev.includes(targetYear)
            ? prev
            : [...prev, targetYear].sort((a, b) => b.localeCompare(a))
        );

        // 2. Non-blocking background POST
        const toastId = showToast('loading', '저장 중...', undefined, {
          persist: true,
        });
        beginSync();

        void (async () => {
          try {
            const created = await apiAddTransaction(apiConfig, {
              ...row,
              id: clientId,
            });
            pendingAddedTxRef.current.delete(clientId);
            if (epoch !== sessionEpochRef.current) return;

            // Reconcile server row (in case server normalized fields or returned its own id)
            setTxCache((prev) => {
              const next = { ...prev };
              if (next[targetYear]) {
                next[targetYear] = next[targetYear].map((t) =>
                  t.id === clientId ? created : t
                );
              }
              return next;
            });

            updateToast(toastId, 'success', '저장 완료');
            if (involvesLoan) {
              void refreshLoans(apiConfig, true);
            }
          } catch (err) {
            pendingAddedTxRef.current.delete(clientId);
            if (epoch !== sessionEpochRef.current) return;

            // Rollback newly added item from transactions & summary
            setTxCache((prev) => {
              const next = { ...prev };
              if (next[targetYear]) {
                next[targetYear] = next[targetYear].filter(
                  (t) => t.id !== clientId
                );
              }
              return next;
            });
            setSummaryRows((prev) =>
              applyTransactionsDeltaToSummary(prev, [], [optimisticTx])
            );

            updateToast(
              toastId,
              'error',
              '거래 저장 실패',
              err instanceof Error
                ? `${err.message} (추가된 항목이 취소되었습니다)`
                : '추가된 항목이 취소되었습니다.',
              5000
            );
          } finally {
            endSync(epoch);
          }
        })();
      }
    },
    [
      apiConfig,
      selectedYear,
      showToast,
      updateToast,
      beginSync,
      endSync,
      refreshLoans,
    ]
  );

  const handleDeleteTransaction = useCallback(
    (tx: Transaction) => {
      const yr = getYearFromDate(tx.날짜);
      requestConfirm({
        title: '거래내역을 삭제하시겠습니까?',
        description: `${tx.날짜} · ${tx.사용처 || tx.내역 || tx.분류} (${tx.금액.toLocaleString('ko-KR')}원)\n삭제된 데이터는 구글 시트에서 영구적으로 제거됩니다.`,
        confirmLabel: '삭제',
        tone: 'danger',
        onConfirm: () => {
          const epoch = sessionEpochRef.current;

          // 1. Optimistic local removal (transactions + summary)
          pendingDeletedTxIdsRef.current.add(tx.id);
          setTxCache((prev) => {
            const next = { ...prev };
            if (next[yr]) {
              next[yr] = next[yr].filter((item) => item.id !== tx.id);
            }
            return next;
          });
          setSummaryRows((prev) =>
            applyTransactionsDeltaToSummary(prev, [], [tx])
          );

          // 2. Non-blocking background delete
          const toastId = showToast('loading', '삭제 중...', undefined, {
            persist: true,
          });
          beginSync();

          void (async () => {
            try {
              await apiDeleteTransaction(apiConfig, yr, tx.id);
              pendingDeletedTxIdsRef.current.delete(tx.id);
              if (epoch !== sessionEpochRef.current) return;

              updateToast(toastId, 'success', '삭제 완료');
              if (tx.loan_id) {
                void refreshLoans(apiConfig, true);
              }
            } catch (err) {
              pendingDeletedTxIdsRef.current.delete(tx.id);
              if (epoch !== sessionEpochRef.current) return;

              // Rollback deletion
              setTxCache((prev) => {
                const next = { ...prev };
                if (next[yr]) {
                  const exists = next[yr].some((item) => item.id === tx.id);
                  if (!exists) {
                    next[yr] = [tx, ...next[yr]];
                  }
                }
                return next;
              });
              setSummaryRows((prev) =>
                applyTransactionsDeltaToSummary(prev, [tx], [])
              );

              updateToast(
                toastId,
                'error',
                '삭제 실패',
                err instanceof Error
                  ? `${err.message} (거래내역이 복구되었습니다)`
                  : '거래내역이 복구되었습니다.',
                5000
              );
            } finally {
              endSync(epoch);
            }
          })();
        },
      });
    },
    [
      apiConfig,
      requestConfirm,
      showToast,
      updateToast,
      beginSync,
      endSync,
      refreshLoans,
    ]
  );

  // --- Loan CRUD & Optimistic Repayment handlers ---
  const handleSaveLoan = useCallback(
    async ({
      isEdit,
      loan,
      recordIncome,
      incomeAccount,
    }: {
      isEdit: boolean;
      loan: LoanInput;
      recordIncome: boolean;
      incomeAccount: string;
    }) => {
      if (!hasApiConfig(apiConfig)) {
        throw new Error('인증 정보가 유효하지 않습니다.');
      }

      const epoch = sessionEpochRef.current;
      beginSync();
      try {
        if (isEdit) {
          await apiUpdateLoan(apiConfig, loan);
          if (epoch !== sessionEpochRef.current) return;
          showToast('success', '대출 정보가 수정되었습니다.');
        } else {
          await apiAddLoan(apiConfig, loan, recordIncome, incomeAccount);
          if (epoch !== sessionEpochRef.current) return;
          showToast(
            'success',
            '새 대출이 등록되었습니다.',
            recordIncome
              ? '대출 실행 금액이 수입 내역에도 자동 기록되었습니다.'
              : undefined
          );
        }

        void refreshLoans(apiConfig, true);

        if (!isEdit && recordIncome) {
          const loanYear = getYearFromDate(loan.대출일자);
          if (txCacheRef.current[loanYear] || loanYear === selectedYear) {
            void loadYearIfNeeded(loanYear, true);
          }
          void refreshSummaryAndMetaBackground();
        }
      } finally {
        endSync(epoch);
      }
    },
    [
      apiConfig,
      selectedYear,
      beginSync,
      endSync,
      showToast,
      refreshLoans,
      loadYearIfNeeded,
      refreshSummaryAndMetaBackground,
    ]
  );

  const handleDeleteLoan = useCallback(
    (loan: LoanWithStats) => {
      requestConfirm({
        title: '대출 정보를 삭제하시겠습니까?',
        description: `[${loan.대출장소}] ${loan.대출명목}\n대출 목록에서 삭제됩니다. (이미 가계부에 기록된 과거 상환 거래내역은 유지됩니다.)`,
        confirmLabel: '삭제',
        tone: 'danger',
        onConfirm: () => {
          const epoch = sessionEpochRef.current;
          // Optimistic removal
          setLoans((prev) => prev.filter((item) => item.loan_id !== loan.loan_id));
          const toastId = showToast('loading', '삭제 중...', undefined, {
            persist: true,
          });
          beginSync();

          void (async () => {
            try {
              await apiDeleteLoan(apiConfig, loan.loan_id);
              if (epoch !== sessionEpochRef.current) return;
              updateToast(toastId, 'success', '대출이 삭제되었습니다.');
            } catch (err) {
              if (epoch !== sessionEpochRef.current) return;
              setLoans((prev) => [loan, ...prev]);
              updateToast(
                toastId,
                'error',
                '대출 삭제 실패',
                err instanceof Error ? err.message : '오류가 발생했습니다.',
                5000
              );
            } finally {
              endSync(epoch);
            }
          })();
        },
      });
    },
    [apiConfig, requestConfirm, showToast, updateToast, beginSync, endSync]
  );

  const handleSubmitRepayment = useCallback(
    (rows: TransactionDraft[]) => {
      if (!hasApiConfig(apiConfig)) {
        showToast('error', '인증 정보가 유효하지 않습니다.');
        return;
      }
      if (rows.length === 0) return;

      const epoch = sessionEpochRef.current;

      // Pre-generate client UUIDs for each repayment transaction (principal / interest)
      const optimisticRows: Transaction[] = rows.map((row) => ({
        id: row.id || generateClientUUID(),
        구분: row.구분,
        날짜: row.날짜,
        사용처: row.사용처,
        내역: row.내역,
        금액: row.금액,
        현금: row.현금,
        카드: row.카드,
        통장: row.통장,
        카드분류: row.카드분류,
        분류: row.분류,
        대분류: row.대분류,
        소분류: row.소분류,
        태그: row.태그,
        낭비: row.낭비,
        dedup_key: row.dedup_key || '',
        ...(row.loan_id ? { loan_id: row.loan_id } : {}),
      }));

      const affectedYears = [
        ...new Set(optimisticRows.map((r) => getYearFromDate(r.날짜))),
      ];

      // 1. Optimistic local update (transactions + summary + years)
      for (const tx of optimisticRows) {
        pendingAddedTxRef.current.set(tx.id, tx);
      }

      setTxCache((prev) => {
        const next = { ...prev };
        for (const tx of optimisticRows) {
          const yr = getYearFromDate(tx.날짜);
          if (next[yr]) {
            next[yr] = [tx, ...next[yr]];
          } else if (yr === selectedYear) {
            next[yr] = [tx];
          }
        }
        return next;
      });

      setSummaryRows((prev) =>
        applyTransactionsDeltaToSummary(prev, optimisticRows, [])
      );

      setYears((prev) => {
        const merged = new Set([...prev, ...affectedYears]);
        return [...merged].sort((a, b) => b.localeCompare(a));
      });

      // 2. Non-blocking background POST (`add_transactions`)
      const toastId = showToast('loading', '저장 중...', undefined, {
        persist: true,
      });
      beginSync();

      void (async () => {
        try {
          const created = await apiAddTransactions(apiConfig, optimisticRows);
          for (const tx of optimisticRows) {
            pendingAddedTxRef.current.delete(tx.id);
          }
          if (epoch !== sessionEpochRef.current) return;

          // Reconcile returned server rows if present
          if (created.length === optimisticRows.length) {
            const mapByClientId = new Map<string, Transaction>();
            optimisticRows.forEach((opt, i) => {
              mapByClientId.set(opt.id, created[i]);
            });
            setTxCache((prev) => {
              const next = { ...prev };
              for (const yr of affectedYears) {
                if (next[yr]) {
                  next[yr] = next[yr].map(
                    (t) => mapByClientId.get(t.id) || t
                  );
                }
              }
              return next;
            });
          }

          updateToast(
            toastId,
            'success',
            '저장 완료',
            `상환 지출 ${optimisticRows.length}건이 기록되었습니다.`
          );

          // Sync loan balance silently ONLY after server confirms save
          void refreshLoans(apiConfig, true);
        } catch (err) {
          for (const tx of optimisticRows) {
            pendingAddedTxRef.current.delete(tx.id);
          }
          if (epoch !== sessionEpochRef.current) return;

          // Rollback added rows
          const addedIds = new Set(optimisticRows.map((t) => t.id));
          setTxCache((prev) => {
            const next = { ...prev };
            for (const yr of affectedYears) {
              if (next[yr]) {
                next[yr] = next[yr].filter((t) => !addedIds.has(t.id));
              }
            }
            return next;
          });
          setSummaryRows((prev) =>
            applyTransactionsDeltaToSummary(prev, [], optimisticRows)
          );

          updateToast(
            toastId,
            'error',
            '상환 기록 저장 실패',
            err instanceof Error
              ? `${err.message} (기록이 취소되었습니다)`
              : '기록이 취소되었습니다.',
            5000
          );
        } finally {
          endSync(epoch);
        }
      })();
    },
    [
      apiConfig,
      selectedYear,
      showToast,
      updateToast,
      beginSync,
      endSync,
      refreshLoans,
    ]
  );

  // --- Optimistic Template CRUD handlers ---
  const handleAddTemplate = useCallback(
    (draft: TemplateDraft) => {
      if (!hasApiConfig(apiConfig)) {
        showToast('error', '인증 정보가 유효하지 않습니다.');
        return;
      }

      const epoch = sessionEpochRef.current;
      const tempId = generateClientUUID();
      const optimisticTpl: Template = {
        template_id: tempId,
        ...draft,
      };

      // 1. Optimistic local insert
      setTemplates((prev) => [optimisticTpl, ...prev]);

      // 2. Non-blocking background POST
      const toastId = showToast('loading', '저장 중...', undefined, {
        persist: true,
      });
      beginSync();

      void (async () => {
        try {
          const created = await apiAddTemplate(apiConfig, draft);
          if (epoch !== sessionEpochRef.current) return;

          setTemplates((prev) =>
            prev.map((item) => (item.template_id === tempId ? created : item))
          );
          updateToast(
            toastId,
            'success',
            '저장 완료',
            `'${created.템플릿명}' 템플릿이 저장되었습니다.`
          );
        } catch (err) {
          if (epoch !== sessionEpochRef.current) return;

          // Rollback
          setTemplates((prev) =>
            prev.filter((item) => item.template_id !== tempId)
          );
          updateToast(
            toastId,
            'error',
            '템플릿 저장 실패',
            err instanceof Error ? err.message : '오류가 발생했습니다.',
            5000
          );
        } finally {
          endSync(epoch);
        }
      })();
    },
    [apiConfig, showToast, updateToast, beginSync, endSync]
  );

  const handleDeleteTemplate = useCallback(
    (tpl: Template) => {
      requestConfirm({
        title: '템플릿을 삭제하시겠습니까?',
        description: `'${tpl.템플릿명}' 템플릿이 구글 시트에서 삭제됩니다.`,
        confirmLabel: '삭제',
        tone: 'danger',
        onConfirm: () => {
          const epoch = sessionEpochRef.current;

          // 1. Optimistic local removal
          setTemplates((prev) =>
            prev.filter((item) => item.template_id !== tpl.template_id)
          );

          // 2. Non-blocking background POST
          const toastId = showToast('loading', '삭제 중...', undefined, {
            persist: true,
          });
          beginSync();

          void (async () => {
            try {
              await apiDeleteTemplate(apiConfig, tpl.template_id);
              if (epoch !== sessionEpochRef.current) return;
              updateToast(toastId, 'success', '템플릿이 삭제되었습니다.');
            } catch (err) {
              if (epoch !== sessionEpochRef.current) return;

              // Rollback
              setTemplates((prev) => [tpl, ...prev]);
              updateToast(
                toastId,
                'error',
                '템플릿 삭제 실패',
                err instanceof Error ? err.message : '오류가 발생했습니다.',
                5000
              );
            } finally {
              endSync(epoch);
            }
          })();
        },
      });
    },
    [apiConfig, requestConfirm, showToast, updateToast, beginSync, endSync]
  );

  const handleUpdateTemplate = useCallback(
    (oldTpl: Template, updatedDraft: TemplateDraft) => {
      if (!hasApiConfig(apiConfig)) {
        showToast('error', '인증 정보가 유효하지 않습니다.');
        return;
      }

      const epoch = sessionEpochRef.current;
      const tempId = generateClientUUID();
      const optimisticTpl: Template = {
        template_id: tempId,
        ...updatedDraft,
      };

      // 1. Optimistic in-place update
      setTemplates((prev) =>
        prev.map((item) =>
          item.template_id === oldTpl.template_id ? optimisticTpl : item
        )
      );

      // 2. Non-blocking background add + delete old
      const toastId = showToast('loading', '템플릿 수정 중...', undefined, {
        persist: true,
      });
      beginSync();

      void (async () => {
        try {
          const created = await apiAddTemplate(apiConfig, updatedDraft);
          await apiDeleteTemplate(apiConfig, oldTpl.template_id);
          if (epoch !== sessionEpochRef.current) return;

          setTemplates((prev) =>
            prev.map((item) => (item.template_id === tempId ? created : item))
          );
          updateToast(
            toastId,
            'success',
            '수정 완료',
            `'${created.템플릿명}' 템플릿이 수정되었습니다.`
          );
        } catch (err) {
          if (epoch !== sessionEpochRef.current) return;

          // Rollback to original template
          setTemplates((prev) =>
            prev.map((item) => (item.template_id === tempId ? oldTpl : item))
          );
          updateToast(
            toastId,
            'error',
            '템플릿 수정 실패',
            err instanceof Error ? err.message : '오류가 발생했습니다.',
            5000
          );
        } finally {
          endSync(epoch);
        }
      })();
    },
    [apiConfig, showToast, updateToast, beginSync, endSync]
  );

  // --- Settings callbacks ---
  const handleConfigSaved = useCallback(
    async (nextConfig: ApiConfig) => {
      clearLedgerCache();
      setApiConfig(nextConfig);
      await runFastBootstrap(nextConfig, { useCache: false });
    },
    [runFastBootstrap]
  );

  const handleConfigCleared = useCallback(() => {
    lockAppNow('', { showLockToast: false, purgeLocalCache: true });
    setApiConfig({ url: DEFAULT_GAS_URL, token: '' });
  }, [lockAppNow]);

  const handleDataMutated = useCallback(
    async (options?: { reloadYears?: boolean; clearCache?: boolean }) => {
      if (!hasApiConfig(apiConfig)) return;
      if (options?.clearCache) {
        clearLedgerCache();
        setLoadedFullYears({});
        await runFastBootstrap(apiConfig, {
          preferredYear: selectedYear,
          useCache: false,
        });
        return;
      }
      const epoch = sessionEpochRef.current;
      beginSync();
      try {
        const [sumData, mData, fetchedYears] = await Promise.all([
          apiGetSummary(apiConfig),
          apiGetMeta(apiConfig),
          options?.reloadYears ? apiGetYears(apiConfig) : Promise.resolve(years),
        ]);
        if (epoch !== sessionEpochRef.current) return;
        if (fetchedYears.length > 0) setYears(fetchedYears);
        setSummaryRows(sumData);
        setMetaRows(mData);
      } finally {
        endSync(epoch);
      }
    },
    [apiConfig, runFastBootstrap, selectedYear, years, beginSync, endSync]
  );

  // --- Security Auth Gate: Never render internal UI while locked ---
  if (authState === 'locked') {
    return (
      <>
        <LoginLockScreen
          initialNotice={lockNotice}
          onUnlocked={handleUnlocked}
        />
        <OfflineIndicator />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Full-screen blocking loading screen ONLY on first login when no local cache exists
  if (initialBlockingLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl shadow-sm p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto mb-4">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="inline-flex items-center justify-center gap-2 text-sm font-semibold text-slate-900">
            <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
            <span>가계부 데이터를 불러오는 중...</span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            이번 달 핵심 데이터를 우선 로딩하고 있습니다.
          </p>
        </div>
        <OfflineIndicator />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  const isConfigured = hasApiConfig(apiConfig);
  const isSyncing = syncCount > 0;
  const currentTransactions = txCache[selectedYear] || [];
  const isCurrentYearFullLoaded = Boolean(loadedFullYears[selectedYear]);
  const activeTabMeta =
    NAV_ITEMS.find((item) => item.id === activeTab) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            스마트 가계부
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigateTab(id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5">
          <div className="px-2 text-xs text-slate-500">
            <p className="font-medium text-slate-700">구글 시트 연동됨</p>
            <p className="font-mono-num text-[11px] text-slate-400 mt-0.5">
              보유 연도: {years.length}개 ({years[0]}년 최신)
            </p>
          </div>

          <PWAInstallButton variant="sidebar" />

          <button
            type="button"
            onClick={handleLogoutLock}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>로그아웃 (잠금)</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64 pb-20 lg:pb-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0 lg:hidden">
              <Wallet className="w-3.5 h-3.5" />
            </div>
            <h1 className="text-base lg:text-lg font-bold tracking-tight text-slate-900 truncate">
              {activeTabMeta.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Non-blocking background sync / save badge */}
            {isSyncing && (
              <div
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200/80 text-[11px] sm:text-xs font-medium text-slate-600 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
                <span>동기화 중</span>
              </div>
            )}

            <div className="lg:hidden">
              <PWAInstallButton variant="header" />
            </div>

            <button
              type="button"
              onClick={() => handleOpenAddModal()}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>거래 추가</span>
            </button>

            <button
              type="button"
              onClick={handleLogoutLock}
              aria-label="로그아웃 및 잠금"
              title="로그아웃 (잠금)"
              className="lg:hidden inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>잠금</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeTab === 'dashboard' && (
            <DashboardTab
              years={years}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              transactions={currentTransactions}
              summaryRows={summaryRows}
              metaRows={metaRows}
              loading={yearLoading}
              isFullYearLoaded={isCurrentYearFullLoaded}
              isConfigured={isConfigured}
              onYearChange={handleYearChange}
              onMonthChange={setSelectedMonth}
              onRefresh={handleRefreshCurrent}
              onOpenSettings={() => navigateTab('settings')}
              onInspectCategory={(major) => {
                setPendingMajorFilter(major);
                setPendingMonthFilter(selectedMonth);
                navigateTab('transactions');
              }}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsTab
              years={years}
              selectedYear={selectedYear}
              transactions={currentTransactions}
              metaRows={metaRows}
              loading={yearLoading}
              isConfigured={isConfigured}
              initialMajorFilter={pendingMajorFilter}
              initialMonthFilter={pendingMonthFilter}
              onClearInitialMajorFilter={() => {
                setPendingMajorFilter('');
                setPendingMonthFilter(null);
              }}
              onYearChange={handleYearChange}
              onAddTransaction={() => handleOpenAddModal()}
              onEditTransaction={handleOpenEditModal}
              onDeleteTransaction={handleDeleteTransaction}
              onOpenSettings={() => navigateTab('settings')}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarTab
              years={years}
              selectedYear={selectedYear}
              transactions={currentTransactions}
              loading={yearLoading}
              isConfigured={isConfigured}
              onYearChange={handleYearChange}
              onAddTransactionForDate={(dateISO) => handleOpenAddModal(dateISO)}
              onEditTransaction={handleOpenEditModal}
              onDeleteTransaction={handleDeleteTransaction}
              onOpenSettings={() => navigateTab('settings')}
            />
          )}

          {activeTab === 'loans' && (
            <LoansTab
              loans={loans}
              loading={loansLoading && loans.length === 0}
              metaRows={metaRows}
              transactions={currentTransactions}
              onRefreshLoans={() => refreshLoans(undefined, false)}
              onSaveLoan={handleSaveLoan}
              onDeleteLoan={handleDeleteLoan}
              onSubmitRepayment={handleSubmitRepayment}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsTab
              apiConfig={apiConfig}
              metaRows={metaRows}
              summaryRows={summaryRows}
              transactions={currentTransactions}
              onConfigSaved={handleConfigSaved}
              onConfigCleared={handleConfigCleared}
              onDataMutated={handleDataMutated}
              onShowToast={showToast}
              onRequestConfirm={requestConfirm}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (5 tabs) */}
      <nav
        aria-label="모바일 하단 메뉴"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 h-16"
      >
        {NAV_ITEMS.map(({ id, mobileLabel, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigateTab(id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="whitespace-nowrap">{mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Toasts */}
      <TransactionModal
        isOpen={txModalOpen}
        editingTransaction={editingTx}
        defaultDate={modalDefaultDate}
        metaRows={metaRows}
        existingTransactions={currentTransactions}
        loans={loans}
        templates={templates}
        onClose={() => setTxModalOpen(false)}
        onSave={handleSaveTransaction}
        onAddTemplate={handleAddTemplate}
        onUpdateTemplate={handleUpdateTemplate}
        onDeleteTemplate={handleDeleteTemplate}
      />

      <ConfirmModal
        modal={confirmModal}
        onClose={() => setConfirmModal(null)}
      />

      <OfflineIndicator />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
