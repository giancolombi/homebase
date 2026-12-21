// Balance history lives in bank_accounts.monthly_balances as
// [{ month: "YYYY-MM", balance }]. Every balance write records the current
// month so the money dashboard can draw a net-worth trend.

/** "YYYY-MM" for the given date (UTC). */
export function monthKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

/**
 * SQL expression that returns `monthly_balances` with the entry for one
 * month replaced (or added), kept sorted by month. `monthParam` and
 * `balanceParam` are placeholders such as "$3".
 */
export function monthlyBalancesUpsertSql(
  monthParam: string,
  balanceParam: string,
): string {
  return `(
    SELECT COALESCE(jsonb_agg(entry ORDER BY entry->>'month'), '[]'::jsonb)
    FROM (
      SELECT entry
        FROM jsonb_array_elements(monthly_balances) AS entry
       WHERE entry->>'month' <> ${monthParam}::text
      UNION ALL
      SELECT jsonb_build_object(
        'month', ${monthParam}::text,
        'balance', ${balanceParam}::numeric
      )
    ) AS merged
  )`;
}
