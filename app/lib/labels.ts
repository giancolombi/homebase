// One place that turns machine codes into words people read. Banks send
// categories and account types as codes (FOOD_AND_DRINK, "money market");
// nothing code-shaped should reach the screen.

const CATEGORY_LABELS: Record<string, string> = {
  INCOME: "Income",
  TRANSFER_IN: "Transfers in",
  TRANSFER_OUT: "Transfers out",
  LOAN_PAYMENTS: "Loan payments",
  BANK_FEES: "Bank fees",
  ENTERTAINMENT: "Entertainment",
  FOOD_AND_DRINK: "Food and drink",
  GENERAL_MERCHANDISE: "Shopping",
  HOME_IMPROVEMENT: "Home improvement",
  MEDICAL: "Medical",
  PERSONAL_CARE: "Personal care",
  GENERAL_SERVICES: "Services",
  GOVERNMENT_AND_NON_PROFIT: "Government and charity",
  TRANSPORTATION: "Transport",
  TRAVEL: "Travel",
  RENT_AND_UTILITIES: "Rent and utilities",
  UNCATEGORIZED: "Uncategorized",
};

const ACCOUNT_SUBTYPE_LABELS: Record<string, string> = {
  checking: "Checking",
  savings: "Savings",
  hsa: "Health savings account",
  cd: "Certificate of deposit",
  "money market": "Money market",
  paypal: "PayPal",
  prepaid: "Prepaid card",
  "cash management": "Cash management",
  "credit card": "Credit card",
  "401k": "401(k)",
  "403b": "403(b)",
  "457b": "457(b)",
  "529": "529 education plan",
  ira: "IRA",
  roth: "Roth IRA",
  "roth 401k": "Roth 401(k)",
  "sep ira": "SEP IRA",
  "simple ira": "SIMPLE IRA",
  brokerage: "Brokerage",
  "mutual fund": "Mutual fund",
  mortgage: "Mortgage",
  auto: "Car loan",
  student: "Student loan",
  "home equity": "Home equity loan",
  "line of credit": "Line of credit",
};

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  depository: "Bank account",
  credit: "Credit card",
  loan: "Loan",
  investment: "Investment",
  other: "Other",
};

/** "FOOD_AND_DRINK" → "Food and drink"; already-readable text is kept. */
export function humanize(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  if (!text) return "Uncategorized";
  // Anything with a lowercase letter and no underscore was written by a
  // person (or already mapped) — leave it alone.
  if (/[a-z]/.test(text) && !text.includes("_")) return text;
  const words = text
    .replace(/[_\s]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A spending category as people would say it. */
export function categoryLabel(raw: string | null | undefined): string {
  const key = (raw ?? "").trim().toUpperCase().replace(/\s+/g, "_");
  return CATEGORY_LABELS[key] ?? humanize(raw);
}

/** A bank's account type and subtype as people would say it. */
export function accountTypeLabel(
  type: string | null | undefined,
  subtype: string | null | undefined,
): string {
  const sub = (subtype ?? "").trim().toLowerCase();
  if (sub) return ACCOUNT_SUBTYPE_LABELS[sub] ?? humanize(sub);
  const kind = (type ?? "").trim().toLowerCase();
  if (kind) return ACCOUNT_TYPE_LABELS[kind] ?? humanize(kind);
  return "Account";
}

const WHOLE_DOLLARS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** "$1,234" or "-$1,234" — whole dollars, sign before the symbol. */
export function money(value: number): string {
  const rounded = Math.round(value);
  return WHOLE_DOLLARS.format(Object.is(rounded, -0) ? 0 : rounded);
}

const DOLLARS_AND_CENTS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$1,234.50" — to the cent, for single transactions. */
export function moneyExact(value: number): string {
  return DOLLARS_AND_CENTS.format(value);
}

/** "+$1,234" / "-$1,234" for changes. */
export function signedMoney(value: number): string {
  const rounded = Math.round(value);
  return (rounded > 0 ? "+" : "") + money(rounded);
}

/** 0.214 → "21%"; null → "–". */
export function percent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "–";
  }
  return `${Math.round(value * 100)}%`;
}
