import { LoanWithStats, RepaymentMethod } from '../types/ledger';

export function getDaysUntilDate(dateISO: string): number | null {
  if (!dateISO || !/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return null;
  const [y, m, d] = dateISO.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function getRemainingMonths(maturityDateISO: string): number {
  if (!maturityDateISO || !/^\d{4}-\d{2}-\d{2}$/.test(maturityDateISO)) return 12;
  const [y, m, d] = maturityDateISO.split('-').map(Number);
  const now = new Date();
  const yearDiff = y - now.getFullYear();
  const monthDiff = m - (now.getMonth() + 1);
  const dayAdjust = d >= now.getDate() ? 0 : -1;
  const total = yearDiff * 12 + monthDiff + (dayAdjust < 0 ? 0 : 1);
  return Math.max(1, total);
}

export function estimateMonthlyPayment(loan: LoanWithStats): number {
  if (loan.상태 === '완납' || loan.현재잔액 <= 0) return 0;

  const principal = loan.현재잔액;
  const r = Math.max(0, loan.연이자율) / 100 / 12;
  const n = Math.max(1, getRemainingMonths(loan.만기일자));

  switch (loan.상환방식) {
    case '원리금균등': {
      if (r === 0) return Math.round(principal / n);
      const factor = Math.pow(1 + r, n);
      return Math.round((principal * (r * factor)) / (factor - 1));
    }
    case '원금균등': {
      return Math.round(principal / n + principal * r);
    }
    case '만기일시':
    case '자유상환':
    default: {
      return Math.round(principal * r);
    }
  }
}

export interface EarlyRepaymentSimulationInput {
  balance: number;
  annualRate: number;
  remainingMonths: number;
  method: RepaymentMethod;
  extraMonthly: number;
  lumpSum: number;
  earlyFeeRate: number;
}

export interface EarlyRepaymentSimulationResult {
  baseMonths: number;
  newMonths: number;
  savedMonths: number;
  baseTotalInterest: number;
  newTotalInterest: number;
  savedInterest: number;
  earlyRepaymentFee: number;
  netSavings: number;
  baseFirstMonthPayment: number;
  newFirstMonthPayment: number;
}

function runAmortizationSchedule(
  initialBalance: number,
  annualRate: number,
  months: number,
  method: RepaymentMethod,
  extraMonthly: number
): { monthsTaken: number; totalInterest: number; firstPayment: number } {
  const safeBalance = Math.max(0, initialBalance);
  const safeMonths = Math.max(1, Math.min(600, Math.round(months)));
  if (safeBalance <= 0) {
    return { monthsTaken: 0, totalInterest: 0, firstPayment: 0 };
  }

  const r = Math.max(0, annualRate) / 100 / 12;
  const safeExtra = Math.max(0, extraMonthly);

  let balance = safeBalance;
  let totalInterest = 0;
  let monthsTaken = 0;
  let firstPayment = 0;

  // Baseline fixed payment components based on initialBalance and schedule months
  let fixedAnnuityPayment = 0;
  if (method === '원리금균등') {
    if (r === 0) {
      fixedAnnuityPayment = safeBalance / safeMonths;
    } else {
      const factor = Math.pow(1 + r, safeMonths);
      fixedAnnuityPayment = (safeBalance * (r * factor)) / (factor - 1);
    }
  }
  const fixedPrincipalPart =
    method === '원금균등' ? safeBalance / safeMonths : 0;

  for (let m = 1; m <= 600 && balance > 0.5; m++) {
    const interest = balance * r;
    let principalPay = 0;

    if (method === '원리금균등') {
      principalPay = Math.max(0, fixedAnnuityPayment - interest) + safeExtra;
    } else if (method === '원금균등') {
      principalPay = fixedPrincipalPart + safeExtra;
    } else {
      // 만기일시 or 자유상환: interest monthly + extraMonthly principal, remainder at maturity
      if (m >= safeMonths) {
        principalPay = balance;
      } else {
        principalPay = safeExtra;
      }
    }

    if (principalPay > balance) {
      principalPay = balance;
    }

    const totalPayThisMonth = interest + principalPay;
    if (m === 1) {
      firstPayment = Math.round(totalPayThisMonth);
    }

    totalInterest += interest;
    balance -= principalPay;
    monthsTaken = m;
  }

  return {
    monthsTaken,
    totalInterest: Math.round(totalInterest),
    firstPayment,
  };
}

export function simulateEarlyRepayment(
  input: EarlyRepaymentSimulationInput
): EarlyRepaymentSimulationResult {
  const balance = Math.max(0, input.balance);
  const lumpSum = Math.min(balance, Math.max(0, input.lumpSum));
  const extraMonthly = Math.max(0, input.extraMonthly);
  const remainingMonths = Math.max(1, Math.round(input.remainingMonths));
  const earlyFeeRate = Math.max(0, input.earlyFeeRate);

  const base = runAmortizationSchedule(
    balance,
    input.annualRate,
    remainingMonths,
    input.method,
    0
  );

  const balanceAfterLumpSum = Math.max(0, balance - lumpSum);
  const accelerated = runAmortizationSchedule(
    balanceAfterLumpSum,
    input.annualRate,
    remainingMonths,
    input.method,
    extraMonthly
  );

  const savedMonths = Math.max(0, base.monthsTaken - accelerated.monthsTaken);
  const savedInterest = Math.max(
    0,
    base.totalInterest - accelerated.totalInterest
  );

  // Estimate early repayment fee on lump sum + extra principal paid early
  const extraPrincipalTotal =
    lumpSum + Math.min(balanceAfterLumpSum, extraMonthly * accelerated.monthsTaken);
  const earlyRepaymentFee = Math.round(
    extraPrincipalTotal * (earlyFeeRate / 100)
  );
  const netSavings = savedInterest - earlyRepaymentFee;

  return {
    baseMonths: base.monthsTaken,
    newMonths: accelerated.monthsTaken,
    savedMonths,
    baseTotalInterest: base.totalInterest,
    newTotalInterest: accelerated.totalInterest,
    savedInterest,
    earlyRepaymentFee,
    netSavings,
    baseFirstMonthPayment: base.firstPayment,
    newFirstMonthPayment: accelerated.firstPayment,
  };
}
