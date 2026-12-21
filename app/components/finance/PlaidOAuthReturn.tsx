import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePlaidLink } from "react-plaid-link";

import { useFamilyStore } from "@/store/familyStore";
import { toast } from "@/hooks/use-toast";
import {
  clearPendingPlaidLink,
  completePlaidLink,
  readPendingPlaidLink,
} from "@/lib/plaidLink";
import type { PlaidInstitution } from "@/lib/plaidLink";

/**
 * Resumes Plaid Link after an OAuth bank redirect.
 *
 * Rendered (lazily) only when the URL carries `oauth_state_id`. Re-opens
 * Link with the link token parked before the redirect and the full return
 * URL, finishes the exchange, then lands the user on /finance with the
 * one-time OAuth params stripped.
 */
export default function PlaidOAuthReturn() {
  const navigate = useNavigate();
  const familyId = useFamilyStore((s) => s.familyId);
  // Captured once: Plaid needs the exact URL it redirected to.
  const [receivedRedirectUri] = useState(() => window.location.href);
  const [pending] = useState(() => {
    const stored = readPendingPlaidLink();
    // A token parked for a different family must not be resumed here.
    return stored && (!familyId || stored.familyId === familyId)
      ? stored
      : null;
  });
  const handled = useRef(false);

  const finish = useCallback(() => {
    clearPendingPlaidLink();
    navigate("/finance", { replace: true });
  }, [navigate]);

  // No usable token (expired, cleared, or another browser): say so and
  // send the user back to start again rather than failing silently.
  useEffect(() => {
    if (pending || handled.current) return;
    handled.current = true;
    toast({
      title: "Bank link expired",
      description: "Open Manage Accounts and connect the bank again.",
      variant: "destructive",
    });
    finish();
  }, [pending, finish]);

  const onSuccess = useCallback(
    async (
      publicToken: string,
      metadata: { institution?: PlaidInstitution | null },
    ) => {
      if (!pending) return;
      await completePlaidLink(
        pending.familyId,
        publicToken,
        metadata.institution,
      );
      finish();
    },
    [pending, finish],
  );

  const { open, ready } = usePlaidLink({
    token: pending?.linkToken ?? null,
    receivedRedirectUri: pending ? receivedRedirectUri : undefined,
    onSuccess,
    onExit: finish,
  });

  useEffect(() => {
    if (!pending || !ready || handled.current) return;
    handled.current = true;
    open();
  }, [pending, ready, open]);

  return null;
}
