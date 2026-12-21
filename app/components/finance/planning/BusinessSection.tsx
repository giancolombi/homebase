import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { money, percent } from "@/lib/labels";
import type { Dashboard } from "@/lib/planning/model";
import { itemsOfKind, usePlanningStore } from "@/store/planningStore";
import type { PlanSettings } from "@/types/planning";

import { parseAmount, saving } from "./formHelpers";
import { EmptyNote, Section, Stat, SubHeading } from "./shared";

export default function BusinessSection({ d }: { d: Dashboard }) {
  const items = usePlanningStore((s) => s.items);
  const savedTarget = itemsOfKind<PlanSettings>(items, "setting")[0]?.data
    .businessPayTarget;
  // Re-mount when the saved target changes so the field shows what's saved.
  return <BusinessBody key={savedTarget ?? "none"} d={d} />;
}

function BusinessBody({ d }: { d: Dashboard }) {
  const items = usePlanningStore((s) => s.items);
  const add = usePlanningStore((s) => s.add);
  const update = usePlanningStore((s) => s.update);
  const settings = itemsOfKind<PlanSettings>(items, "setting")[0];
  const savedTarget = settings?.data.businessPayTarget;
  const [target, setTarget] = useState(savedTarget ? String(savedTarget) : "");

  const saveTarget = () => {
    const value = parseAmount(target) ?? 0;
    return saving(() =>
      settings
        ? update<PlanSettings>(settings.id, {
            ...settings.data,
            businessPayTarget: value,
          })
        : add<PlanSettings>("setting", { businessPayTarget: value }),
    );
  };

  const b = d.business;
  const year = d.periods.currentYear;

  return (
    <Section
      number={7}
      title="Family business, kept separate"
      summary={
        b
          ? `${b.period.range.label} · Profit ${money(b.profit)} · Paid to household ${money(b.paidToHousehold)}`
          : "Not set up"
      }
    >
      {!b ? (
        <EmptyNote>
          No business accounts yet. In section 1, open the settings for an
          account and set "Whose money is this?" to Family business.
        </EmptyNote>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead />
                <TableHead className="text-right">
                  {b.period.range.label}
                </TableHead>
                <TableHead className="text-right">
                  {b.lastYear.range.label}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Revenue</TableCell>
                <TableCell
                  className="text-right tabular-nums"
                  data-testid="business-revenue"
                >
                  {money(b.period.income)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {money(b.lastYear.income)}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Costs</TableCell>
                <TableCell className="text-right tabular-nums">
                  {money(b.period.spending)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {money(b.lastYear.spending)}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">Profit</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {money(b.profit)}
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {money(b.profitLastYear)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat
              label={`Paid to the household, ${b.period.range.label}`}
              value={money(b.paidToHousehold)}
            />
            <Stat
              label={`Paid to the household, ${year} so far`}
              value={money(b.paidToHouseholdYtd)}
              testId="business-paid-ytd"
            />
            <Stat
              label="Business cash on hand"
              value={money(b.cashOnHand)}
              note={b.accounts.map((a) => a.name).join(", ")}
            />
          </div>
        </>
      )}

      <div className="space-y-2">
        <SubHeading>
          What the business should pay the household in {year}
        </SubHeading>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="business-target">Target for the year</Label>
            <Input
              id="business-target"
              className="w-40"
              inputMode="decimal"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="60000"
            />
          </div>
          <Button variant="outline" onClick={saveTarget}>
            Save target
          </Button>
        </div>
        {b?.payTarget && b.payProgress !== null && (
          <div className="space-y-1">
            <Progress
              value={Math.min(b.payProgress * 100, 100)}
              aria-label="Progress toward the yearly pay target"
              className="h-2"
            />
            <p
              className="text-sm text-muted-foreground"
              data-testid="business-progress"
            >
              {money(b.paidToHouseholdYtd)} of {money(b.payTarget)} paid so far
              ({percent(b.payProgress)}).
            </p>
          </div>
        )}
      </div>
    </Section>
  );
}
