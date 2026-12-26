import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { family } from "@/lib/api";

interface Props {
  /** The adult whose email is being set, or null when the dialog is closed. */
  member: { id: string; name: string; email?: string } | null;
  onClose: () => void;
  onSaved: (memberId: string, email: string) => void;
}

/**
 * Add or change the email an adult is invited at. Only until they join:
 * after that it is the address they sign in with.
 */
export function MemberEmailDialog({ member, onClose, onSaved }: Props) {
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    setEmail(member?.email ?? "");
    setProblem(null);
  }, [member]);

  const firstName = member?.name.trim().split(/\s+/)[0] ?? "";

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;
    setSaving(true);
    setProblem(null);
    try {
      const saved = await family.setMemberEmail(member.id, email);
      onSaved(member.id, saved.email);
      onClose();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!member} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="break-words">
            Email for {firstName}
          </DialogTitle>
          <DialogDescription>
            The invite goes to this address, and they will sign in with it. You
            can change it until they join.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="member-email">Email</Label>
            <Input
              id="member-email"
              type="email"
              autoComplete="off"
              required
              maxLength={254}
              placeholder="email@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-11"
            />
          </div>
          {problem && (
            <p role="alert" className="break-words text-xs text-destructive">
              {problem}
            </p>
          )}
          <Button
            type="submit"
            className="min-h-11 w-full sm:w-auto"
            disabled={saving}
          >
            Save email
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
