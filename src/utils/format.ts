import {
  LoanStatus,
  LoanWithStats,
  MetaRow,
  RepaymentMethod,
  SummaryRow,
  Template,
  Transaction,
  TransactionDraft,
  TransactionType,
} from '../types/ledger';

export function formatKRW(amount: number, showSign = false): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = Math.abs(safe).toLocaleString('ko-KR');
  if (safe < 0) return `-${formatted}원`;
  if (showSign && safe > 0) return `+${formatted}원`;
  return `${formatted}원`;
}

export function formatCompactNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  if (abs >= 100_000_000) {
    return `${sign}${(abs / 100_000_000).toFixed(1).replace(/\.0$/, '')}억`;
  }
  if (abs >= 10_000) {
    return `${sign}${Math.round(abs / 10_000).toLocaleString('ko-KR')}만`;
  }
  return `${sign}${abs.toLocaleString('ko-KR')}`;
}

export function formatPlainNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return safe.toLocaleString('ko-KR');
}

export function parseNumber(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/[,\s원₩]/g, '').trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function isWasteValue(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  if (typeof value === 'string') {
    const trimmed = value.trim().toUpperCase();
    return (
      trimmed === 'Y' ||
      trimmed === 'O' ||
      trimmed === 'TRUE' ||
      trimmed === '1' ||
      trimmed === '낭비' ||
      trimmed === 'YES' ||
      trimmed === '✓' ||
      trimmed === '✔'
    );
  }
  return false;
}

export function normalizeWasteString(value: unknown): string {
  if (!isWasteValue(value)) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === 'O' || trimmed === 'o' || trimmed === '낭비') return trimmed;
  }
  return 'Y';
}

export function splitCategory(rawCategory: string, rawMajor?: string, rawMinor?: string): {
  분류: string;
  대분류: string;
  소분류: string;
} {
  const cleanCat = String(rawCategory || '').trim();
  const cleanMajor = String(rawMajor || '').trim();
  const cleanMinor = String(rawMinor || '').trim();

  if (cleanCat) {
    const parts = cleanCat.split('>').map((s) => s.trim());
    const major = cleanMajor || parts[0] || '미분류';
    const minor = cleanMinor || parts.slice(1).join('>') || '';
    const full = minor ? `${major}>${minor}` : major;
    return { 분류: full, 대분류: major, 소분류: minor };
  }

  if (cleanMajor) {
    const full = cleanMinor ? `${cleanMajor}>${cleanMinor}` : cleanMajor;
    return { 분류: full, 대분류: cleanMajor, 소분류: cleanMinor };
  }

  return { 분류: '미분류', 대분류: '미분류', 소분류: '' };
}

export function normalizeDateString(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  const str = String(raw).trim();
  if (!str) return '';

  // Already YYYY-MM-DD
  const exactIso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (exactIso) {
    return `${exactIso[1]}-${exactIso[2].padStart(2, '0')}-${exactIso[3].padStart(2, '0')}`;
  }

  // ISO timestamp e.g. 2026-03-14T15:00:00.000Z
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const dt = new Date(str);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return str.slice(0, 10);
  }

  // YYYY.MM.DD or YYYY/MM/DD or YYYY. M. D
  const separated = str.match(/^(\d{4})[./\s-]+(\d{1,2})[./\s-]+(\d{1,2})/);
  if (separated) {
    return `${separated[1]}-${separated[2].padStart(2, '0')}-${separated[3].padStart(2, '0')}`;
  }

  // YYYYMMDD
  const compact = str.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) {
    return `${compact[1]}-${compact[2]}-${compact[3]}`;
  }

  return '';
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYearFromDate(dateStr: string): string {
  const match = String(dateStr || '').match(/^(\d{4})/);
  return match ? match[1] : String(new Date().getFullYear());
}

export function getMonthFromDate(dateStr: string): number {
  const match = String(dateStr || '').match(/^\d{4}-(\d{2})/);
  return match ? Number(match[1]) : 1;
}

export function generateDedupKey(row: Pick<TransactionDraft, '날짜' | '구분' | '사용처' | '내역' | '금액' | '현금' | '카드' | '분류'>): string {
  return [
    row.날짜,
    row.구분,
    String(row.사용처 || '').trim(),
    String(row.내역 || '').trim(),
    Math.round(row.금액 || 0),
    Math.round(row.현금 || 0),
    Math.round(row.카드 || 0),
    String(row.분류 || '').trim(),
  ].join('|');
}

export function normalizeTransaction(raw: Record<string, unknown>, fallbackIndex = 0): Transaction {
  const rawType = String(raw['구분'] ?? '지출').trim();
  const 구분: TransactionType = rawType === '수입' ? '수입' : '지출';
  const 날짜 = normalizeDateString(raw['날짜']);
  const 현금 = parseNumber(raw['현금']);
  const 카드 = parseNumber(raw['카드']);
  let 금액 = parseNumber(raw['금액']);
  if (금액 === 0 && 구분 === '지출' && (현금 !== 0 || 카드 !== 0)) {
    금액 = 현금 + 카드;
  }

  const catInfo = splitCategory(
    String(raw['분류'] ?? ''),
    String(raw['대분류'] ?? ''),
    String(raw['소분류'] ?? '')
  );

  const 사용처 = String(raw['사용처'] ?? '').trim();
  const 내역 = String(raw['내역'] ?? '').trim();
  const 통장 = String(raw['통장'] ?? '').trim();
  const 카드분류 = String(raw['카드분류'] ?? '').trim();
  const 태그 = String(raw['태그'] ?? '').trim();
  const 낭비 = normalizeWasteString(raw['낭비']);
  const dedup_key =
    String(raw['dedup_key'] ?? '').trim() ||
    generateDedupKey({
      날짜,
      구분,
      사용처,
      내역,
      금액,
      현금,
      카드,
      분류: catInfo.분류,
    });

  const id = String(raw['id'] ?? '').trim() || `row_${날짜}_${fallbackIndex}`;
  const loan_id = String(raw['loan_id'] ?? '').trim();

  return {
    id,
    구분,
    날짜,
    사용처,
    내역,
    금액,
    현금,
    카드,
    통장,
    카드분류,
    분류: catInfo.분류,
    대분류: catInfo.대분류,
    소분류: catInfo.소분류,
    태그,
    낭비,
    dedup_key,
    ...(loan_id ? { loan_id } : {}),
  };
}

export function normalizeSummaryRow(raw: Record<string, unknown>): SummaryRow {
  const 연월 = String(raw['연월'] ?? '').trim();
  const 연도 = String(raw['연도'] ?? '').trim() || (연월 ? 연월.slice(0, 4) : '');
  const rawType = String(raw['구분'] ?? '지출').trim();
  const 구분: TransactionType = rawType === '수입' ? '수입' : '지출';
  return {
    연도,
    연월,
    구분,
    대분류: String(raw['대분류'] ?? '미분류').trim() || '미분류',
    합계금액: parseNumber(raw['합계금액']),
    현금합계: parseNumber(raw['현금합계']),
    카드합계: parseNumber(raw['카드합계']),
    낭비금액: parseNumber(raw['낭비금액']),
    건수: parseNumber(raw['건수']),
  };
}

export function normalizeMetaRow(raw: Record<string, unknown>): MetaRow {
  return {
    유형: String(raw['유형'] ?? '').trim(),
    값: String(raw['값'] ?? '').trim(),
    비고: String(raw['비고'] ?? '').trim(),
  };
}

const VALID_REPAYMENT_METHODS: RepaymentMethod[] = [
  '원리금균등',
  '원금균등',
  '만기일시',
  '자유상환',
];

export function normalizeLoanWithStats(
  raw: Record<string, unknown>,
  fallbackIndex = 0
): LoanWithStats {
  const rawStatus = String(raw['상태'] ?? '상환중').trim();
  const 상태: LoanStatus = rawStatus === '완납' ? '완납' : '상환중';

  const rawMethod = String(raw['상환방식'] ?? '원리금균등').trim() as RepaymentMethod;
  const 상환방식: RepaymentMethod = VALID_REPAYMENT_METHODS.includes(rawMethod)
    ? rawMethod
    : '원리금균등';

  const 최초원금 = parseNumber(raw['최초원금']);
  const 상환원금합계 = parseNumber(raw['상환원금합계']);
  const 납부이자합계 = parseNumber(raw['납부이자합계']);
  const 현재잔액 =
    raw['현재잔액'] !== undefined && raw['현재잔액'] !== ''
      ? Math.max(0, parseNumber(raw['현재잔액']))
      : Math.max(0, 최초원금 - 상환원금합계);

  const 상환율 =
    raw['상환율'] !== undefined && raw['상환율'] !== ''
      ? parseNumber(raw['상환율'])
      : 최초원금 > 0
        ? Math.min(100, Math.round((상환원금합계 / 최초원금) * 1000) / 10)
        : 0;

  const rawLinked = Array.isArray(raw['연동거래목록'])
    ? (raw['연동거래목록'] as Record<string, unknown>[])
    : [];

  return {
    loan_id: String(raw['loan_id'] ?? '').trim() || `loan_${fallbackIndex}`,
    대출명목: String(raw['대출명목'] ?? '').trim() || '이름 없는 대출',
    대출장소: String(raw['대출장소'] ?? '').trim(),
    상태,
    최초원금,
    연이자율: parseNumber(raw['연이자율']),
    대출일자: normalizeDateString(raw['대출일자']),
    만기일자: normalizeDateString(raw['만기일자']),
    월상환일: Math.min(31, Math.max(1, Math.round(parseNumber(raw['월상환일']) || 1))),
    상환방식,
    중도상환수수료율: parseNumber(raw['중도상환수수료율']),
    메모: String(raw['메모'] ?? '').trim(),
    상환원금합계,
    납부이자합계,
    현재잔액,
    상환율,
    이번달납부완료: Boolean(raw['이번달납부완료']),
    연동거래목록: rawLinked.map((tx, idx) => normalizeTransaction(tx, idx)),
  };
}

export function normalizeTemplate(
  raw: Record<string, unknown>,
  fallbackIndex = 0
): Template {
  const rawType = String(raw['구분'] ?? '지출').trim();
  const 구분: TransactionType = rawType === '수입' ? '수입' : '지출';
  const 현금 = parseNumber(raw['현금']);
  const 카드 = parseNumber(raw['카드']);
  let 금액 = parseNumber(raw['금액']);
  if (금액 === 0 && 구분 === '지출' && (현금 !== 0 || 카드 !== 0)) {
    금액 = 현금 + 카드;
  }
  const loan_id = String(raw['loan_id'] ?? '').trim();

  return {
    template_id:
      String(raw['template_id'] ?? '').trim() || `tpl_${fallbackIndex}`,
    템플릿명:
      String(raw['템플릿명'] ?? '').trim() ||
      String(raw['내역'] ?? '').trim() ||
      String(raw['사용처'] ?? '').trim() ||
      '저장된 템플릿',
    구분,
    사용처: String(raw['사용처'] ?? '').trim(),
    내역: String(raw['내역'] ?? '').trim(),
    금액,
    현금,
    카드,
    통장: String(raw['통장'] ?? '').trim(),
    카드분류: String(raw['카드분류'] ?? '').trim(),
    분류: String(raw['분류'] ?? '').trim(),
    태그: String(raw['태그'] ?? '').trim(),
    낭비: normalizeWasteString(raw['낭비']),
    ...(loan_id ? { loan_id } : {}),
  };
}
