import {
  ApiConfig,
  BootstrapResponse,
  BudgetItem,
  LoanInput,
  LoanWithStats,
  MetaRow,
  SummaryRow,
  Template,
  TemplateDraft,
  Transaction,
  TransactionDraft,
} from '../types/ledger';
import {
  normalizeLoanWithStats,
  normalizeMetaRow,
  normalizeSummaryRow,
  normalizeTemplate,
  normalizeTransaction,
} from '../utils/format';
import { clearLedgerCache } from './ledgerCache';

export const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbzdttTQ2kppw17fbYEGakLkBanh5Txwc3x7v7zDLJVFUhOcftMHeSmGANAcb7nb1O4Y_A/exec';

const STORAGE_URL_KEY = 'smart_ledger_gas_url';
const STORAGE_TOKEN_KEY = 'smart_ledger_gas_token';

export function loadGasUrl(): string {
  try {
    const saved = (localStorage.getItem(STORAGE_URL_KEY) || '').trim();
    return saved || DEFAULT_GAS_URL;
  } catch {
    return DEFAULT_GAS_URL;
  }
}

export function saveGasUrl(url: string): void {
  const trimmed = url.trim();
  if (!trimmed || trimmed === DEFAULT_GAS_URL) {
    localStorage.removeItem(STORAGE_URL_KEY);
  } else {
    localStorage.setItem(STORAGE_URL_KEY, trimmed);
  }
}

export function clearAuthTokens(): void {
  try {
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    sessionStorage.removeItem(STORAGE_TOKEN_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function loadApiConfig(): ApiConfig {
  return {
    url: loadGasUrl(),
    token: '',
  };
}

export function saveApiConfig(config: ApiConfig): void {
  saveGasUrl(config.url);
  clearAuthTokens();
}

export function clearApiConfig(): void {
  clearAuthTokens();
  clearLedgerCache();
  try {
    localStorage.removeItem(STORAGE_URL_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function hasApiConfig(config: ApiConfig): boolean {
  return Boolean(config.url.trim() && config.token.trim());
}

function buildGetUrl(baseUrl: string, params: Record<string, string>): string {
  const trimmed = baseUrl.trim();
  const separator = trimmed.includes('?') ? '&' : '?';
  const query = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${trimmed}${separator}${query}`;
}

async function parseGasResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    if (!response.ok) {
      throw new Error(`서버 응답 오류 (HTTP ${response.status})`);
    }
    throw new Error(
      'Apps Script 응답을 JSON으로 파싱할 수 없습니다. 웹 앱 배포 권한("모든 사용자")과 URL을 확인해 주세요.'
    );
  }

  if (json.ok === false) {
    const errMsg =
      String(json.error || json.message || '요청 처리 중 오류가 발생했습니다.');
    throw new Error(errMsg);
  }

  return json as unknown as T;
}

async function gasGet<T>(
  config: ApiConfig,
  params: Record<string, string>
): Promise<T> {
  if (!hasApiConfig(config)) {
    throw new Error('Apps Script 웹 앱 URL과 API 비밀번호를 먼저 설정해 주세요.');
  }

  const url = buildGetUrl(config.url, {
    ...params,
    token: config.token.trim(),
  });

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
    });
  } catch {
    throw new Error(
      '네트워크 연결에 실패했습니다. 웹 앱 URL이 올바른지, 인터넷 연결 상태를 확인해 주세요.'
    );
  }

  return parseGasResponse<T>(response);
}

async function gasPost<T>(
  config: ApiConfig,
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  if (!hasApiConfig(config)) {
    throw new Error('Apps Script 웹 앱 URL과 API 비밀번호를 먼저 설정해 주세요.');
  }

  let response: Response;
  try {
    // CORS bypass for Google Apps Script: MUST use text/plain;charset=utf-8
    response = await fetch(config.url.trim(), {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action,
        token: config.token.trim(),
        ...payload,
      }),
    });
  } catch {
    throw new Error(
      'POST 요청 전송에 실패했습니다. Apps Script 배포 URL과 네트워크 상태를 확인해 주세요.'
    );
  }

  return parseGasResponse<T>(response);
}

// --- GET Endpoints ---

export interface PingResponse {
  ok: boolean;
  message: string;
  years: string[];
}

export async function apiPing(config: ApiConfig): Promise<PingResponse> {
  const res = await gasGet<PingResponse>(config, { action: 'ping' });
  const years = Array.isArray(res.years)
    ? [...res.years].map(String).sort((a, b) => b.localeCompare(a))
    : [];
  return {
    ok: true,
    message: res.message || '구글 시트 API 연결 성공',
    years,
  };
}

export async function apiBootstrap(
  config: ApiConfig,
  year: string,
  month: number | string
): Promise<BootstrapResponse> {
  const paddedMonth = String(month).padStart(2, '0');
  const res = await gasGet<{
    ok: boolean;
    years?: unknown[];
    activeYear?: unknown;
    activeMonth?: unknown;
    monthTransactions?: Record<string, unknown>[];
    summary?: Record<string, unknown>[];
    meta?: Record<string, unknown>[];
    templates?: Record<string, unknown>[];
  }>(config, {
    action: 'bootstrap',
    year: String(year),
    month: paddedMonth,
  });

  const years = Array.isArray(res.years)
    ? [...new Set(res.years.map(String))].sort((a, b) => b.localeCompare(a))
    : [];

  const activeYear = res.activeYear
    ? String(res.activeYear)
    : years[0] || String(year);
  const activeMonth = res.activeMonth
    ? String(res.activeMonth).padStart(2, '0')
    : paddedMonth;

  return {
    ok: true,
    years,
    activeYear,
    activeMonth,
    monthTransactions: Array.isArray(res.monthTransactions)
      ? res.monthTransactions.map((row, idx) => normalizeTransaction(row, idx))
      : [],
    summary: Array.isArray(res.summary)
      ? res.summary.map((row) => normalizeSummaryRow(row))
      : [],
    meta: Array.isArray(res.meta)
      ? res.meta.map((row) => normalizeMetaRow(row))
      : [],
    templates: Array.isArray(res.templates)
      ? res.templates.map((row, idx) => normalizeTemplate(row, idx))
      : [],
  };
}

export async function apiGetYears(config: ApiConfig): Promise<string[]> {
  const res = await gasGet<{ ok: boolean; years?: unknown[] }>(config, {
    action: 'get_years',
  });
  const years = Array.isArray(res.years) ? res.years.map(String) : [];
  return [...new Set(years)].sort((a, b) => b.localeCompare(a));
}

export async function apiGetTransactions(
  config: ApiConfig,
  year: string
): Promise<Transaction[]> {
  const res = await gasGet<{
    ok: boolean;
    year?: string;
    data?: Record<string, unknown>[];
  }>(config, {
    action: 'get_transactions',
    year,
  });
  const rows = Array.isArray(res.data) ? res.data : [];
  return rows.map((row, idx) => normalizeTransaction(row, idx));
}

export async function apiGetSummary(config: ApiConfig): Promise<SummaryRow[]> {
  const res = await gasGet<{
    ok: boolean;
    data?: Record<string, unknown>[];
  }>(config, {
    action: 'get_summary',
  });
  const rows = Array.isArray(res.data) ? res.data : [];
  return rows.map((row) => normalizeSummaryRow(row));
}

export async function apiGetMeta(config: ApiConfig): Promise<MetaRow[]> {
  const res = await gasGet<{
    ok: boolean;
    data?: Record<string, unknown>[];
  }>(config, {
    action: 'get_meta',
  });
  const rows = Array.isArray(res.data) ? res.data : [];
  return rows.map((row) => normalizeMetaRow(row));
}

export async function apiGetLoans(config: ApiConfig): Promise<LoanWithStats[]> {
  const res = await gasGet<{
    ok: boolean;
    data?: Record<string, unknown>[];
  }>(config, {
    action: 'get_loans',
  });
  const rows = Array.isArray(res.data) ? res.data : [];
  return rows.map((row, idx) => normalizeLoanWithStats(row, idx));
}

export async function apiGetTemplates(config: ApiConfig): Promise<Template[]> {
  const res = await gasGet<{
    ok: boolean;
    data?: Record<string, unknown>[];
  }>(config, {
    action: 'get_templates',
  });
  const rows = Array.isArray(res.data) ? res.data : [];
  return rows.map((row, idx) => normalizeTemplate(row, idx));
}

// --- POST Endpoints ---

export interface BatchUploadResponse {
  ok: boolean;
  year: string;
  inserted: number;
  skipped: number;
}

export async function apiBatchUpload(
  config: ApiConfig,
  year: string,
  rows: TransactionDraft[]
): Promise<BatchUploadResponse> {
  const res = await gasPost<BatchUploadResponse>(config, 'batch_upload', {
    year,
    rows,
  });
  return {
    ok: true,
    year: String(res.year ?? year),
    inserted: Number(res.inserted ?? 0),
    skipped: Number(res.skipped ?? 0),
  };
}

export async function apiAddTransaction(
  config: ApiConfig,
  row: TransactionDraft
): Promise<Transaction> {
  const res = await gasPost<{ ok: boolean; data?: Record<string, unknown> }>(
    config,
    'add_transaction',
    { row }
  );
  return normalizeTransaction(res.data || (row as unknown as Record<string, unknown>));
}

export async function apiUpdateTransaction(
  config: ApiConfig,
  oldYear: string,
  row: Transaction
): Promise<Transaction> {
  const res = await gasPost<{ ok: boolean; data?: Record<string, unknown> }>(
    config,
    'update_transaction',
    { oldYear, row }
  );
  return normalizeTransaction(res.data || (row as unknown as Record<string, unknown>));
}

export async function apiDeleteTransaction(
  config: ApiConfig,
  year: string,
  id: string
): Promise<boolean> {
  const res = await gasPost<{ ok: boolean; deleted?: boolean }>(
    config,
    'delete_transaction',
    { year, id }
  );
  return res.deleted !== false;
}

export async function apiSaveBudgets(
  config: ApiConfig,
  budgets: BudgetItem[]
): Promise<boolean> {
  await gasPost<{ ok: boolean }>(config, 'save_budgets', { budgets });
  return true;
}

export interface RebuildSummaryResponse {
  ok: boolean;
  totalTransactions: number;
  summaryRows: number;
  years: string[];
}

export async function apiRebuildSummary(
  config: ApiConfig
): Promise<RebuildSummaryResponse> {
  const res = await gasPost<RebuildSummaryResponse>(config, 'rebuild_summary');
  return {
    ok: true,
    totalTransactions: Number(res.totalTransactions ?? 0),
    summaryRows: Number(res.summaryRows ?? 0),
    years: Array.isArray(res.years)
      ? res.years.map(String).sort((a, b) => b.localeCompare(a))
      : [],
  };
}

export async function apiAddTransactions(
  config: ApiConfig,
  rows: TransactionDraft[]
): Promise<Transaction[]> {
  const res = await gasPost<{
    ok: boolean;
    data?: Record<string, unknown>[];
  }>(config, 'add_transactions', { rows });
  const returned = Array.isArray(res.data)
    ? res.data
    : (rows as unknown as Record<string, unknown>[]);
  return returned.map((item, idx) => normalizeTransaction(item, idx));
}

export async function apiAddLoan(
  config: ApiConfig,
  loan: LoanInput,
  recordIncome: boolean,
  incomeAccount: string
): Promise<LoanWithStats> {
  const res = await gasPost<{ ok: boolean; data?: Record<string, unknown> }>(
    config,
    'add_loan',
    {
      loan,
      recordIncome,
      incomeAccount,
    }
  );
  return normalizeLoanWithStats(
    res.data || (loan as unknown as Record<string, unknown>)
  );
}

export async function apiUpdateLoan(
  config: ApiConfig,
  loan: LoanInput
): Promise<LoanWithStats> {
  const res = await gasPost<{ ok: boolean; data?: Record<string, unknown> }>(
    config,
    'update_loan',
    { loan }
  );
  return normalizeLoanWithStats(
    res.data || (loan as unknown as Record<string, unknown>)
  );
}

export async function apiDeleteLoan(
  config: ApiConfig,
  loanId: string
): Promise<boolean> {
  const res = await gasPost<{ ok: boolean; deleted?: boolean }>(
    config,
    'delete_loan',
    { loan_id: loanId }
  );
  return res.deleted !== false;
}

export async function apiAddTemplate(
  config: ApiConfig,
  template: TemplateDraft
): Promise<Template> {
  const res = await gasPost<{ ok: boolean; data?: Record<string, unknown> }>(
    config,
    'add_template',
    { template }
  );
  return normalizeTemplate(
    res.data || (template as unknown as Record<string, unknown>)
  );
}

export async function apiDeleteTemplate(
  config: ApiConfig,
  templateId: string
): Promise<boolean> {
  const res = await gasPost<{ ok: boolean; deleted?: boolean }>(
    config,
    'delete_template',
    { template_id: templateId }
  );
  return res.deleted !== false;
}
