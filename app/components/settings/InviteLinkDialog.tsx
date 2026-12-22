import { useRef } from "react";
import { Copy } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import type { InviteSendResult } from "@/lib/api";

interface Props {
  /** The result of sending an invite, or null when the dialog is closed. */
  result: InviteSendResult | null;
  onClose: () => void;
}

/**
 * Shown after "Send Invite". Says truthfully whether the email went out and
 * always offers the link, so the invite can be passed on by text or chat
 * when email fails or goes unread.
 */
export function InviteLinkDialog({ result, onClose }: Props) {
  const linkRef = useRef<HTMLInputElement>(null);

  const copyLink = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.inviteUrl);
      toast({ title: "Link copied" });
    } catch {
      // Clipboard access refused: select the link so it can be copied by hand.
      linkRef.current?.select();
      toast({ title: "Select the link and copy it" });
    }
  };

  return (
    <Dialog open={!!result} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {result?.sent ? "Invite sent" : "Email not sent"}
          </DialogTitle>
          <DialogDescription className="break-words">
            {result?.sent
              ? `We emailed ${result.email}. You can also send them this link yourself.`
              : `We could not email ${result?.email}. Send them this link yourself.`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Input
            ref={linkRef}
            readOnly
            aria-label="Invite link"
            value={result?.inviteUrl ?? ""}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1"
          />
          <Button type="button" onClick={copyLink} className="shrink-0 gap-1">
            <Copy className="h-4 w-4" />
            Copy link
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The link works once, for 7 days, and only for that email address.
        </p>
      </DialogContent>
    </Dialog>
  );
}
