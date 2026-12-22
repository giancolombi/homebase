import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { auth, invite } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { Home, Loader2, AlertTriangle } from "lucide-react";

interface InviteInfo {
  email: string;
  familyName: string;
  memberName: string;
  hasExistingAccount?: boolean;
  currentFamily?: string | null;
  isOwnerOfCurrentFamily?: boolean;
  leaveBlocked?: string | null;
}

export default function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const { user, signOut } = useAuth();

  const [loading, setLoading] = useState(!!token);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    token ? null : "No invite token provided",
  );
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (!token) return;

    invite
      .verify(token)
      .then((info) => {
        setInviteInfo(info);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Invalid or expired invite");
        setLoading(false);
      });
  }, [token]);

  // Already signed in as the invited person: join without a password.
  const handleJoinSignedIn = async () => {
    if (!token) return;
    setSubmitting(true);
    try {
      await invite.accept(token);
      // Reload to get fresh auth state with the new familyId.
      window.location.href = "/";
    } catch (err) {
      toast({
        title: "Could not accept invite",
        description: err.message,
        variant: "destructive",
      });
      setSubmitting(false);
    }
  };

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInfo || !token) return;

    if (password.length < 8) {
      toast({
        title: "Password too short",
        description: "Password must be at least 8 characters",
        variant: "destructive",
      });
      return;
    }

    setSubmitting(true);
    try {
      if (inviteInfo.hasExistingAccount) {
        // Existing user — sign in
        await auth.signIn(inviteInfo.email, password);
      } else {
        // New user — create account
        await auth.signUp(inviteInfo.email, password, inviteInfo.memberName);
      }

      // Accept the invite as the now-authenticated user — handles family
      // switching on the backend.
      await invite.accept(token);

      // Reload to get fresh auth state with new familyId
      window.location.href = "/";
    } catch (err) {
      // If signup says "already exists", try signing in
      if (err.message?.includes("already exists")) {
        try {
          await auth.signIn(inviteInfo.email, password);
          await invite.accept(token);
          window.location.href = "/";
          return;
        } catch (signInErr) {
          toast({
            title: "Could not accept invite",
            description: signInErr.message,
            variant: "destructive",
          });
        }
      } else {
        toast({
          title: "Could not accept invite",
          description: err.message,
          variant: "destructive",
        });
      }
    }
    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col min-h-screen bg-background items-center justify-center px-4">
        <div className="w-full max-w-sm space-y-6 text-center">
          <div className="h-14 w-14 rounded-2xl bg-destructive/10 flex items-center justify-center mx-auto">
            <Home className="h-7 w-7 text-destructive" />
          </div>
          <h1 className="text-xl font-semibold text-foreground">
            Invite Not Valid
          </h1>
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button
            variant="outline"
            onClick={() => (window.location.href = "/")}
          >
            Go to Homebase
          </Button>
        </div>
      </div>
    );
  }

  // Owner of a family they may not leave — cannot join
  if (inviteInfo?.leaveBlocked) {
    return (
      <div className="flex flex-col min-h-screen bg-background items-center justify-center px-4">
        <div className="w-full max-w-sm space-y-6 text-center">
          <div className="h-14 w-14 rounded-2xl bg-amber-500/10 flex items-center justify-center mx-auto">
            <AlertTriangle className="h-7 w-7 text-amber-500" />
          </div>
          <h1 className="text-xl font-semibold text-foreground">
            Cannot Join Family
          </h1>
          <p className="text-sm text-muted-foreground break-words">
            {inviteInfo.leaveBlocked}
          </p>
          <Button
            variant="outline"
            onClick={() => (window.location.href = "/")}
          >
            Go to Homebase
          </Button>
        </div>
      </div>
    );
  }

  const signedInAsInvitee =
    !!user &&
    !!inviteInfo &&
    user.email.toLowerCase() === inviteInfo.email.toLowerCase();

  // Signed in as someone else: the invite belongs to another account.
  if (user && inviteInfo && !signedInAsInvitee) {
    return (
      <div className="flex flex-col min-h-screen bg-background items-center justify-center px-4">
        <div className="w-full max-w-sm space-y-6 text-center">
          <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto">
            <Home className="h-7 w-7 text-primary" />
          </div>
          <h1 className="text-xl font-semibold text-foreground">
            This invite is for someone else
          </h1>
          <p className="text-sm text-muted-foreground break-words">
            It was sent to <strong>{inviteInfo.email}</strong>. You are signed
            in as <strong>{user.email}</strong>.
          </p>
          <div className="flex flex-col gap-2">
            <Button onClick={() => signOut()}>Sign out and continue</Button>
            <Button
              variant="ghost"
              onClick={() => (window.location.href = "/")}
            >
              Go to Homebase
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const joinLabel = submitting
    ? "Joining..."
    : inviteInfo?.currentFamily
      ? "Switch Family & Join"
      : "Accept & Join Family";

  return (
    <div className="flex flex-col min-h-screen bg-background items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center">
            <Home className="h-7 w-7 text-primary" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            You're Invited!
          </h1>
          <p className="text-sm text-muted-foreground">
            Join <strong>{inviteInfo?.familyName}</strong> on Homebase
          </p>
        </div>

        {/* Warning if user already has a family */}
        {inviteInfo?.currentFamily && (
          <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
            <p className="text-xs text-foreground leading-relaxed break-words">
              {inviteInfo.isOwnerOfCurrentFamily ? (
                <>
                  You set up <strong>{inviteInfo.currentFamily}</strong> on your
                  own. Joining <strong>{inviteInfo.familyName}</strong> leaves
                  it behind: nothing in it moves over, and you will not be able
                  to open it again.
                </>
              ) : (
                <>
                  You currently belong to{" "}
                  <strong>{inviteInfo.currentFamily}</strong>. Joining{" "}
                  <strong>{inviteInfo.familyName}</strong> will remove you from
                  your current family.
                </>
              )}
            </p>
          </div>
        )}

        {signedInAsInvitee ? (
          <div className="flex flex-col gap-2">
            <p className="text-center text-sm text-muted-foreground break-words">
              You are signed in as <strong>{inviteInfo?.email}</strong>.
            </p>
            <Button
              className="w-full"
              disabled={submitting}
              onClick={handleJoinSignedIn}
            >
              {joinLabel}
            </Button>
            {inviteInfo?.currentFamily && (
              <Button
                variant="ghost"
                className="w-full text-muted-foreground"
                onClick={() => (window.location.href = "/")}
              >
                Stay in my current family
              </Button>
            )}
          </div>
        ) : (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">
                {inviteInfo?.hasExistingAccount
                  ? "Sign In to Join"
                  : "Create Your Account"}
              </CardTitle>
              <CardDescription>
                {inviteInfo?.hasExistingAccount ? "Sign in" : "Sign up"} as{" "}
                <strong>{inviteInfo?.memberName}</strong> ({inviteInfo?.email})
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAccept} className="space-y-4">
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={inviteInfo?.email || ""}
                    disabled
                    className="bg-muted"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="invite-password">Password</Label>
                  <Input
                    id="invite-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {joinLabel}
                </Button>
                {inviteInfo?.currentFamily && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full text-muted-foreground"
                    onClick={() => (window.location.href = "/")}
                  >
                    Stay in my current family
                  </Button>
                )}
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
