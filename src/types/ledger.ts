export type TransactionType = '지출' | '수입';

export interface Transaction {
  id: string;
  구분: TransactionType;
  날짜: string; // YYYY-MM-DD
  사용처: string;
  내역: string;
  금액: number;
  현금: number;
  카드: number;
  통장: string;
  카드분류: string;
  분류: string; // 대분류>소분류
  대분류: string;
  소분류: string;
  태그: string;
  낭비: string; // "Y" | "O" | "" (boolean inputs normalized)
  dedup_key: string;
}

export interface TransactionDraft {
  id?: string;
  구분: TransactionType;
  날짜: string;
  사용처: string;
  내역: string;
  금액: number;
  현금: number;
  카드: number;
  통장: string;
  카드분류: string;
  분류: string;
  대분류: string;
  소분류: string;
  태그: string;
  낭비: string;
  dedup_key?: string;
}

export interface SummaryRow {
  연도: string;
  연월: string; // YYYY-MM
  구분: TransactionType;
  대분류: string;
  합계금액: number;
  현금합계: number;
  카드합계: number;
  낭비금액: number;
  건수: number;
}

export type MetaType = '분류' | '통장' | '카드분류' | '예산';

export interface MetaRow {
  유형: MetaType | string;
  값: string;
  비고: string;
}

export interface BudgetItem {
  category: string;
  amount: number;
}

export interface ApiConfig {
  url: string;
  token: string;
}

export type TabId = 'dashboard' | 'transactions' | 'calendar' | 'settings';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
}

export interface ConfirmModalState {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void | Promise<void>;
}

export interface ParsedExcelResult {
  sheetName: string;
  availableSheets: string[];
  totalCount: number;
  skippedInvalidCount: number;
  minDate: string;
  maxDate: string;
  yearCounts: Array<{ year: string; count: number; totalAmount: number }>;
  rowsByYear: Record<string, TransactionDraft[]>;
  sampleRows: TransactionDraft[];
}
