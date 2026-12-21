// Plaid Link helpers shared by the Manage Accounts dialog and the OAuth
// return handler.
//
// OAuth institutions (Chase, Capital One, Wells Fargo, …) can send the
// browser away to the bank and back to PLAID_REDIRECT_URI with
// `?oauth_state_id=…`. The SPA reloads on that return, so the in-memory
// link token is gone. Plaid requires Link to be re-opened with the SAME
// link token plus the full redirect URL, so the token is parked in
// localStorage for the round trip.
//
// This module must stay free of `react-plaid-link` imports — it is loaded
// in the main bundle, while Plaid Link itself is lazy-loaded.

import { plaid } from "@/lib/api";
import { pullAllData } from "@/lib/sync";
import { useFamilyStore } from "@/store/familyStore";
import { toast } from "@/hooks/use-toast";

const PENDING_LINK_KEY = "homebase-plaid-pending-link";

// Used only when the server response carries no expiration.
const FALLBACK_TTL_MS = 30 * 60 * 1000;

export interface PendingPlaidLink {
  linkToken: string;
  familyId: string;
  /** Epoch milliseconds after which the link token is no longer usable. */
  expiresAt: number;
}

export interface PlaidInstitution {
  institution_id: string;
  name: string;
}

/** Park the link token so Link can be resumed after an OAuth redirect. */
export function savePendingPlaidLink(
  linkToken: string,
  familyId: string,
  expiration?: string | null,
): void {
  const parsed = expiration ? Date.parse(expiration) : NaN;
  const pending: PendingPlaidLink = {
    linkToken,
    familyId,
    expiresAt: Number.isFinite(parsed) ? parsed : Date.now() + FALLBACK_TTL_MS,
  };
  try {
    localStorage.setItem(PENDING_LINK_KEY, JSON.stringify(pending));
  } catch (err) {
    // Storage full or blocked: Link still works without a redirect.
    console.warn("Could not save pending Plaid link:", err);
  }
}

/** The parked link token, or null when missing, malformed or expired. */
export function readPendingPlaidLink(): PendingPlaidLink | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PENDING_LINK_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const pending = JSON.parse(raw) as Partial<PendingPlaidLink>;
    if (
      typeof pending.linkToken !== "string" ||
      typeof pending.familyId !== "string" ||
      typeof pending.expiresAt !== "number" ||
      pending.expiresAt <= Date.now()
    ) {
      clearPendingPlaidLink();
      return null;
    }
    return pending as PendingPlaidLink;
  } catch {
    clearPendingPlaidLink();
    return null;
  }
}

export function clearPendingPlaidLink(): void {
  try {
    localStorage.removeItem(PENDING_LINK_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}

/** True when the URL is Plaid's OAuth return (`?oauth_state_id=…`). */
export function isPlaidOAuthReturn(search: string): boolean {
  return new URLSearchParams(search).has("oauth_state_id");
}

/**
 * Swap Link's public token for a stored item, then refresh the local store.
 * Toasts the outcome; resolves true on success.
 */
export async function completePlaidLink(
  familyId: string,
  publicToken: string,
  institution?: PlaidInstitution | null,
): Promise<boolean> {
  try {
    const result = await plaid.exchange(
      familyId,
      publicToken,
      institution
        ? { institution_id: institution.institution_id, name: institution.name }
        : undefined,
    );
    // The same login again: the server kept the first connection.
    if (result.added === 0) {
      toast({
        title: "Already connected",
        description: institution?.name
          ? institution.name + " is already linked, so nothing was added."
          : "These accounts are already linked, so nothing was added.",
      });
      return true;
    }
    toast({
      title: "Bank connected",
      description: institution?.name
        ? `Pulled accounts from ${institution.name}.`
        : "Accounts and transactions synced.",
    });
    await pullAllData(familyId, (patch) => useFamilyStore.setState(patch));
    return true;
  } catch (err) {
    toast({
      title: "Bank link failed",
      description: (err as Error).message,
      variant: "destructive",
    });
    return false;
  }
}
