import { describe, expect, it } from "vitest";
import type { LiabilitiesObject } from "plaid";
import {
  hasLiabilityAccounts,
  hasTransactionAccounts,
  isLinkKind,
  liabilityDetails,
  splitAlreadyConnected,
  linkProductsFor,
} from "./plaidProducts.js";

describe("link kinds", () => {
  it("accepts only the known kinds", () => {
    expect(isLinkKind("bank")).toBe(true);
    expect(isLinkKind("investments")).toBe(true);
    expect(isLinkKind("loans")).toBe(true);
    expect(isLinkKind("crypto")).toBe(false);
    expect(isLinkKind(undefined)).toBe(false);
  });

  it("requires one product and asks consent for the other two", () => {
    expect(linkProductsFor("bank")).toEqual({
      products: ["transactions"],
      additional_consented_products: ["investments", "liabilities"],
    });
    expect(linkProductsFor("investments")).toEqual({
      products: ["investments"],
      additional_consented_products: ["transactions", "liabilities"],
    });
    expect(linkProductsFor("loans")).toEqual({
      products: ["liabilities"],
      additional_consented_products: ["transactions", "investments"],
    });
  });
});

describe("what to pull for a linked login", () => {
  it("pulls transactions for bank and card accounts only", () => {
    expect(hasTransactionAccounts(["depository", "investment"])).toBe(true);
    expect(hasTransactionAccounts(["credit"])).toBe(true);
    expect(hasTransactionAccounts(["investment"])).toBe(false);
    expect(hasTransactionAccounts(["loan"])).toBe(false);
    // Logins linked before account types were stored keep syncing.
    expect(hasTransactionAccounts([null])).toBe(true);
    expect(hasTransactionAccounts([])).toBe(true);
  });

  it("pulls loan details only when there is a card or a loan", () => {
    expect(hasLiabilityAccounts(["depository", "credit"])).toBe(true);
    expect(hasLiabilityAccounts(["loan"])).toBe(true);
    expect(hasLiabilityAccounts(["depository", "investment"])).toBe(false);
    expect(hasLiabilityAccounts([])).toBe(false);
  });
});

describe("liabilityDetails", () => {
  it("reads the rate and monthly payment for cards, mortgages and loans", () => {
    const liabilities = {
      credit: [
        {
          account_id: "card-1",
          aprs: [
            { apr_percentage: 29.99, apr_type: "cash_apr" },
            { apr_percentage: 24.9, apr_type: "purchase_apr" },
          ],
          minimum_payment_amount: 45,
        },
        {
          account_id: "card-2",
          aprs: [{ apr_percentage: 12.5, apr_type: "special" }],
          minimum_payment_amount: null,
        },
        // Some issuers report no rates at all.
        { account_id: "card-3", aprs: [], minimum_payment_amount: 25 },
      ],
      mortgage: [
        {
          account_id: "home-1",
          interest_rate: { percentage: 3.99, type: "fixed" },
          next_monthly_payment: 3141.54,
        },
      ],
      student: [
        {
          account_id: "loan-1",
          interest_rate_percentage: 5.25,
          minimum_payment_amount: 210,
        },
      ],
    } as unknown as LiabilitiesObject;

    expect(liabilityDetails(liabilities)).toEqual([
      { accountId: "card-1", interestRate: 24.9, minimumPayment: 45 },
      { accountId: "card-2", interestRate: 12.5, minimumPayment: null },
      { accountId: "card-3", interestRate: null, minimumPayment: 25 },
      { accountId: "home-1", interestRate: 3.99, minimumPayment: 3141.54 },
      { accountId: "loan-1", interestRate: 5.25, minimumPayment: 210 },
    ]);
  });

  it("copes with a lender that returns nothing", () => {
    expect(
      liabilityDetails({ credit: null, mortgage: null, student: null }),
    ).toEqual([]);
  });
});

describe("splitAlreadyConnected", () => {
  const checking = { mask: "1234", type: "depository", subtype: "checking" };
  const savings = { mask: "5678", type: "depository", subtype: "savings" };

  it("adds nothing when the same login is connected again", () => {
    const existing = [
      { ...checking, plaid_item_id: "item-1" },
      { ...savings, plaid_item_id: "item-1" },
    ];
    const result = splitAlreadyConnected([checking, savings], existing);
    expect(result.fresh).toEqual([]);
    expect(result.matched.map((m) => m.plaid_item_id)).toEqual([
      "item-1",
      "item-1",
    ]);
  });

  it("adds only the accounts that are new", () => {
    const brokerage = {
      mask: "9012",
      type: "investment",
      subtype: "brokerage",
    };
    const result = splitAlreadyConnected([checking, brokerage], [checking]);
    expect(result.fresh).toEqual([brokerage]);
    expect(result.matched).toEqual([checking]);
  });

  it("treats the same last four digits on another kind of account as new", () => {
    const card = { mask: "1234", type: "credit", subtype: "credit card" };
    expect(splitAlreadyConnected([card], [checking]).fresh).toEqual([card]);
  });

  it("never matches an account that has no last four digits", () => {
    const plan = { mask: null, type: "investment", subtype: "401k" };
    const result = splitAlreadyConnected([plan], [plan]);
    expect(result.fresh).toEqual([plan]);
    expect(result.matched).toEqual([]);
  });

  it("adds everything when nothing is connected yet", () => {
    expect(splitAlreadyConnected([checking, savings], []).fresh).toEqual([
      checking,
      savings,
    ]);
  });
});
