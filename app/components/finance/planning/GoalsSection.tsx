import { useState } from "react";
import {
  AlertTriangle,
  Archive,
  Check,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import { format } from "date-fns";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { money, percent } from "@/lib/labels";
import type { PlanAccount } from "@/lib/planning/accounts";
import { parseDay } from "@/lib/planning/dates";
import {
  GOAL_KIND_LABELS,
  HORIZON_LABELS,
  STATUS_LABELS,
} from "@/lib/planning/goals";
import type { GoalProgress, GoalStatus } from "@/lib/planning/goals";
import type { Dashboard } from "@/lib/planning/model";
import { cn } from "@/lib/utils";
import { useFamilyStore } from "@/store/familyStore";
import { itemsOfKind, usePlanningStore } from "@/store/planningStore";
import type { Goal, GoalKind } from "@/types/planning";

import { parseAmount, saving } from "./formHelpers";
import { EmptyNote, Section, Stat, SubHeading } from "./shared";

const NO_ACCOUNT = "none";
const EVERYONE = "Both of us";
const GOAL_KINDS: GoalKind[] = [
  "other",
  "emergency_fund",
  "retirement_match",
  "debt_payoff",
];

function longDate(day: string): string {
  return format(parseDay(day), "MMM d, yyyy");
}

function StatusBadge({ status }: { status: GoalStatus }) {
  return (
    <Badge
      variant={
        status === "off_track"
          ? "destructive"
          : status === "at_risk"
            ? "outline"
            : "secondary"
      }
      className={cn(
        "whitespace-nowrap",
        status === "at_risk" &&
          "border-amber-500 text-amber-700 dark:text-amber-400",
      )}
    >
      {STATUS_LABELS[status]}
    </Badge>
  );
}

interface DialogProps {
  editingId: string | null;
  accounts: PlanAccount[];
  today: string;
  onClose: () => void;
}

function GoalDialog({ editingId, accounts, today, onClose }: DialogProps) {
  const items = usePlanningStore((s) => s.items);
  const add = usePlanningStore((s) => s.add);
  const update = usePlanningStore((s) => s.update);
  const members = useFamilyStore((s) => s.members);
  // Mounted fresh each time it opens, so the form starts from what's saved.
  const existing = editingId
    ? itemsOfKind<Goal>(items, "goal").find((i) => i.id === editingId)
    : undefined;
  const [name, setName] = useState(existing?.data.name ?? "");
  const [kind, setKind] = useState<GoalKind>(existing?.data.kind ?? "other");
  const [targetAmount, setTargetAmount] = useState(
    existing ? String(existing.data.targetAmount) : "",
  );
  const [targetDate, setTargetDate] = useState(existing?.data.targetDate ?? "");
  const [linkedAccountId, setLinkedAccountId] = useState(
    existing?.data.linkedAccountId ?? NO_ACCOUNT,
  );
  const [manualAmount, setManualAmount] = useState(
    existing?.data.manualAmount !== undefined
      ? String(existing.data.manualAmount)
      : "",
  );
  const [owner, setOwner] = useState(existing?.data.owner ?? EVERYONE);

  const target = parseAmount(targetAmount);
  const valid = name.trim() && target !== undefined && target > 0 && targetDate;
  const linked = accounts.find((a) => a.id === linkedAccountId);
  const adults = members.filter((m) => m.role === "adult");

  const handleSave = async () => {
    if (!valid) return;
    const manual = parseAmount(manualAmount) ?? 0;
    const amountNow = linked
      ? linked.isDebt
        ? Math.max(target! - linked.balance, 0)
        : linked.balance
      : manual;
    const data: Goal = {
      name: name.trim(),
      kind,
      targetAmount: target!,
      targetDate,
      linkedAccountId: linked ? linked.id : undefined,
      manualAmount: linked ? undefined : manual,
      owner,
      state: existing?.data.state ?? "active",
      // Progress is judged from the day the goal was first set.
      startAmount: existing?.data.startAmount ?? amountNow,
      startDate: existing?.data.startDate ?? today,
      closedAt: existing?.data.closedAt,
    };
    const ok = await saving(() =>
      editingId ? update(editingId, data) : add("goal", data),
    );
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editingId ? "Edit goal" : "Add a goal"}</DialogTitle>
          <DialogDescription>
            We'll work out the monthly amount and keep track of progress.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="goal-name">Goal</Label>
            <Input
              id="goal-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="House deposit"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="goal-kind">What kind of goal?</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as GoalKind)}>
              <SelectTrigger id="goal-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GOAL_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {GOAL_KIND_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="goal-target">Target amount</Label>
              <Input
                id="goal-target"
                inputMode="decimal"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="20000"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="goal-date">Target date</Label>
              <Input
                id="goal-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="goal-account">Linked account</Label>
            <Select value={linkedAccountId} onValueChange={setLinkedAccountId}>
              <SelectTrigger id="goal-account">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_ACCOUNT}>
                  No account, I'll enter the amount
                </SelectItem>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name} ({money(a.balance)}
                    {a.isDebt ? " owed" : ""})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {linked
                ? "The amount saved so far follows this account's balance."
                : "Link an account and the amount updates by itself."}
            </p>
          </div>
          {!linked && (
            <div className="space-y-2">
              <Label htmlFor="goal-now">Amount saved so far</Label>
              <Input
                id="goal-now"
                inputMode="decimal"
                value={manualAmount}
                onChange={(e) => setManualAmount(e.target.value)}
                placeholder="0"
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="goal-owner">Owner</Label>
            <Select value={owner} onValueChange={setOwner}>
              <SelectTrigger id="goal-owner">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={EVERYONE}>{EVERYONE}</SelectItem>
                {adults.map((m) => (
                  <SelectItem key={m.id} value={m.name}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!valid}>
            Save goal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function GoalsSection({ d }: { d: Dashboard }) {
  const update = usePlanningStore((s) => s.update);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const { funding } = d;

  const openDialog = (id: string | null) => {
    setEditingId(id);
    setDialogOpen(true);
  };

  const setState = (g: GoalProgress, state: Goal["state"]) =>
    saving(() =>
      update<Goal>(g.id, {
        ...g.goal,
        state,
        closedAt: state === "active" ? undefined : d.periods.today,
      }),
    );

  return (
    <Section
      number={5}
      title="Goals tracker"
      summary={
        d.activeGoals.length
          ? `${d.activeGoals.length} active · ${money(funding.totalNeeded)} a month${funding.fits ? "" : ` · ${money(funding.shortfall)} short`}`
          : "No goals yet"
      }
      action={
        <Button size="sm" variant="outline" onClick={() => openDialog(null)}>
          <Plus className="mr-1 h-4 w-4" />
          Add a goal
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Stat
          label="All goals need, a month"
          value={money(funding.totalNeeded)}
          tone={funding.fits ? "default" : "bad"}
          testId="goals-total"
        />
        <Stat
          label="Monthly leftover"
          value={money(d.leftover)}
          note="From section 3"
        />
      </div>

      {!funding.fits && (
        <div
          role="alert"
          className="space-y-3 rounded-lg border border-destructive/50 bg-destructive/5 p-3"
        >
          <p className="flex items-start gap-2 text-sm font-medium text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            Goals cost {money(funding.shortfall)} a month more than the
            leftover.
          </p>
          <div>
            <p className="text-xs text-muted-foreground">
              Suggested funding order
            </p>
            <ol className="mt-2 space-y-1">
              {funding.order.map((step, index) => (
                <li
                  key={step.id}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span>
                    {index + 1}. {step.name}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {step.coverage === "full"
                      ? `${money(step.needed)} a month, covered`
                      : step.coverage === "part"
                        ? `${money(step.funded)} of ${money(step.needed)} a month`
                        : `${money(step.needed)} a month, not covered`}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {d.activeGoals.length === 0 ? (
        <EmptyNote>No goals yet</EmptyNote>
      ) : (
        <Table className="[&_td]:px-2 [&_th]:px-2">
          <TableHeader>
            <TableRow>
              <TableHead>Goal</TableHead>
              <TableHead>Horizon</TableHead>
              <TableHead className="text-right">Target amount</TableHead>
              <TableHead>Target date</TableHead>
              <TableHead>Linked account</TableHead>
              <TableHead className="text-right">Amount now</TableHead>
              <TableHead className="text-right">Needed a month</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.activeGoals.map((g) => (
              <TableRow key={g.id} data-testid={`goal-row-${g.goal.name}`}>
                <TableCell>
                  <p className="text-sm font-medium">{g.goal.name}</p>
                  <Progress
                    value={g.progress * 100}
                    aria-label={`${g.goal.name}: ${percent(g.progress)} of the way there`}
                    className="mt-1 h-1.5 w-24"
                  />
                  {g.goal.kind !== "other" && (
                    <p className="text-xs text-muted-foreground">
                      {GOAL_KIND_LABELS[g.goal.kind]}
                    </p>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm">
                  {HORIZON_LABELS[g.horizon]}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {money(g.goal.targetAmount)}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {longDate(g.goal.targetDate)}
                </TableCell>
                <TableCell className="text-sm">
                  {g.linkedAccountName ?? (
                    <span className="text-muted-foreground">Not linked</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {money(g.amountNow)}
                </TableCell>
                <TableCell className="text-right tabular-nums font-medium">
                  {money(g.monthlyNeeded)}
                </TableCell>
                <TableCell className="text-sm">
                  {g.goal.owner ?? EVERYONE}
                </TableCell>
                <TableCell>
                  <StatusBadge status={g.status} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={`Edit ${g.goal.name}`}
                    onClick={() => openDialog(g.id)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={`Mark ${g.goal.name} as done`}
                    onClick={() => setState(g, "done")}
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={`Archive ${g.goal.name}`}
                    onClick={() => setState(g, "archived")}
                  >
                    <Archive className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {d.closedGoals.length > 0 && (
        <div className="space-y-2">
          <Button
            variant="link"
            className="h-auto p-0 text-sm"
            aria-expanded={showHistory}
            onClick={() => setShowHistory((v) => !v)}
          >
            {showHistory ? "Hide" : "Show"} goal history ({d.closedGoals.length}
            )
          </Button>
          {showHistory && (
            <div className="space-y-2">
              <SubHeading>Goal history</SubHeading>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {d.closedGoals.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 px-3 py-2"
                  >
                    <div>
                      <p className="text-sm">{g.goal.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {g.goal.state === "done" ? "Done" : "Archived"}
                        {g.goal.closedAt
                          ? ` on ${longDate(g.goal.closedAt)}`
                          : ""}
                        {" · "}
                        {money(g.amountNow)} of {money(g.goal.targetAmount)}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Reopen ${g.goal.name}`}
                      onClick={() => setState(g, "active")}
                    >
                      <RotateCcw className="mr-1 h-4 w-4" />
                      Reopen
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {dialogOpen && (
        <GoalDialog
          editingId={editingId}
          accounts={d.accounts}
          today={d.periods.today}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </Section>
  );
}
