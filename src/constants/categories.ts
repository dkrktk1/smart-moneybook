import { MetaRow, SummaryRow, Transaction } from '../types/ledger';
import { splitCategory } from '../utils/format';

export const EXPENSE_CATEGORY_GROUPS: Record<string, string[]> = {
  식비: ['주식', '외식', '카페/음료', '간식', '식재료/장보기', '배달', '술/유흥'],
  '주거/통신': [
    '월세/관리비',
    '공과금(전기/가스/수도)',
    '통신비(휴대폰/인터넷)',
    '주거용품',
  ],
  생활용품: ['생필품', '가구/가전', '잡화/기타'],
  '의복/미용': [
    '의류/패션',
    '신발/가방',
    '미용실/헤어',
    '화장품/스킨케어',
    '세탁/수선',
    '목욕/사우나',
  ],
  '건강/문화': [
    '병원/약국',
    '건강보조제',
    '운동/헬스/장비',
    '영화/공연/OTT',
    '도서/취미',
    '여행/숙박',
  ],
  '교통/차량': [
    '대중교통',
    '택시',
    '주유/충전',
    '주차/통행료',
    '차량정비/세차',
    '보험/세금',
  ],
  '교육/육아': ['학원/강의', '교재/도서', '문구/학용품', '자격증/시험', '육아/양육'],
  '경조사/회비': ['경조사비', '모임회비', '선물/기부', '용돈'],
  '금융/보험': ['보험료', '대출원금상환', '대출이자', '수수료', '세금'],
  '카드대금/이체': ['카드대금', '계좌이체', '투자/저축이체'],
  '업무/사업': ['접대/식대', '교통/출장', '소모품', '기타경비'],
  기타: ['미분류', '기타지출'],
};

export const INCOME_CATEGORY_GROUPS: Record<string, string[]> = {
  주수입: ['급여', '상여금/보너스', '사업소득', '수당'],
  부수입: ['아르바이트/외주', '중고거래', '캐시백/포인트', '용돈', '임대소득'],
  금융수입: ['예적금이자', '배당금', '투자수익', '환급금(세금/보험)'],
  '전월이월/기타': ['시작금액', '전월이월', '계좌이체입금', '기타수입'],
};

function flattenCategoryGroups(groups: Record<string, string[]>): string[] {
  const result: string[] = [];
  for (const [major, minors] of Object.entries(groups)) {
    for (const minor of minors) {
      result.push(`${major}>${minor}`);
    }
  }
  return result;
}

export const EXPENSE_CATEGORIES: string[] = flattenCategoryGroups(
  EXPENSE_CATEGORY_GROUPS
);

export const INCOME_CATEGORIES: string[] = flattenCategoryGroups(
  INCOME_CATEGORY_GROUPS
);

export const INCOME_CATEGORY_KEYWORDS: string[] = [
  '수입',
  '급여',
  '상여',
  '보너스',
  '배당',
  '이자',
  '환급',
  '전월이월',
  '시작금액',
  '부수입',
  '주수입',
  '금융수입',
];

export function isIncomeKeywordCategory(category: string): boolean {
  const normalized = String(category || '').trim();
  if (!normalized) return false;
  return INCOME_CATEGORY_KEYWORDS.some((kw) => normalized.includes(kw));
}

export interface CategoryCatalog {
  fullList: string[];
  majors: string[];
  byMajor: Record<string, string[]>;
}

export interface SeparatedCategories {
  expense: CategoryCatalog;
  income: CategoryCatalog;
}

function buildCatalogFromSet(
  rawSet: Set<string>,
  presetOrder: string[]
): CategoryCatalog {
  const fullList = [...rawSet]
    .map((s) => s.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'ko'));

  const majorMap = new Map<string, Set<string>>();

  for (const full of fullList) {
    const { 대분류, 소분류 } = splitCategory(full);
    if (!대분류) continue;
    if (!majorMap.has(대분류)) {
      majorMap.set(대분류, new Set<string>());
    }
    if (소분류) {
      majorMap.get(대분류)!.add(소분류);
    }
  }

  const presetIndex = new Map<string, number>(
    presetOrder.map((m, idx) => [m, idx])
  );

  const majors = [...majorMap.keys()].sort((a, b) => {
    const ia = presetIndex.has(a) ? presetIndex.get(a)! : Number.MAX_SAFE_INTEGER;
    const ib = presetIndex.has(b) ? presetIndex.get(b)! : Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    return a.localeCompare(b, 'ko');
  });

  const byMajor: Record<string, string[]> = {};
  for (const major of majors) {
    byMajor[major] = [...(majorMap.get(major) || [])].sort((a, b) =>
      a.localeCompare(b, 'ko')
    );
  }

  return { fullList, majors, byMajor };
}

/**
 * Merges built-in expense/income presets with actual transactions and Meta_Config rows.
 * - Transactions classify their `분류` directly by `tx.구분`.
 * - Meta_Config `유형: "분류"` rows not present in transactions are classified via INCOME_CATEGORY_KEYWORDS.
 */
export function buildSeparatedCategories(
  transactions: Transaction[],
  metaRows: MetaRow[],
  summaryRows: SummaryRow[] = []
): SeparatedCategories {
  const expenseSet = new Set<string>(EXPENSE_CATEGORIES);
  const incomeSet = new Set<string>(INCOME_CATEGORIES);
  const seenInTransactions = new Set<string>();

  for (const tx of transactions) {
    const cat = splitCategory(tx.분류, tx.대분류, tx.소분류);
    if (!cat.분류) continue;
    seenInTransactions.add(cat.분류);
    if (tx.구분 === '수입') {
      incomeSet.add(cat.분류);
    } else {
      expenseSet.add(cat.분류);
    }
  }

  for (const row of metaRows) {
    if (row.유형 !== '분류' || !row.값) continue;
    const cat = splitCategory(row.값);
    if (!cat.분류) continue;
    if (seenInTransactions.has(cat.분류)) continue;

    if (isIncomeKeywordCategory(cat.분류)) {
      incomeSet.add(cat.분류);
    } else {
      expenseSet.add(cat.분류);
    }
  }

  // Ensure major categories observed in Summary_All are also represented if missing
  for (const s of summaryRows) {
    const major = String(s.대분류 || '').trim();
    if (!major) continue;
    if (s.구분 === '수입') {
      const hasMajor = [...incomeSet].some(
        (c) => splitCategory(c).대분류 === major
      );
      if (!hasMajor) incomeSet.add(major);
    } else {
      const hasMajor = [...expenseSet].some(
        (c) => splitCategory(c).대분류 === major
      );
      if (!hasMajor) expenseSet.add(major);
    }
  }

  return {
    expense: buildCatalogFromSet(
      expenseSet,
      Object.keys(EXPENSE_CATEGORY_GROUPS)
    ),
    income: buildCatalogFromSet(incomeSet, Object.keys(INCOME_CATEGORY_GROUPS)),
  };
}
