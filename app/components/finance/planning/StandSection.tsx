import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Settings2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { accountTypeLabel, money } from "@/lib/labels";
import type { PlanAccount } from "@/lib/planning/accounts";
import { monthLabel } from "@/lib/planning/dates";
import type { Dashboard } from "@/lib/planning/model";

import AccountSettingsDialog from "./AccountSettingsDialog";
import { EmptyNote, Folded, Section, Stat, SubHeading } from "./shared";

function accountDetail(account: PlanAccount): string {
  const parts = [account.institution];
  if (account.accountType || account.accountSubtype) {
    parts.push(accountTypeLabel(account.accountType, account.accountSubtype));
  }
  if (account.mask) parts.push(`ending ${account.mask}`);
  return parts.filter(Boolean).join(" · ");
}

export default function StandSection({ d }: { d: Dashboard }) {
  const [editing, setEditing] = useState<PlanAccount | null>(null);
  const known = d.trend.filter((p) => p.netWorth !== null);

  const settingsButton = (account: PlanAccount) => (
    <Button
      variant="ghost"
      size="icon"
      className="h-7 w-7"
      aria-label={`Settings for ${account.name}`}
      onClick={() => setEditing(account)}
    >
      <Settings2 className="h-4 w-4" />
    </Button>
  );

  return (
    <Section
      number={1}
      title="Where we stand today"
      summary={[
        `Net worth ${money(d.netWorth.netWorth)}`,
        `Debt ${money(d.netWorth.debts)}`,
        d.emergency.monthsCovered === null
          ? null
          : `Emergency fund ${d.emergency.monthsCovered.toFixed(1)} months`,
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat
          label="Net worth"
          value={money(d.netWorth.netWorth)}
          note="Saved and invested, minus debt"
          emphasis
          testId="net-worth"
        />
        <Stat label="Saved and invested" value={money(d.netWorth.assets)} />
        <Stat label="Debt" value={money(d.netWorth.debts)} />
      </div>

      <div className="space-y-2">
        <SubHeading>Net worth over the last 24 months</SubHeading>
        {known.length >= 2 ? (
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={d.trend}>
                <CartesianGrid
                  vertical={false}
                  stroke="hsl(var(--border))"
                  strokeDasharray="0"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  interval={5}
                />
                <YAxis
                  width={64}
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => money(v)}
                />
                <Tooltip
                  formatter={(v: number) => [money(v), "Net worth"]}
                  contentStyle={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="netWorth"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  dot={false}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyNote>
            {d.dataSince
              ? `Trend starts ${monthLabel(d.dataSince)}`
              : "No balances yet"}
          </EmptyNote>
        )}
      </div>

      <div className="space-y-3">
        <SubHeading>Accounts by type</SubHeading>
        {d.groups.length === 0 && (
          <EmptyNote>
            No accounts yet. Use Manage Accounts to link a bank or add one by
            hand.
          </EmptyNote>
        )}
        {d.groups.map((g) => (
          <div key={g.group} className="rounded-lg border border-border">
            <div className="flex items-center justify-between bg-muted/40 px-3 py-2">
              <span className="text-sm font-medium">{g.label}</span>
              <span className="text-sm font-semibold tabular-nums">
                {money(g.total)}
              </span>
            </div>
            <ul className="divide-y divide-border">
              {g.accounts.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm">{a.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {accountDetail(a)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-sm tabular-nums">
                      {money(a.balance)}
                    </span>
                    {settingsButton(a)}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <SubHeading>Debts, highest interest rate first</SubHeading>
        {d.debts.length === 0 ? (
          <EmptyNote>No debts listed.</EmptyNote>
        ) : (
          <div className="@container">
            <Table className="@max-md:[&_td]:px-2 @max-md:[&_th]:px-2">
              <TableHeader>
                <TableRow>
                  <TableHead>Debt</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead className="hidden text-right @md:table-cell">
                    Interest rate
                  </TableHead>
                  <TableHead className="hidden text-right @md:table-cell">
                    Minimum payment
                  </TableHead>
                  <TableHead className="w-8" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.debts.map((debt) => (
                  <TableRow key={debt.id}>
                    <TableCell>
                      <p className="text-sm">{debt.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {accountDetail(debt)}
                      </p>
                      <Folded
                        parts={[
                          debt.apr === undefined
                            ? "Rate not set"
                            : `Rate ${debt.apr}%`,
                          debt.minPayment === undefined
                            ? "Minimum not set"
                            : `Minimum ${money(debt.minPayment)}`,
                        ]}
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {money(debt.balance)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums @md:table-cell">
                      {debt.apr === undefined ? (
                        <span className="text-muted-foreground">Not set</span>
                      ) : (
                        `${debt.apr}%`
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums @md:table-cell">
                      {debt.minPayment === undefined ? (
                        <span className="text-muted-foreground">Not set</span>
                      ) : (
                        money(debt.minPayment)
                      )}
                    </TableCell>
                    <TableCell>{settingsButton(debt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <SubHeading>Emergency fund</SubHeading>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat
            label="Cash we can reach quickly"
            value={money(d.emergency.quickCash)}
            note="Cash plus high-yield savings"
          />
          <Stat
            label="Essential costs a month"
            value={
              d.emergency.essentialMonthly > 0
                ? money(d.emergency.essentialMonthly)
                : "–"
            }
            note="Fixed bills, groceries, transport and health"
          />
          <Stat
            label="Months covered"
            value={
              d.emergency.monthsCovered === null
                ? "–"
                : d.emergency.monthsCovered.toFixed(1)
            }
            tone={
              d.emergency.monthsCovered === null
                ? "default"
                : d.emergency.monthsCovered >= 3
                  ? "good"
                  : "bad"
            }
            note="Aim: 3 to 6"
            testId="emergency-months"
          />
        </div>
      </div>

      <AccountSettingsDialog
        account={editing}
        onClose={() => setEditing(null)}
      />
    </Section>
  );
}
