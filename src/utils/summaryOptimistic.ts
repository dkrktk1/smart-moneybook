import { SummaryRow, Transaction } from '../types/ledger';
import { getYearFromDate, isWasteValue } from './format';

export function generateClientUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getSummaryBucketKey(
  year: string,
  yearMonth: string,
  type: string,
  major: string
): string {
  return `${year}|${yearMonth}|${type}|${major}`;
}

/**
 * Incrementally applies added/removed transactions to SummaryRow[] for instant Optimistic UI
 * and exact concurrency-safe rollback on error.
 */
export function applyTransactionsDeltaToSummary(
  summaryRows: SummaryRow[],
  added: Transaction[],
  removed: Transaction[]
): SummaryRow[] {
  if (added.length === 0 && removed.length === 0) return summaryRows;

  const map = new Map<string, SummaryRow>();
  for (const row of summaryRows) {
    const yr = row.연도 || (row.연월 ? row.연월.slice(0, 4) : '');
    const ym = row.연월 || (yr ? `${yr}-01` : '');
    const major = row.대분류 || '미분류';
    const key = getSummaryBucketKey(yr, ym, row.구분, major);
    const existing = map.get(key);
    if (existing) {
      existing.합계금액 += row.합계금액;
      existing.현금합계 += row.현금합계;
      existing.카드합계 += row.카드합계;
      existing.낭비금액 += row.낭비금액;
      existing.건수 += row.건수;
    } else {
      map.set(key, {
        ...row,
        연도: yr,
        연월: ym,
        대분류: major,
      });
    }
  }

  const applyOne = (tx: Transaction, sign: 1 | -1) => {
    const yr = getYearFromDate(tx.날짜);
    const ym = /^\d{4}-\d{2}/.test(tx.날짜) ? tx.날짜.slice(0, 7) : `${yr}-01`;
    const major = tx.대분류 || '미분류';
    const key = getSummaryBucketKey(yr, ym, tx.구분, major);
    const wasteDelta =
      tx.구분 === '지출' && isWasteValue(tx.낭비) ? tx.금액 : 0;

    let entry = map.get(key);
    if (!entry) {
      if (sign === -1) return;
      entry = {
        연도: yr,
        연월: ym,
        구분: tx.구분,
        대분류: major,
        합계금액: 0,
        현금합계: 0,
        카드합계: 0,
        낭비금액: 0,
        건수: 0,
      };
      map.set(key, entry);
    }

    entry.합계금액 = Math.max(0, entry.합계금액 + sign * tx.금액);
    entry.현금합계 = Math.max(0, entry.현금합계 + sign * tx.현금);
    entry.카드합계 = Math.max(0, entry.카드합계 + sign * tx.카드);
    entry.낭비금액 = Math.max(0, entry.낭비금액 + sign * wasteDelta);
    entry.건수 = Math.max(0, entry.건수 + sign);
  };

  for (const tx of removed) applyOne(tx, -1);
  for (const tx of added) applyOne(tx, 1);

  return [...map.values()].filter((row) => row.건수 > 0 || row.합계금액 > 0);
}

/**
 * Merges server-fetched transactions for a given year with any still-in-flight optimistic mutations
 * so background loads never clobber concurrent user edits.
 */
export function mergeFetchedTransactionsWithPending(
  year: string,
  fetched: Transaction[],
  pendingAdded: Map<string, Transaction>,
  pendingUpdated: Map<string, Transaction>,
  pendingDeletedIds: Set<string>
): Transaction[] {
  const result: Transaction[] = [];
  const seenIds = new Set<string>();

  for (const row of fetched) {
    if (pendingDeletedIds.has(row.id)) continue;
    const updated = pendingUpdated.get(row.id);
    if (updated) {
      if (getYearFromDate(updated.날짜) === year) {
        result.push(updated);
        seenIds.add(updated.id);
      }
      continue;
    }
    result.push(row);
    seenIds.add(row.id);
  }

  for (const tx of pendingUpdated.values()) {
    if (
      getYearFromDate(tx.날짜) === year &&
      !seenIds.has(tx.id) &&
      !pendingDeletedIds.has(tx.id)
    ) {
      result.unshift(tx);
      seenIds.add(tx.id);
    }
  }

  for (const tx of pendingAdded.values()) {
    if (
      getYearFromDate(tx.날짜) === year &&
      !seenIds.has(tx.id) &&
      !pendingDeletedIds.has(tx.id)
    ) {
      result.unshift(tx);
      seenIds.add(tx.id);
    }
  }

  return result;
}
