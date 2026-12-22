import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { money } from "@/lib/labels";
import type { MonthlyAverage } from "@/lib/planning/cashflow";
import type { Dashboard } from "@/lib/planning/model";

import { EmptyNote, Section, Stat, SubHeading } from "./shared";

function columnLabel(avg: MonthlyAverage): string {
  if (avg.monthsWithData === 0) return `Last ${avg.months} months`;
  return avg.monthsWithData < avg.months
    ? `Last ${avg.months} months (${avg.monthsWithData} with data)`
    : `Last ${avg.months} months`;
}

export default function CashFlowSection({ d }: { d: Dashboard }) {
  const three = d.threeMonths;
  const twelve = d.twelveMonths;
  const hasData = three.monthsWithData > 0 || twelve.monthsWithData > 0;
  const isAnnual = d.periods.mode === "annual";
  const basis = twelve.monthsWithData >= 6 ? twelve : three;
  // Bills spotted in the history are already inside the monthly averages;
  // only the costs the family added come on top.
  const ownCosts = d.upcoming
    .filter((c) => c.source === "ours")
    .reduce((sum, c) => sum + c.amount, 0);

  const rows: {
    label: string;
    three: number;
    twelve: number;
    bold?: boolean;
  }[] = [
    { label: "Take-home pay", three: three.takeHome, twelve: twelve.takeHome },
    {
      label: "Fixed bills",
      three: -three.fixedBills,
      twelve: -twelve.fixedBills,
    },
    {
      label: "Flexible spending",
      three: -three.flexible,
      twelve: -twelve.flexible,
    },
    {
      label: "Left over",
      three: three.leftover,
      twelve: twelve.leftover,
      bold: true,
    },
  ];

  return (
    <Section
      number={3}
      title="Monthly cash flow"
      summary={`${money(d.leftover)} left over a month`}
    >
      <Stat
        label="Monthly leftover after bills and spending"
        value={money(d.leftover)}
        note="Average of the last 3 full months"
        tone={d.leftover >= 0 ? "default" : "bad"}
        emphasis
        testId="monthly-leftover"
      />

      {!hasData ? (
        <EmptyNote>
          Cash flow appears after a full month of transactions.
        </EmptyNote>
      ) : (
        <>
          <Table className="max-sm:[&_td]:px-2 max-sm:[&_th]:px-2">
            <TableHeader>
              <TableRow>
                <TableHead>Average per month</TableHead>
                <TableHead className="text-right">
                  {columnLabel(three)}
                </TableHead>
                <TableHead className="text-right">
                  {columnLabel(twelve)}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.label}>
                  <TableCell className={row.bold ? "font-semibold" : ""}>
                    {row.label}
                  </TableCell>
                  <TableCell
                    className={`text-right tabular-nums ${row.bold ? "font-semibold" : ""}`}
                  >
                    {money(row.three)}
                  </TableCell>
                  <TableCell
                    className={`text-right tabular-nums ${row.bold ? "font-semibold" : ""}`}
                  >
                    {money(row.twelve)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <div className="space-y-2">
            <SubHeading>Fixed bills, by type</SubHeading>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
              {three.fixedByCategory.map((bill) => {
                const yearly = twelve.fixedByCategory.find(
                  (b) => b.id === bill.id,
                );
                return (
                  <div
                    key={bill.id}
                    className="rounded-lg border border-border px-3 py-2"
                  >
                    <p className="text-xs text-muted-foreground">
                      {bill.label}
                    </p>
                    <p className="text-sm font-medium tabular-nums">
                      {money(bill.amount)}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        a month
                      </span>
                    </p>
                    {yearly && twelve.monthsWithData > three.monthsWithData && (
                      <p className="text-xs text-muted-foreground">
                        {money(yearly.amount)} a month, 12-month average
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {isAnnual && hasData && (
        <div className="space-y-2">
          <SubHeading>
            If {d.periods.nextYear} looks like the last{" "}
            {basis.monthsWithData >= 12 ? 12 : basis.monthsWithData} months
          </SubHeading>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Take-home pay" value={money(basis.takeHome * 12)} />
            <Stat
              label="Bills and spending"
              value={money((basis.fixedBills + basis.flexible) * 12)}
            />
            <Stat
              label="Big costs we've added"
              value={money(ownCosts)}
              note="From section 4"
            />
            <Stat
              label="Left for goals"
              value={money(basis.leftover * 12 - ownCosts)}
              note={`Goals need ${money(d.funding.totalNeeded * 12)}`}
              tone={
                basis.leftover * 12 - ownCosts >= d.funding.totalNeeded * 12
                  ? "good"
                  : "bad"
              }
            />
          </div>
        </div>
      )}
    </Section>
  );
}
