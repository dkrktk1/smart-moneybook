import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  AlertCircle,
} from 'lucide-react';
import {
  ApiConfig,
  BudgetItem,
  MetaRow,
  ParsedExcelResult,
  SummaryRow,
  ToastVariant,
  Transaction,
} from '../types/ledger';
import {
  DEFAULT_GAS_URL,
  apiBatchUpload,
  apiPing,
  apiRebuildSummary,
  apiSaveBudgets,
  clearApiConfig,
  hasApiConfig,
  saveApiConfig,
} from '../services/gasApi';
import { parseNaverLedgerExcel } from '../utils/excelParser';
import { formatKRW, parseNumber } from '../utils/format';
import { buildSeparatedCategories } from '../constants/categories';

interface SettingsTabProps {
  apiConfig: ApiConfig;
  metaRows: MetaRow[];
  summaryRows: SummaryRow[];
  transactions: Transaction[];
  onConfigSaved: (config: ApiConfig) => Promise<void>;
  onConfigCleared: () => void;
  onDataMutated: (options?: { reloadYears?: boolean; clearCache?: boolean }) => Promise<void>;
  onShowToast: (variant: ToastVariant, title: string, description?: string) => void;
  onRequestConfirm: (opts: {
    title: string;
    description: string;
    confirmLabel?: string;
    tone?: 'danger' | 'primary';
    onConfirm: () => Promise<void> | void;
  }) => void;
}

const CHUNK_SIZE = 500;

interface MigrationProgress {
  status: 'idle' | 'uploading' | 'rebuilding' | 'done' | 'error';
  currentYear: string;
  processedChunks: number;
  totalChunks: number;
  processedRows: number;
  totalRows: number;
  inserted: number;
  skipped: number;
  errorMessage?: string;
  rebuildResult?: { totalTransactions: number; summaryRows: number; years: string[] };
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  apiConfig,
  metaRows,
  summaryRows,
  transactions,
  onConfigSaved,
  onConfigCleared,
  onDataMutated,
  onShowToast,
  onRequestConfirm,
}) => {
  // 1. API Connection State
  const [urlInput, setUrlInput] = useState(apiConfig.url);
  const [tokenInput, setTokenInput] = useState(apiConfig.token);
  const [showToken, setShowToken] = useState(false);
  const [testingPing, setTestingPing] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [pingResult, setPingResult] = useState<{
    ok: boolean;
    message: string;
    years?: string[];
  } | null>(null);

  useEffect(() => {
    setUrlInput(apiConfig.url);
    setTokenInput(apiConfig.token);
  }, [apiConfig]);

  // 2. Excel Migration State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [parsingFile, setParsingFile] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parsedExcel, setParsedExcel] = useState<ParsedExcelResult | null>(null);
  const [parseError, setParseError] = useState('');
  const [migration, setMigration] = useState<MigrationProgress>({
    status: 'idle',
    currentYear: '',
    processedChunks: 0,
    totalChunks: 0,
    processedRows: 0,
    totalRows: 0,
    inserted: 0,
    skipped: 0,
  });

  // 3. Budget State
  const [budgetRows, setBudgetRows] = useState<Array<{ category: string; amountStr: string }>>([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingBudgets, setSavingBudgets] = useState(false);

  const discoveredCategories = useMemo(() => {
    const separated = buildSeparatedCategories(
      transactions,
      metaRows,
      summaryRows
    );
    const set = new Set<string>(separated.expense.majors);

    // Also include any category explicitly saved as a budget in Meta_Config
    for (const row of metaRows) {
      if (row.유형 === '예산' && row.값) {
        set.add(row.값.trim());
      }
    }

    return [...set];
  }, [metaRows, summaryRows, transactions]);

  useEffect(() => {
    const existingBudgets = new Map<string, number>();
    for (const row of metaRows) {
      if (row.유형 === '예산' && row.값) {
        existingBudgets.set(row.값.trim(), parseNumber(row.비고));
      }
    }

    const categories =
      discoveredCategories.length > 0
        ? discoveredCategories
        : [...existingBudgets.keys()];

    setBudgetRows(
      categories.map((cat) => {
        const amt = existingBudgets.get(cat) || 0;
        return {
          category: cat,
          amountStr: amt > 0 ? String(amt) : '',
        };
      })
    );
  }, [metaRows, discoveredCategories]);

  // --- API Handlers ---
  const handleSaveApiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = urlInput.trim() || DEFAULT_GAS_URL;
    const trimmedToken = tokenInput.trim();
    if (!trimmedToken) {
      onShowToast('warning', '입력 확인 필요', 'API 비밀번호를 입력해 주세요.');
      return;
    }

    setSavingConfig(true);
    try {
      const nextConfig: ApiConfig = { url: trimmedUrl, token: trimmedToken };
      await apiPing(nextConfig);
      saveApiConfig(nextConfig);
      await onConfigSaved(nextConfig);
      onShowToast('success', 'API 연결 설정이 저장되었습니다.');
    } catch (err) {
      onShowToast(
        'error',
        'API 연결 설정 저장 실패',
        err instanceof Error ? err.message : 'URL과 비밀번호를 확인해 주세요.'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestPing = async () => {
    const testConfig: ApiConfig = {
      url: urlInput.trim(),
      token: tokenInput.trim(),
    };
    if (!hasApiConfig(testConfig)) {
      onShowToast('warning', '입력 확인 필요', '테스트할 웹 앱 URL과 비밀번호를 입력해 주세요.');
      return;
    }

    setTestingPing(true);
    setPingResult(null);
    try {
      const res = await apiPing(testConfig);
      setPingResult({ ok: true, message: res.message, years: res.years });
      onShowToast(
        'success',
        '연결 테스트 성공',
        `${res.message}${res.years.length > 0 ? ` (연도: ${res.years.join(', ')})` : ''}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '연결 테스트에 실패했습니다.';
      setPingResult({ ok: false, message: msg });
      onShowToast('error', '연결 테스트 실패', msg);
    } finally {
      setTestingPing(false);
    }
  };

  const handleRebuildSummary = () => {
    if (!hasApiConfig(apiConfig)) {
      onShowToast('warning', 'API 연결 필요', '먼저 API URL과 비밀번호를 저장해 주세요.');
      return;
    }
    onRequestConfirm({
      title: '요약 시트를 수동 재구축하시겠습니까?',
      description:
        '구글 시트의 모든 연도별 거래 데이터를 집계하여 Summary_All 및 Meta_Config 시트를 최신 상태로 다시 생성합니다.',
      confirmLabel: '재구축 실행',
      tone: 'primary',
      onConfirm: async () => {
        setRebuilding(true);
        try {
          const res = await apiRebuildSummary(apiConfig);
          await onDataMutated({ reloadYears: true, clearCache: false });
          onShowToast(
            'success',
            '요약 시트 재구축 완료',
            `총 ${res.totalTransactions.toLocaleString('ko-KR')}건 집계 · 요약 행 ${res.summaryRows.toLocaleString('ko-KR')}개 생성`
          );
        } catch (err) {
          onShowToast(
            'error',
            '요약 시트 재구축 실패',
            err instanceof Error ? err.message : '오류가 발생했습니다.'
          );
        } finally {
          setRebuilding(false);
        }
      },
    });
  };

  const handleClearConfig = () => {
    onRequestConfirm({
      title: '연결 정보를 초기화하고 잠금하시겠습니까?',
      description:
        '브라우저에 저장된 사용자 지정 URL과 로그인 토큰이 모두 삭제되며 즉시 잠금 화면으로 이동합니다. 구글 시트의 실제 데이터는 영향을 받지 않습니다.',
      confirmLabel: '초기화 및 잠금',
      tone: 'danger',
      onConfirm: () => {
        clearApiConfig();
        setUrlInput(DEFAULT_GAS_URL);
        setTokenInput('');
        setPingResult(null);
        onConfigCleared();
        onShowToast('info', '연결 정보가 초기화되었습니다.');
      },
    });
  };

  // --- Excel Migration Handlers ---
  const processExcelFile = async (file: File) => {
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      setParseError('.xlsx 또는 .xls 형식의 엑셀 파일만 업로드할 수 있습니다.');
      return;
    }

    setParsingFile(true);
    setParseError('');
    setSelectedFileName(file.name);
    setParsedExcel(null);
    setMigration({
      status: 'idle',
      currentYear: '',
      processedChunks: 0,
      totalChunks: 0,
      processedRows: 0,
      totalRows: 0,
      inserted: 0,
      skipped: 0,
    });

    try {
      const result = await parseNaverLedgerExcel(file);
      setParsedExcel(result);
      onShowToast(
        'success',
        '엑셀 파일 분석 완료',
        `'${result.sheetName}' 시트에서 ${result.totalCount.toLocaleString('ko-KR')}건을 읽었습니다.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : '엑셀 파일 파싱 중 오류가 발생했습니다.';
      setParseError(msg);
      onShowToast('error', '엑셀 파싱 실패', msg);
    } finally {
      setParsingFile(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processExcelFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processExcelFile(file);
    }
  };

  const handleStartMigration = async () => {
    if (!parsedExcel) return;
    if (!hasApiConfig(apiConfig)) {
      onShowToast('warning', 'API 연결 필요', '먼저 상단에서 Apps Script API를 연결하고 저장해 주세요.');
      return;
    }

    const yearsAsc = Object.keys(parsedExcel.rowsByYear).sort((a, b) =>
      a.localeCompare(b)
    );
    let totalChunks = 0;
    for (const yr of yearsAsc) {
      totalChunks += Math.ceil(parsedExcel.rowsByYear[yr].length / CHUNK_SIZE);
    }

    let processedChunks = 0;
    let processedRows = 0;
    let totalInserted = 0;
    let totalSkipped = 0;

    setMigration({
      status: 'uploading',
      currentYear: yearsAsc[0] || '',
      processedChunks: 0,
      totalChunks,
      processedRows: 0,
      totalRows: parsedExcel.totalCount,
      inserted: 0,
      skipped: 0,
    });

    try {
      for (const year of yearsAsc) {
        const rows = parsedExcel.rowsByYear[year];
        for (let offset = 0; offset < rows.length; offset += CHUNK_SIZE) {
          const chunk = rows.slice(offset, offset + CHUNK_SIZE);

          setMigration((prev) => ({
            ...prev,
            status: 'uploading',
            currentYear: year,
          }));

          const res = await apiBatchUpload(apiConfig, year, chunk);
          processedChunks += 1;
          processedRows += chunk.length;
          totalInserted += res.inserted;
          totalSkipped += res.skipped;

          setMigration({
            status: 'uploading',
            currentYear: year,
            processedChunks,
            totalChunks,
            processedRows,
            totalRows: parsedExcel.totalCount,
            inserted: totalInserted,
            skipped: totalSkipped,
          });
        }
      }

      // Automatically rebuild Summary_All & Meta_Config after batch upload
      setMigration((prev) => ({
        ...prev,
        status: 'rebuilding',
        currentYear: '',
      }));

      const rebuildRes = await apiRebuildSummary(apiConfig);

      setMigration({
        status: 'done',
        currentYear: '',
        processedChunks: totalChunks,
        totalChunks,
        processedRows: parsedExcel.totalCount,
        totalRows: parsedExcel.totalCount,
        inserted: totalInserted,
        skipped: totalSkipped,
        rebuildResult: rebuildRes,
      });

      await onDataMutated({ reloadYears: true, clearCache: true });

      onShowToast(
        'success',
        '마이그레이션 및 요약 재구축 완료',
        `신규 ${totalInserted.toLocaleString('ko-KR')}건 추가 · 중복 ${totalSkipped.toLocaleString('ko-KR')}건 스킵`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : '업로드 도중 오류가 발생했습니다.';
      setMigration((prev) => ({
        ...prev,
        status: 'error',
        errorMessage: msg,
      }));
      onShowToast('error', '마이그레이션 중단됨', msg);
    }
  };

  // --- Budget Handlers ---
  const handleAddBudgetCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (budgetRows.some((r) => r.category === trimmed)) {
      onShowToast('info', '이미 목록에 있는 대분류입니다.');
      return;
    }
    setBudgetRows((prev) => [...prev, { category: trimmed, amountStr: '' }]);
    setNewCategoryName('');
  };

  const handleSaveBudgets = async () => {
    if (!hasApiConfig(apiConfig)) {
      onShowToast('warning', 'API 연결 필요', '먼저 API 연결 설정을 저장해 주세요.');
      return;
    }

    const budgets: BudgetItem[] = budgetRows
      .map((row) => ({
        category: row.category.trim(),
        amount: Math.max(0, Math.round(parseNumber(row.amountStr))),
      }))
      .filter((item) => item.category && item.amount > 0);

    setSavingBudgets(true);
    try {
      await apiSaveBudgets(apiConfig, budgets);
      await onDataMutated({ reloadYears: false, clearCache: false });
      onShowToast(
        'success',
        '월별 예산이 저장되었습니다.',
        `${budgets.length}개 대분류 예산이 Meta_Config에 반영되었습니다.`
      );
    } catch (err) {
      onShowToast(
        'error',
        '예산 저장 실패',
        err instanceof Error ? err.message : '예산 저장 중 오류가 발생했습니다.'
      );
    } finally {
      setSavingBudgets(false);
    }
  };

  const totalMonthlyBudget = useMemo(
    () =>
      budgetRows.reduce(
        (acc, row) => acc + Math.max(0, Math.round(parseNumber(row.amountStr))),
        0
      ),
    [budgetRows]
  );

  const migrationPercent =
    migration.status === 'done'
      ? 100
      : migration.status === 'rebuilding'
        ? 95
        : migration.totalRows > 0
          ? Math.min(
              92,
              Math.round((migration.processedRows / migration.totalRows) * 92)
            )
          : 0;

  const isUploading =
    migration.status === 'uploading' || migration.status === 'rebuilding';

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Section 1: API Connection Settings */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              API 연결 설정 (Google Apps Script)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              웹 앱 URL은 브라우저에 보관되며, API 비밀번호는 저장되지 않고 현재 접속 중에만 메모리에 유지됩니다.
            </p>
          </div>
          {hasApiConfig(apiConfig) && (
            <button
              type="button"
              onClick={handleClearConfig}
              className="text-xs font-medium text-red-600 hover:text-red-700 whitespace-nowrap self-start sm:self-center"
            >
              연결 정보 삭제
            </button>
          )}
        </div>

        <form onSubmit={handleSaveApiConfig} className="p-6 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8">
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="gas-url"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-700"
                >
                  <Link2 className="w-3.5 h-3.5 text-slate-400" />
                  Apps Script 웹 앱 URL
                </label>
                {urlInput.trim() !== DEFAULT_GAS_URL && (
                  <button
                    type="button"
                    onClick={() => setUrlInput(DEFAULT_GAS_URL)}
                    className="text-[11px] font-medium text-blue-600 hover:underline whitespace-nowrap"
                  >
                    기본 URL 복원
                  </button>
                )}
              </div>
              <input
                id="gas-url"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={DEFAULT_GAS_URL}
                className="w-full h-10 px-3 text-sm font-mono-num text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div className="lg:col-span-4">
              <label
                htmlFor="gas-token"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1.5"
              >
                <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                API 비밀번호 (token)
              </label>
              <div className="relative">
                <input
                  id="gas-token"
                  name="gas_access_code"
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="API 비밀번호 입력"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-bwignore="true"
                  data-form-type="other"
                  className={`w-full h-10 pl-3 pr-10 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 ${
                    showToken ? '' : 'pin-masked'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-pressed={showToken}
                  aria-label={showToken ? '비밀번호 숨기기' : '비밀번호 보기'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showToken ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {pingResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                pingResult.ok
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : 'bg-red-50/70 border-red-200 text-red-800'
              }`}
            >
              {pingResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-semibold">{pingResult.message}</p>
                {pingResult.ok && pingResult.years && pingResult.years.length > 0 && (
                  <p className="mt-0.5 text-emerald-700 font-mono-num">
                    확인된 연도 시트: {pingResult.years.join(', ')}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={savingConfig}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingConfig ? '저장 및 불러오는 중...' : '연결 설정 저장'}
              </button>

              <button
                type="button"
                onClick={handleTestPing}
                disabled={testingPing}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${testingPing ? 'animate-spin' : ''}`}
                />
                {testingPing ? '연결 확인 중...' : '연결 테스트 (Ping)'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleRebuildSummary}
              disabled={rebuilding || !hasApiConfig(apiConfig)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap disabled:opacity-40"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${rebuilding ? 'animate-spin' : ''}`}
              />
              {rebuilding ? '재구축 중...' : '요약 시트 수동 재구축'}
            </button>
          </div>
        </form>
      </section>

      {/* Section 2: Naver Ledger Excel Migration Wizard */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            네이버 가계부 엑셀(.xlsx) 마이그레이션 마법사
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            엑셀 파일 내 <strong className="font-semibold text-slate-700">'통합_전체'</strong> 시트를 자동으로 탐색하고, 연도별 500건 단위 청크로 나누어 안전하게 구글 시트로 일괄 업로드합니다.
          </p>
        </div>

        <div className="p-6 space-y-5">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isUploading) setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => {
              if (!isUploading) fileInputRef.current?.click();
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !isUploading) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
              isUploading
                ? 'border-slate-200 bg-slate-50 cursor-not-allowed opacity-60'
                : dragActive
                  ? 'border-blue-500 bg-blue-50/50 cursor-pointer'
                  : 'border-slate-200 hover:border-slate-400 hover:bg-slate-50/60 cursor-pointer'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto mb-3">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              {parsingFile
                ? '엑셀 파일 분석 중...'
                : selectedFileName
                  ? selectedFileName
                  : '엑셀(.xlsx) 파일을 여기에 드래그하거나 클릭하여 선택'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              지원 헤더: 구분, 날짜, 사용처, 내역, 금액, 현금, 카드, 통장, 카드분류, 분류, 태그, 낭비
            </p>
          </div>

          {parseError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Parsed Preview */}
          {parsedExcel && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-xs text-slate-500">총 거래 건수</span>
                  <p className="mt-1 text-xl font-bold font-mono-num text-slate-900">
                    {parsedExcel.totalCount.toLocaleString('ko-KR')}건
                  </p>
                  {parsedExcel.skippedInvalidCount > 0 && (
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      빈 행/유효하지 않은 행 {parsedExcel.skippedInvalidCount}건 제외
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-xs text-slate-500">데이터 날짜 범위</span>
                  <p className="mt-1 text-sm font-semibold font-mono-num text-slate-900">
                    {parsedExcel.minDate} ~ {parsedExcel.maxDate}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    시트: {parsedExcel.sheetName}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-xs text-slate-500">분할 연도 수</span>
                  <p className="mt-1 text-xl font-bold font-mono-num text-slate-900">
                    {parsedExcel.yearCounts.length}개 연도
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    500건 단위 청크 순차 전송
                  </p>
                </div>
              </div>

              {/* Year Breakdown */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                  연도별 건수 요약
                </div>
                <div className="divide-y divide-slate-100">
                  {parsedExcel.yearCounts.map((item) => (
                    <div
                      key={item.year}
                      className="px-4 py-2.5 flex items-center justify-between text-xs"
                    >
                      <span className="font-mono-num font-semibold text-slate-800">
                        {item.year}년
                      </span>
                      <div className="flex items-center gap-4 font-mono-num text-slate-600">
                        <span>{item.count.toLocaleString('ko-KR')}건</span>
                        <span className="text-slate-400">
                          ({Math.ceil(item.count / CHUNK_SIZE)}청크)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sample Rows Preview */}
              {parsedExcel.sampleRows.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                    상위 5건 미리보기
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-500">
                          <th className="py-2 px-3">날짜</th>
                          <th className="py-2 px-3">구분</th>
                          <th className="py-2 px-3">분류</th>
                          <th className="py-2 px-3">사용처 / 내역</th>
                          <th className="py-2 px-3 text-right">금액</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedExcel.sampleRows.map((row, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                              {row.날짜}
                            </td>
                            <td
                              className={`py-2 px-3 font-semibold whitespace-nowrap ${
                                row.구분 === '수입' ? 'text-blue-600' : 'text-red-600'
                              }`}
                            >
                              {row.구분}
                            </td>
                            <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                              {row.분류}
                            </td>
                            <td className="py-2 px-3 text-slate-800 truncate max-w-[200px]">
                              {[row.사용처, row.내역].filter(Boolean).join(' · ') || '-'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                              {formatKRW(row.금액)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Migration Progress Area */}
              {migration.status !== 'idle' && (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-slate-900">
                      {migration.status === 'uploading' &&
                        `${migration.currentYear}년 데이터 전송 중 (${migration.processedChunks}/${migration.totalChunks} 청크)`}
                      {migration.status === 'rebuilding' &&
                        'Summary_All 및 Meta_Config 자동 재구축 중...'}
                      {migration.status === 'done' &&
                        '모든 데이터 업로드 및 요약 재구축이 완료되었습니다.'}
                      {migration.status === 'error' &&
                        '업로드 중 오류가 발생했습니다.'}
                    </span>
                    <span className="font-mono-num font-bold text-blue-600">
                      {migrationPercent}%
                    </span>
                  </div>

                  <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        migration.status === 'error'
                          ? 'bg-red-600'
                          : migration.status === 'done'
                            ? 'bg-emerald-600'
                            : 'bg-blue-600'
                      }`}
                      style={{ width: `${migrationPercent}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono-num text-slate-600">
                    <span>
                      처리:{' '}
                      <strong className="text-slate-900">
                        {migration.processedRows.toLocaleString('ko-KR')} /{' '}
                        {migration.totalRows.toLocaleString('ko-KR')}건
                      </strong>
                    </span>
                    <span>
                      누적 추가:{' '}
                      <strong className="text-blue-600">
                        {migration.inserted.toLocaleString('ko-KR')}건
                      </strong>
                    </span>
                    <span>
                      중복 스킵:{' '}
                      <strong className="text-slate-700">
                        {migration.skipped.toLocaleString('ko-KR')}건
                      </strong>
                    </span>
                  </div>

                  {migration.status === 'error' && migration.errorMessage && (
                    <p className="text-xs text-red-600 font-medium">
                      {migration.errorMessage}
                    </p>
                  )}

                  {migration.status === 'done' && migration.rebuildResult && (
                    <p className="text-xs text-emerald-700 font-medium">
                      최종 집계: 총{' '}
                      {migration.rebuildResult.totalTransactions.toLocaleString('ko-KR')}건 ·
                      요약 행 {migration.rebuildResult.summaryRows.toLocaleString('ko-KR')}개
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => {
                    setParsedExcel(null);
                    setSelectedFileName('');
                    setMigration({
                      status: 'idle',
                      currentYear: '',
                      processedChunks: 0,
                      totalChunks: 0,
                      processedRows: 0,
                      totalRows: 0,
                      inserted: 0,
                      skipped: 0,
                    });
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-40"
                >
                  초기화
                </button>
                <button
                  type="button"
                  disabled={isUploading || !hasApiConfig(apiConfig)}
                  onClick={handleStartMigration}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-40"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {isUploading ? '업로드 진행 중...' : '구글 시트로 업로드 시작'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Section 3: Monthly Budget Configuration */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              월별 예산 설정 (대분류 기준)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              대분류별 월 목표 예산을 입력하면 대시보드에서 소진율과 초과 경고를 실시간으로 추적합니다.
            </p>
          </div>
          <div className="text-xs text-slate-600 font-mono-num shrink-0">
            월 총 예산 합계:{' '}
            <strong className="text-sm font-bold text-slate-900">
              {formatKRW(totalMonthlyBudget)}
            </strong>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {/* Add custom category */}
          <div className="flex items-center gap-2 max-w-md">
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddBudgetCategory();
                }
              }}
              placeholder="새 대분류 추가 (예: 식비, 주거/통신)"
              className="flex-1 h-9 px-3 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            <button
              type="button"
              onClick={handleAddBudgetCategory}
              className="inline-flex items-center gap-1 px-3.5 h-9 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              항목 추가
            </button>
          </div>

          {budgetRows.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
              불러온 대분류가 없습니다. 위 입력창에서 대분류를 직접 추가하거나 먼저 거래 데이터를 연동해 주세요.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {budgetRows.map((row, index) => (
                <div
                  key={row.category}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50"
                >
                  <span className="text-sm font-medium text-slate-800 truncate min-w-0 flex-1">
                    {row.category}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="number"
                      min="0"
                      step="10000"
                      inputMode="numeric"
                      aria-label={`${row.category} 월 예산`}
                      value={row.amountStr}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBudgetRows((prev) =>
                          prev.map((item, idx) =>
                            idx === index ? { ...item, amountStr: val } : item
                          )
                        );
                      }}
                      placeholder="0"
                      className="w-32 h-9 px-2.5 text-sm font-mono-num text-right text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                    <span className="text-xs text-slate-500">원</span>
                    <button
                      type="button"
                      onClick={() =>
                        setBudgetRows((prev) =>
                          prev.filter((_, idx) => idx !== index)
                        )
                      }
                      aria-label={`${row.category} 항목 제거`}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleSaveBudgets}
              disabled={savingBudgets || !hasApiConfig(apiConfig)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" />
              {savingBudgets ? '저장 중...' : '월별 예산 저장'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
