import { Products, type LiabilitiesObject } from "plaid";

// Which Plaid products each kind of connection asks for. Kept free of auth
// and database imports so it can be unit-tested on its own.
//
// Plaid only lets a login through when it has an account that fits every
// product in `products`, so a 401(k)-only or mortgage-only login needs its
// own kind. The other products go in `additional_consented_products`:
// consent is collected up front and Plaid bills nothing until we call them.

export const LINK_KINDS = ["bank", "investments", "loans"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export function isLinkKind(value: unknown): value is LinkKind {
  return (
    typeof value === "string" &&
    (LINK_KINDS as readonly string[]).includes(value)
  );
}

const PRIMARY: Record<LinkKind, Products> = {
  bank: Products.Transactions,
  investments: Products.Investments,
  loans: Products.Liabilities,
};

export function linkProductsFor(kind: LinkKind): {
  products: Products[];
  additional_consented_products: Products[];
} {
  const primary = PRIMARY[kind];
  return {
    products: [primary],
    additional_consented_products: Object.values(PRIMARY).filter(
      (p) => p !== primary,
    ),
  };
}

type AccountType = string | null | undefined;

/** Transactions exist for bank and card accounts, not 401(k)s or mortgages. */
export function hasTransactionAccounts(types: AccountType[]): boolean {
  return (
    types.length === 0 ||
    types.some((t) => !t || t === "depository" || t === "credit")
  );
}

export function hasLiabilityAccounts(types: AccountType[]): boolean {
  return types.some((t) => t === "credit" || t === "loan");
}

export interface LiabilityDetail {
  accountId: string;
  /** Percent a year, e.g. 24.9 */
  interestRate: number | null;
  /** Dollars a month */
  minimumPayment: number | null;
}

/** Interest rate and monthly payment per account from /liabilities/get. */
export function liabilityDetails(
  liabilities: LiabilitiesObject,
): LiabilityDetail[] {
  const details: LiabilityDetail[] = [];
  for (const card of liabilities.credit ?? []) {
    if (!card.account_id) continue;
    // Cards carry several rates; the purchase rate is the one that matters.
    const purchase = card.aprs.find((a) => a.apr_type === "purchase_apr");
    const highest = card.aprs.reduce<number | null>(
      (max, a) =>
        max === null || a.apr_percentage > max ? a.apr_percentage : max,
      null,
    );
    details.push({
      accountId: card.account_id,
      interestRate: purchase?.apr_percentage ?? highest,
      minimumPayment: card.minimum_payment_amount ?? null,
    });
  }
  for (const mortgage of liabilities.mortgage ?? []) {
    details.push({
      accountId: mortgage.account_id,
      interestRate: mortgage.interest_rate?.percentage ?? null,
      minimumPayment: mortgage.next_monthly_payment ?? null,
    });
  }
  for (const loan of liabilities.student ?? []) {
    if (!loan.account_id) continue;
    details.push({
      accountId: loan.account_id,
      interestRate: loan.interest_rate_percentage ?? null,
      minimumPayment: loan.minimum_payment_amount ?? null,
    });
  }
  return details;
}
