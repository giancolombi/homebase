import { useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, Pencil, Plus, X } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import AreaDialog from "@/components/areas/AreaDialog";
import HelpAwayDialog from "@/components/areas/HelpAwayDialog";
import PageHeader from "@/components/layout/PageHeader";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useAreaActions, useAreas } from "@/hooks/use-areas";
import { useToast } from "@/hooks/use-toast";
import { byOwner, unusedStarters } from "@/lib/areas";
import { awayDays, awayText, comingAway } from "@/lib/helpAway";
import type { Area, HelpAway } from "@/types/area";

const CARD_CLASS = "rounded-lg border border-border bg-card p-4";
const HEADING_CLASS = "text-base font-semibold text-foreground";
const NOTE_CLASS = "break-words text-xs text-muted-foreground";

const countText = (n: number) =>
  n === 0 ? "Nothing yet" : n === 1 ? "1 area" : `${n} areas`;

export default function AreasPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const familyId = useFamilyStore((s) => s.familyId);
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);

  // Areas live on the server so both adults see and change the same list.
  const isDemo = !user || user.id === "demo-user";
  const areasFamilyId = !isDemo ? familyId || null : null;
  const { data: areas, error } = useAreas(areasFamilyId);
  const actions = useAreaActions(areasFamilyId);

  // null: closed. Otherwise the name a new area starts with ("" for blank).
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<Area | null>(null);
  const [removing, setRemoving] = useState<Area | null>(null);
  // Time away for an area's usual help: being added, or about to be removed.
  const [awayFor, setAwayFor] = useState<Area | null>(null);
  const [removingAway, setRemovingAway] = useState<{
    area: Area;
    away: HelpAway;
  } | null>(null);
  const today = format(new Date(), "yyyy-MM-dd");

  // The reader first, as on the work hours page.
  const adults = members
    .filter((m) => m.role === "adult")
    .sort(
      (a, b) => Number(b.id === currentUserId) - Number(a.id === currentUserId),
    );
  const nameOf = (memberId: string | null) => {
    if (!memberId) return null;
    if (memberId === currentUserId) return "You";
    const member = members.find((m) => m.id === memberId);
    return member ? member.name.trim().split(/\s+/)[0] : null;
  };

  const groups = byOwner(
    areas ?? [],
    adults.map((m) => m.id),
  );
  const ideas = unusedStarters(areas ?? []);

  const closeDialog = (open: boolean) => {
    if (open) return;
    setAdding(null);
    setEditing(null);
  };

  const askToDelete = (area: Area) => {
    setEditing(null);
    setRemoving(area);
  };

  const remove = async () => {
    if (!removing) return;
    try {
      await actions.remove.mutateAsync(removing.id);
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Not deleted",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
    setRemoving(null);
  };

  const removeAway = async () => {
    if (!removingAway) return;
    try {
      await actions.removeAway.mutateAsync({
        areaId: removingAway.area.id,
        awayId: removingAway.away.id,
      });
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Not removed",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
    setRemovingAway(null);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Who owns what"
        subtitle="One owner for each area"
        leading={
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="-ml-2 h-11 w-11"
          >
            <Link to="/home" aria-label="Back to Home">
              <ArrowLeft className="h-5 w-5 text-muted-foreground" />
            </Link>
          </Button>
        }
      />
      {error && (
        <div
          role="alert"
          className="border-b border-destructive/20 bg-destructive/10 px-4 py-2 text-xs text-destructive"
        >
          The areas could not be loaded. Check your connection and reload.
        </div>
      )}
      <div className="max-w-4xl flex-1 space-y-4 overflow-y-auto p-4 md:p-6">
        {isDemo ? (
          <p className="text-sm text-muted-foreground">
            Sign in to keep who owns what for your family.
          </p>
        ) : (
          areas && (
            <>
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 break-words text-sm text-muted-foreground">
                  The owner makes sure it happens. Others can still help.
                </p>
                <Button
                  size="sm"
                  onClick={() => setAdding("")}
                  className="min-h-11 shrink-0"
                >
                  <Plus className="h-4 w-4" aria-hidden />
                  Add an area
                </Button>
              </div>

              {areas.length > 0 &&
                groups.map((group) => {
                  const owner = nameOf(group.ownerId);
                  const label = !group.ownerId
                    ? "Areas with no owner"
                    : owner === "You"
                      ? "Your areas"
                      : `${owner}'s areas`;
                  return (
                    <section
                      key={group.ownerId ?? "nobody"}
                      aria-label={label}
                      className={CARD_CLASS}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <h2 className={HEADING_CLASS}>
                          {owner ?? "No one yet"}
                        </h2>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {countText(group.areas.length)}
                        </span>
                      </div>
                      {group.areas.length > 0 && (
                        <ul className="mt-1 divide-y divide-border">
                          {group.areas.map((area) => {
                            const cover = nameOf(area.coverId);
                            return (
                              <li
                                key={area.id}
                                className="flex items-start gap-3 py-2"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <p className="break-words text-sm font-medium text-foreground">
                                    {area.name}
                                  </p>
                                  <p className={NOTE_CLASS}>
                                    {area.standard
                                      ? `Good enough: ${area.standard}`
                                      : "No standard written yet"}
                                  </p>
                                  {area.helper && (
                                    <p className={NOTE_CLASS}>
                                      Help: {area.helper}
                                    </p>
                                  )}
                                  <p className={NOTE_CLASS}>
                                    Cover: {cover ?? "no one yet"}
                                    {area.coverNote && ` · ${area.coverNote}`}
                                  </p>
                                  {area.helper && (
                                    <div data-testid="area-away">
                                      <ul>
                                        {comingAway(area, today).map((away) => (
                                          <li
                                            key={away.id}
                                            className="flex items-center justify-between gap-2"
                                          >
                                            <span className="min-w-0 break-words text-xs font-medium text-foreground">
                                              Help: {awayText(away, today)}
                                            </span>
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              className="h-11 w-11 shrink-0"
                                              aria-label={`Remove time away ${awayDays(away, today)} from ${area.name}`}
                                              onClick={() =>
                                                setRemovingAway({ area, away })
                                              }
                                            >
                                              <X className="h-4 w-4 text-muted-foreground" />
                                            </Button>
                                          </li>
                                        ))}
                                      </ul>
                                      <Button
                                        variant="link"
                                        className="h-auto min-h-11 justify-start whitespace-normal px-0 text-left text-xs"
                                        aria-label={`Add time away for ${area.name}`}
                                        onClick={() => setAwayFor(area)}
                                      >
                                        Add when the help is away
                                      </Button>
                                    </div>
                                  )}
                                </div>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-11 w-11 shrink-0"
                                  aria-label={`Change ${area.name}`}
                                  onClick={() => setEditing(area)}
                                >
                                  <Pencil className="h-4 w-4 text-muted-foreground" />
                                </Button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  );
                })}

              {ideas.length > 0 && (
                <section aria-label="Ideas" className={CARD_CLASS}>
                  <h2 className={HEADING_CLASS}>
                    {areas.length === 0 ? "Start with one" : "Ideas"}
                  </h2>
                  <p className="pt-1 text-sm text-muted-foreground">
                    Tap one to add it, then choose its owner.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ideas.map((idea) => (
                      <Button
                        key={idea}
                        variant="outline"
                        size="sm"
                        className="min-h-11"
                        onClick={() => setAdding(idea)}
                      >
                        {idea}
                      </Button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )
        )}
      </div>

      <AreaDialog
        open={adding !== null || !!editing}
        onOpenChange={closeDialog}
        familyId={areasFamilyId}
        adults={adults}
        readerId={currentUserId}
        area={editing}
        startName={adding ?? ""}
        onDelete={askToDelete}
      />

      <HelpAwayDialog
        area={awayFor}
        onOpenChange={(open) => !open && setAwayFor(null)}
        familyId={areasFamilyId}
        today={today}
      />

      <AlertDialog
        open={!!removingAway}
        onOpenChange={(open) => !open && setRemovingAway(null)}
      >
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this time away?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {removingAway &&
                `${removingAway.area.name}: ${awayDays(removingAway.away, today)}. The area and its cover plan stay as they are.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={removeAway}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this area?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {removing &&
                `${removing.name} and its notes will be deleted for everyone in the family.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={remove}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
