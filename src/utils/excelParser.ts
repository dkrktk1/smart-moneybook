import * as XLSX from 'xlsx';
import { ParsedExcelResult, TransactionDraft, TransactionType } from '../types/ledger';
import {
  generateDedupKey,
  getYearFromDate,
  normalizeDateString,
  normalizeWasteString,
  parseNumber,
  splitCategory,
} from './format';

const TARGET_SHEET_NAME = '통합_전체';

function parseExcelDateCell(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value) && value > 20000 && value < 80000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  return normalizeDateString(value);
}

function normalizeHeaderMap(rawRow: Record<string, unknown>): Record<string, unknown> {
  const mapped: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(rawRow)) {
    mapped[key.trim().replace(/\s+/g, '')] = val;
  }
  return mapped;
}

export async function parseNaverLedgerExcel(
  file: File,
  overrideSheetName?: string
): Promise<ParsedExcelResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const availableSheets = workbook.SheetNames;

  if (availableSheets.length === 0) {
    throw new Error('엑셀 파일에 시트가 존재하지 않습니다.');
  }

  let selectedSheet = overrideSheetName;
  if (!selectedSheet) {
    const exactMatch = availableSheets.find(
      (name) => name.trim() === TARGET_SHEET_NAME
    );
    if (!exactMatch) {
      throw new Error(
        `'${TARGET_SHEET_NAME}' 시트를 찾을 수 없습니다. (발견된 시트: ${availableSheets.join(', ')})`
      );
    }
    selectedSheet = exactMatch;
  }

  const worksheet = workbook.Sheets[selectedSheet];
  if (!worksheet) {
    throw new Error(`'${selectedSheet}' 시트를 불러올 수 없습니다.`);
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
    raw: true,
  });

  if (rawRows.length === 0) {
    throw new Error(`'${selectedSheet}' 시트에 데이터가 없습니다.`);
  }

  const rowsByYear: Record<string, TransactionDraft[]> = {};
  const yearAmountMap: Record<string, number> = {};
  const sampleRows: TransactionDraft[] = [];

  let totalCount = 0;
  let skippedInvalidCount = 0;
  let minDate = '';
  let maxDate = '';

  for (const rawEntry of rawRows) {
    const row = normalizeHeaderMap(rawEntry);

    const 날짜 = parseExcelDateCell(row['날짜']);
    if (!날짜) {
      skippedInvalidCount += 1;
      continue;
    }

    const rawType = String(row['구분'] ?? '').trim();
    if (!rawType && !row['사용처'] && !row['내역'] && !row['금액']) {
      skippedInvalidCount += 1;
      continue;
    }

    const 구분: TransactionType = rawType.includes('수입') ? '수입' : '지출';
    const 사용처 = String(row['사용처'] ?? '').trim();
    const 내역 = String(row['내역'] ?? '').trim();
    const 현금 = parseNumber(row['현금']);
    const 카드 = parseNumber(row['카드']);
    let 금액 = parseNumber(row['금액']);
    if (금액 === 0 && 구분 === '지출' && (현금 !== 0 || 카드 !== 0)) {
      금액 = 현금 + 카드;
    }

    const 통장 = String(row['통장'] ?? '').trim();
    const 카드분류 = String(row['카드분류'] ?? '').trim();
    const rawCategory = String(row['분류'] ?? '').trim();
    const cat = splitCategory(
      rawCategory,
      String(row['대분류'] ?? ''),
      String(row['소분류'] ?? '')
    );
    const 태그 = String(row['태그'] ?? '').trim();
    const 낭비 = normalizeWasteString(row['낭비']);

    const draft: TransactionDraft = {
      구분,
      날짜,
      사용처,
      내역,
      금액,
      현금,
      카드,
      통장,
      카드분류,
      분류: cat.분류,
      대분류: cat.대분류,
      소분류: cat.소분류,
      태그,
      낭비,
      dedup_key: generateDedupKey({
        날짜,
        구분,
        사용처,
        내역,
        금액,
        현금,
        카드,
        분류: cat.분류,
      }),
    };

    const year = getYearFromDate(날짜);
    if (!rowsByYear[year]) {
      rowsByYear[year] = [];
      yearAmountMap[year] = 0;
    }
    rowsByYear[year].push(draft);
    yearAmountMap[year] += 금액;
    totalCount += 1;

    if (!minDate || 날짜 < minDate) minDate = 날짜;
    if (!maxDate || 날짜 > maxDate) maxDate = 날짜;
    if (sampleRows.length < 5) sampleRows.push(draft);
  }

  if (totalCount === 0) {
    throw new Error(
      `'${selectedSheet}' 시트에서 유효한 날짜 형식의 거래 데이터를 찾지 못했습니다. 헤더(구분, 날짜, 사용처, 내역, 금액 등)를 확인해 주세요.`
    );
  }

  const yearCounts = Object.keys(rowsByYear)
    .sort((a, b) => b.localeCompare(a))
    .map((year) => ({
      year,
      count: rowsByYear[year].length,
      totalAmount: yearAmountMap[year] || 0,
    }));

  return {
    sheetName: selectedSheet,
    availableSheets,
    totalCount,
    skippedInvalidCount,
    minDate,
    maxDate,
    yearCounts,
    rowsByYear,
    sampleRows,
  };
}
