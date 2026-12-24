import { MetaRow, SummaryRow, Transaction } from '../types/ledger';
import { splitCategory } from '../utils/format';

export const EXPENSE_CATEGORY_GROUPS: Record<string, string[]> = {
  식비: ['주식', '간식', '외식', '커피/음료', '술/유흥', '부식', '배달', '기타'],
  '주거/통신': ['월세', '관리비', '공과금', '이동통신', '인터넷', '보증금', '기타'],
  생활용품: ['가구/가전', '주방/욕실', '잡화소모', '자동차 용품', '학용품', '시계', '기타'],
  '의복/미용': [
    '의류비',
    '신발',
    '패션잡화',
    '헤어/뷰티',
    '화장품',
    '세탁수선비',
    '목욕탕',
    '기타',
  ],
  '건강/문화': [
    '병원비',
    '약, 보충제',
    '운동/레저',
    '문화생활',
    '여행',
    '골프',
    '수영',
    '자전거',
    '철인3종',
    '배드민턴',
    '스키, 보드',
    '용품',
    '기타',
  ],
  '교통/차량': [
    '대중교통비',
    '택시비',
    '주유비',
    '주차비',
    '정비/세차',
    '자동차보험/세금',
    '기차',
    '항공',
    '킥보드',
    '대리비',
    '범칙금',
    '기타',
  ],
  '교육/육아': ['학원/강의', '도서/책', '유료구독', '시험', '육아용품', '우편', '기타'],
  '경조사/회비': ['경조사비', '모임회비', '계', '선물', '기부금', '기타'],
  '금융/보험': ['보험료', '대출원금상환', '대출이자', '수수료', '세금', '기타'],
  카드대금: ['카드대금'],
  '이체/대체': [
    '주택청약',
    '매리츠화재',
    '삼성생명',
    '동양생명',
    '[MG]생명보험',
    '신한 펀드',
  ],
  '용돈/기타': ['용돈', '기타'],
};

export const INCOME_CATEGORY_GROUPS: Record<string, string[]> = {
  주수입: ['급여', '상여', '사업소득', '시간강사', '기타'],
  부수입: [
    '알바',
    '이자/배당금',
    '실비보험',
    '실업급여',
    '유튜브',
    '선물옵션',
    '소대장 보상비',
    '기타',
  ],
  전월이월: ['시작금액'],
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
  if (EXPENSE_CATEGORIES.includes(normalized) || normalized.includes('대출')) {
    return false;
  }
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
