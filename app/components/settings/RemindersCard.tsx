import { format } from "date-fns";
import { Bell } from "lucide-react";

import { useFamilyStore } from "@/store/familyStore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { useReminderActions, useReminders } from "@/hooks/use-reminders";
import { useToast } from "@/hooks/use-toast";
import {
  REMINDERS,
  WEEKDAYS,
  deviceTimeZone,
  hourLabel,
  whenText,
} from "@/lib/reminders";
import type { ReminderChoice, ReminderName } from "@/types/reminder";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/**
 * The signed-in adult's own reminders for the weekly sync, the money date
 * and the quarterly review. Everything is off until they turn it on, and
 * nobody can turn one on for someone else.
 */
export default function RemindersCard() {
  const { toast } = useToast();
  const { user } = useAuth();
  const familyId = useFamilyStore((s) => s.familyId);
  const isDemo = !user || user.id === "demo-user";
  const myFamilyId = !isDemo ? familyId || null : null;

  const { data } = useReminders(myFamilyId);
  const { save, test } = useReminderActions(myFamilyId);

  // Nothing to show to someone signed out, or to a child.
  if (!data) return null;

  const change = async (name: ReminderName, next: Partial<ReminderChoice>) => {
    try {
      await save.mutateAsync({
        timeZone: deviceTimeZone(),
        settings: {
          ...data.settings,
          [name]: { ...data.settings[name], ...next },
        },
      });
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Not saved",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
  };

  const sendTest = async () => {
    try {
      const result = await test.mutateAsync();
      toast(
        result.sent
          ? { title: `Test email sent to ${result.to}` }
          : {
              variant: "destructive",
              title: "The test email was not sent",
              description: "Email is not working on this server right now.",
            },
      );
    } catch (e) {
      toast({
        variant: "destructive",
        title: "The test email was not sent",
        description: e instanceof Error ? e.message : "Please try again.",
      });
    }
  };

  const anyOn = REMINDERS.some((r) => data.settings[r.name].on);

  return (
    <Card data-testid="reminders-card">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <Bell className="h-4 w-4 text-muted-foreground" /> Reminders
        </CardTitle>
        <p className="break-words text-xs text-muted-foreground">
          By email to {data.email}. These are yours alone: each adult turns on
          their own.
        </p>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {REMINDERS.map((reminder) => {
            const choice = data.settings[reminder.name];
            const lastSent = data.lastSent[reminder.kind];
            return (
              <li
                key={reminder.name}
                data-testid={`reminder-${reminder.kind}`}
                className="py-1"
              >
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">
                      {reminder.title}
                    </span>
                    <span className="block break-words text-xs text-muted-foreground">
                      {choice.on ? whenText(reminder.name, choice) : "Off"}
                    </span>
                  </span>
                  <Switch
                    aria-label={reminder.title}
                    checked={choice.on}
                    disabled={save.isPending}
                    onCheckedChange={(on) => change(reminder.name, { on })}
                  />
                </label>
                {choice.on && (
                  <div className="grid grid-cols-1 gap-2 pb-2 min-[360px]:grid-cols-2">
                    <Select
                      value={String(choice.weekday)}
                      onValueChange={(value) =>
                        change(reminder.name, { weekday: Number(value) })
                      }
                    >
                      <SelectTrigger
                        aria-label={`${reminder.title} day`}
                        className="min-h-11"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WEEKDAYS.map((day, weekday) => (
                          <SelectItem key={day} value={String(weekday)}>
                            {day}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={String(choice.hour)}
                      onValueChange={(value) =>
                        change(reminder.name, { hour: Number(value) })
                      }
                    >
                      <SelectTrigger
                        aria-label={`${reminder.title} time`}
                        className="min-h-11"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {HOURS.map((hour) => (
                          <SelectItem key={hour} value={String(hour)}>
                            {hourLabel(hour)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {lastSent && (
                  <p className="pb-2 text-xs text-muted-foreground">
                    Last sent {format(new Date(lastSent), "EEE, MMM d")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
          <p className="min-w-0 break-words text-xs text-muted-foreground">
            {anyOn && data.timeZone
              ? `Times are in ${data.timeZone.replace(/_/g, " ")}. A reminder is skipped when the thing is already done.`
              : "Nothing is sent until you turn one on."}
          </p>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={test.isPending}
            onClick={sendTest}
          >
            Send me a test email
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
