import { useState } from "react";
import { format } from "date-fns";
import { Camera } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { money, percent, signedMoney } from "@/lib/labels";
import { parseDay } from "@/lib/planning/dates";
import { snapshotNumbers } from "@/lib/planning/model";
import type { Dashboard, DashboardInput } from "@/lib/planning/model";
import { itemsOfKind, usePlanningStore } from "@/store/planningStore";
import type { SnapshotNumbers, YearSnapshot } from "@/types/planning";

import { saving } from "./formHelpers";
import { EmptyNote, Section, SubHeading } from "./shared";

const PROTECTION_LABELS = {
  done: "Done",
  needs_update: "Needs update",
  missing: "Missing",
} as const;

function Pair({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function SnapshotDetail({ n }: { n: SnapshotNumbers }) {
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-4 border-t border-border bg-muted/30 p-3 md:grid-cols-2">
      <div>
        <SubHeading>Where we stood</SubHeading>
        <Pair label="Net worth" value={money(n.netWorth)} />
        <Pair label="Saved and invested" value={money(n.assets)} />
        <Pair label="Debt" value={money(n.debts)} />
        <Pair
          label="Emergency fund"
          value={
            n.emergencyFund.monthsCovered === null
              ? money(n.emergencyFund.quickCash)
              : `${money(n.emergencyFund.quickCash)} (${n.emergencyFund.monthsCovered.toFixed(1)} months)`
          }
        />
        {n.accounts.map((a) => (
          <Pair
            key={`${a.name}-${a.group}`}
            label={`${a.name} (${a.scope === "business" ? "Family business" : a.group})`}
            value={money(a.balance)}
          />
        ))}
      </div>
      <div>
        <SubHeading>The year</SubHeading>
        <Pair label="Take-home pay" value={money(n.year.takeHome)} />
        <Pair label="Spending" value={money(n.year.spending)} />
        <Pair label="Saved" value={money(n.year.saved)} />
        <Pair label="Savings rate" value={percent(n.year.savingsRate)} />
        <Pair
          label="Net worth change"
          value={
            n.year.netWorthChange === null
              ? "–"
              : signedMoney(n.year.netWorthChange)
          }
        />
        {n.year.spendingByCategory.map((c) => (
          <Pair
            key={c.category}
            label={c.category}
            value={
              c.budget > 0
                ? `${money(c.actual)} of ${money(c.budget)}`
                : money(c.actual)
            }
          />
        ))}
      </div>
      <div>
        <SubHeading>A typical month</SubHeading>
        <Pair label="Take-home pay" value={money(n.monthly.takeHome)} />
        <Pair label="Fixed bills" value={money(n.monthly.fixedBills)} />
        <Pair label="Flexible spending" value={money(n.monthly.flexible)} />
        <Pair label="Left over" value={money(n.monthly.leftover)} />
        <div className="mt-3">
          <SubHeading>Family business</SubHeading>
          <Pair label="Revenue" value={money(n.business.revenue)} />
          <Pair label="Costs" value={money(n.business.costs)} />
          <Pair label="Profit" value={money(n.business.profit)} />
          <Pair
            label="Paid to the household"
            value={money(n.business.paidToHousehold)}
          />
          <Pair label="Cash on hand" value={money(n.business.cashOnHand)} />
        </div>
      </div>
      <div>
        <SubHeading>Goals</SubHeading>
        {n.goals.length === 0 && (
          <p className="py-1 text-sm text-muted-foreground">No active goals.</p>
        )}
        {n.goals.map((g) => (
          <Pair
            key={g.name}
            label={`${g.name} (${g.status})`}
            value={`${money(g.amountNow)} of ${money(g.targetAmount)}`}
          />
        ))}
        <div className="mt-3">
          <SubHeading>Protection</SubHeading>
          {n.protection.map((p) => (
            <Pair
              key={p.label}
              label={p.label}
              value={PROTECTION_LABELS[p.status]}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

interface Props {
  d: Dashboard;
  input: Omit<DashboardInput, "mode">;
}

export default function SnapshotSection({ d, input }: Props) {
  const items = usePlanningStore((s) => s.items);
  const add = usePlanningStore((s) => s.add);
  const update = usePlanningStore((s) => s.update);
  const [openYear, setOpenYear] = useState<number | null>(null);

  const snapshots = itemsOfKind<YearSnapshot>(items, "snapshot").sort(
    (a, b) => b.data.year - a.data.year,
  );
  const year = d.periods.currentYear;
  const existing = snapshots.find((s) => s.data.year === year);
  const lastYear = snapshots.find(
    (s) => s.data.year === d.periods.previousYear,
  );

  const handleSave = async () => {
    const snapshot: YearSnapshot = {
      year,
      takenAt: d.periods.today,
      numbers: snapshotNumbers(input),
    };
    const ok = await saving(() =>
      existing
        ? update<YearSnapshot>(existing.id, snapshot)
        : add<YearSnapshot>("snapshot", snapshot),
    );
    if (ok) {
      toast({
        title: `${year} snapshot saved`,
        description: "Next year's annual planning will compare against it.",
      });
    }
  };

  return (
    <Section
      number={8}
      title="Year-end snapshot"
      summary={
        snapshots.length
          ? `Last saved for ${snapshots[0].data.year}`
          : "None saved yet"
      }
      action={
        <Button size="sm" onClick={handleSave}>
          <Camera className="mr-1 h-4 w-4" />
          {existing ? `Update ${year} snapshot` : `Save ${year} snapshot`}
        </Button>
      }
    >
      {lastYear && (
        <div className="rounded-lg bg-muted/50 p-3 text-sm">
          Since the {lastYear.data.year} snapshot, net worth has changed by{" "}
          <span className="font-semibold tabular-nums">
            {signedMoney(d.netWorth.netWorth - lastYear.data.numbers.netWorth)}
          </span>{" "}
          ({money(lastYear.data.numbers.netWorth)} then,{" "}
          {money(d.netWorth.netWorth)} now).
        </div>
      )}

      {snapshots.length === 0 ? (
        <EmptyNote>No snapshots yet</EmptyNote>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Year</TableHead>
                <TableHead>Saved on</TableHead>
                <TableHead className="text-right">Net worth</TableHead>
                <TableHead className="text-right">Savings rate</TableHead>
                <TableHead className="text-right">Monthly leftover</TableHead>
                <TableHead className="w-28" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {snapshots.map((s) => (
                <TableRow key={s.id} data-testid={`snapshot-${s.data.year}`}>
                  <TableCell className="font-medium">{s.data.year}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {format(parseDay(s.data.takenAt), "MMM d, yyyy")}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {money(s.data.numbers.netWorth)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {percent(s.data.numbers.year.savingsRate)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {money(s.data.numbers.monthly.leftover)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={openYear === s.data.year}
                      onClick={() =>
                        setOpenYear(
                          openYear === s.data.year ? null : s.data.year,
                        )
                      }
                    >
                      {openYear === s.data.year ? "Hide" : "See numbers"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {snapshots
            .filter((s) => s.data.year === openYear)
            .map((s) => (
              <SnapshotDetail key={s.id} n={s.data.numbers} />
            ))}
        </div>
      )}
    </Section>
  );
}
