import { useState } from "react";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GROUP_LABELS } from "@/lib/planning/accounts";
import type { PlanAccount } from "@/lib/planning/accounts";
import { usePlanningStore } from "@/store/planningStore";
import type { AccountGroup, AccountMeta, MoneyScope } from "@/types/planning";

import { parseAmount, saving } from "./formHelpers";

const GROUP_ORDER: AccountGroup[] = [
  "cash",
  "hysa",
  "brokerage",
  "retirement",
  "education",
  "other",
  "debt",
];

interface Props {
  account: PlanAccount | null;
  onClose: () => void;
}

/** What the bank can't tell us about an account: whose it is, its group,
 *  and for debts the interest rate and minimum payment. */
export default function AccountSettingsDialog({ account, onClose }: Props) {
  return (
    <Dialog open={!!account} onOpenChange={(open) => !open && onClose()}>
      {account && (
        <AccountSettingsForm
          key={account.id}
          account={account}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}

interface FormProps {
  account: PlanAccount;
  onClose: () => void;
}

function AccountSettingsForm({ account, onClose }: FormProps) {
  const upsert = usePlanningStore((s) => s.upsert);
  const [scope, setScope] = useState<MoneyScope>(account.scope);
  const [group, setGroup] = useState<AccountGroup>(account.group);
  const [apr, setApr] = useState(
    account.apr === undefined ? "" : String(account.apr),
  );
  const [minPayment, setMinPayment] = useState(
    account.minPayment === undefined ? "" : String(account.minPayment),
  );

  const handleSave = async () => {
    const meta: AccountMeta = {
      accountId: account.id,
      scope,
      group,
      ...(group === "debt"
        ? { apr: parseAmount(apr), minPayment: parseAmount(minPayment) }
        : {}),
    };
    if (
      await saving(() => upsert<AccountMeta>("account_meta", "accountId", meta))
    ) {
      onClose();
    }
  };

  return (
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>{account.name}</DialogTitle>
        <DialogDescription>
          Tell us what the bank can't: whose money this is and how to group it.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="acct-scope">Whose money is this?</Label>
          <Select
            value={scope}
            onValueChange={(v) => setScope(v as MoneyScope)}
          >
            <SelectTrigger id="acct-scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="household">Household</SelectItem>
              <SelectItem value="business">Family business</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="acct-group">Type of account</Label>
          <Select
            value={group}
            onValueChange={(v) => setGroup(v as AccountGroup)}
          >
            <SelectTrigger id="acct-group">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GROUP_ORDER.map((g) => (
                <SelectItem key={g} value={g}>
                  {GROUP_LABELS[g]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {group === "debt" && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="acct-apr">Interest rate (% a year)</Label>
              <Input
                id="acct-apr"
                inputMode="decimal"
                value={apr}
                onChange={(e) => setApr(e.target.value)}
                placeholder="6.5"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="acct-min">Minimum payment a month</Label>
              <Input
                id="acct-min"
                inputMode="decimal"
                value={minPayment}
                onChange={(e) => setMinPayment(e.target.value)}
                placeholder="250"
              />
            </div>
          </div>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={handleSave}>Save</Button>
      </DialogFooter>
    </DialogContent>
  );
}
