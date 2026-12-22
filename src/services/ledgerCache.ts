import {
  LoanWithStats,
  MetaRow,
  SummaryRow,
  Template,
  Transaction,
} from '../types/ledger';

export const LEDGER_CACHE_KEY = 'moneybook_cache_v1';

export interface LedgerCacheData {
  version: 1;
  url: string;
  updatedAt: number;
  years: string[];
  activeYear: string;
  activeMonth: number;
  transactions: Transaction[];
  isFullYear: boolean;
  summary: SummaryRow[];
  meta: MetaRow[];
  templates: Template[];
  loans: LoanWithStats[];
}

export function loadLedgerCache(expectedUrl: string): LedgerCacheData | null {
  try {
    const raw = localStorage.getItem(LEDGER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LedgerCacheData>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.url !== 'string' ||
      parsed.url.trim() !== expectedUrl.trim()
    ) {
      return null;
    }

    if (
      !Array.isArray(parsed.years) ||
      typeof parsed.activeYear !== 'string' ||
      !Array.isArray(parsed.transactions) ||
      !Array.isArray(parsed.summary) ||
      !Array.isArray(parsed.meta) ||
      !Array.isArray(parsed.templates) ||
      !Array.isArray(parsed.loans)
    ) {
      return null;
    }

    return {
      version: 1,
      url: parsed.url.trim(),
      updatedAt: Number(parsed.updatedAt) || Date.now(),
      years: parsed.years.map(String),
      activeYear: String(parsed.activeYear),
      activeMonth:
        typeof parsed.activeMonth === 'number' &&
        parsed.activeMonth >= 1 &&
        parsed.activeMonth <= 12
          ? parsed.activeMonth
          : new Date().getMonth() + 1,
      transactions: parsed.transactions,
      isFullYear: Boolean(parsed.isFullYear),
      summary: parsed.summary,
      meta: parsed.meta,
      templates: parsed.templates,
      loans: parsed.loans,
    };
  } catch {
    return null;
  }
}

export function saveLedgerCache(data: LedgerCacheData): void {
  try {
    localStorage.setItem(LEDGER_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function clearLedgerCache(): void {
  try {
    localStorage.removeItem(LEDGER_CACHE_KEY);
  } catch {
    // Ignore storage access errors
  }
}
