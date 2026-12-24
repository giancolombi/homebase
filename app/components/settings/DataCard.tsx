import { useState } from "react";
import { Download } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { exportData } from "@/lib/api";
import { buildFile, fileName, recordCount, saveFile } from "@/lib/exportFile";

/**
 * A copy of everything the family keeps in Homebase, as one file, for any
 * adult to take whenever they like. Taking a copy changes nothing.
 */
export default function DataCard() {
  const { toast } = useToast();
  const { user } = useAuth();
  const familyId = useFamilyStore((s) => s.familyId);
  const members = useFamilyStore((s) => s.members);
  const currentUserId = useFamilyStore((s) => s.currentUserId);
  const [working, setWorking] = useState(false);
  const [saved, setSaved] = useState<{ name: string; records: number }>();

  const isDemo = !user || user.id === "demo-user";
  const me = members.find((m) => m.id === currentUserId);
  if (isDemo || !familyId || me?.role !== "adult") return null;

  const download = async () => {
    setWorking(true);
    try {
      const copy = await exportData.get(familyId);
      const { memberDietary, foodlabRatings } = useFamilyStore.getState();
      const file = buildFile(copy, { memberDietary, foodlabRatings });
      const name = fileName(new Date());
      saveFile(name, JSON.stringify(file, null, 2));
      setSaved({ name, records: recordCount(file) });
    } catch (e) {
      toast({
        variant: "destructive",
        title: "The copy was not made",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    } finally {
      setWorking(false);
    }
  };

  return (
    <Card data-testid="data-card">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Download className="h-4 w-4 text-primary" aria-hidden="true" />
          Your data
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Download a copy of everything your family keeps in Homebase, as one
          file. Nothing here is changed.
        </p>
        <p className="text-xs text-muted-foreground">
          It leaves out passwords and the keys that link your banks and
          calendars. The file holds your family&apos;s money records, so keep it
          somewhere safe.
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-full sm:w-auto"
          disabled={working}
          onClick={download}
        >
          {working ? "Making your copy…" : "Download a copy"}
        </Button>
        {saved && (
          <p
            role="status"
            data-testid="data-card-saved"
            className="break-words text-xs text-muted-foreground"
          >
            Saved {saved.name} with {saved.records.toLocaleString()} records.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
