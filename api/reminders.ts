import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { APP_URL } from "./lib/config.js";
import { sendReminderEmail } from "./lib/email.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import {
  MESSAGES,
  anyOn,
  checkSettings,
  dueNow,
  lastMonthOf,
  weekStartOf,
  withDefaults,
  type Due,
  type ReminderKind,
} from "./lib/reminders.js";
import { isTimeZone, wallClock } from "./lib/zonedTime.js";

// Reminders for the planning rhythm, by email. Each adult reads and changes
// only their own; there is no way to set someone else's. Nothing is sent
// until that adult turns a reminder on.

const router = Router();

router.use(requireAuth);

interface Me {
  memberId: string;
  email: string;
}

/** The signed-in adult's own place in this family, or an answer saying no. */
async function adultOf(
  req: AuthRequest,
  res: Response,
  familyId: string,
): Promise<Me | null> {
  const r = await pool.query(
    `SELECT fm.id, fm.role, u.email
     FROM family_members fm JOIN users u ON u.id = fm.user_id
     WHERE fm.family_id = $1 AND fm.user_id = $2 LIMIT 1`,
    [familyId, req.user!.id],
  );
  const row = r.rows[0] as
    | { id: string; role: string; email: string }
    | undefined;
  if (!row || row.role !== "adult") {
    res.status(403).json({ error: "Only an adult can set reminders" });
    return null;
  }
  return { memberId: row.id, email: row.email };
}

async function read(me: Me) {
  const saved = await pool.query(
    `SELECT time_zone, settings FROM reminder_settings WHERE member_id = $1`,
    [me.memberId],
  );
  const sends = await pool.query(
    `SELECT kind, max(sent_at) AS sent_at FROM reminder_sends
     WHERE member_id = $1 AND kind <> 'test' GROUP BY kind`,
    [me.memberId],
  );
  const lastSent: Partial<Record<ReminderKind, string>> = {};
  for (const row of sends.rows as { kind: ReminderKind; sent_at: string }[])
    lastSent[row.kind] = row.sent_at;
  return {
    email: me.email,
    timeZone: (saved.rows[0]?.time_zone as string | undefined) ?? null,
    settings: withDefaults(saved.rows[0]?.settings),
    lastSent,
  };
}

// GET /api/reminders?familyId=...  My own reminders.
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const me = await adultOf(req, res, familyId);
    if (!me) return;
    res.json(await read(me));
  } catch (err) {
    console.error("Read reminders error:", err);
    res.status(500).json({ error: "Failed to load reminders" });
  }
});

// PUT /api/reminders  { familyId, timeZone, settings }  Change my own.
router.put("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const body = req.body as { timeZone?: unknown; settings?: unknown };
  const settings = checkSettings(body.settings);
  if (!settings.ok) {
    res.status(400).json({ error: settings.error });
    return;
  }
  if (!isTimeZone(body.timeZone)) {
    res.status(400).json({ error: "That time zone is not known" });
    return;
  }
  try {
    const me = await adultOf(req, res, familyId);
    if (!me) return;
    await pool.query(
      `INSERT INTO reminder_settings
         (member_id, family_id, time_zone, settings, any_on)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (member_id) DO UPDATE SET
         time_zone = EXCLUDED.time_zone, settings = EXCLUDED.settings,
         any_on = EXCLUDED.any_on, updated_at = now()`,
      [
        me.memberId,
        familyId,
        body.timeZone,
        JSON.stringify(settings.value),
        anyOn(settings.value),
      ],
    );
    res.json(await read(me));
  } catch (err) {
    console.error("Save reminders error:", err);
    res.status(500).json({ error: "Failed to save reminders" });
  }
});

// POST /api/reminders/test  { familyId }
// Sends one test email to me, at most once a minute.
router.post("/test", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const me = await adultOf(req, res, familyId);
    if (!me) return;
    const minute = new Date().toISOString().slice(0, 16);
    const claimed = await pool.query(
      `INSERT INTO reminder_sends (member_id, kind, due_key)
       VALUES ($1, 'test', $2)
       ON CONFLICT (member_id, kind, due_key) DO NOTHING RETURNING id`,
      [me.memberId, minute],
    );
    if (claimed.rowCount === 0) {
      res
        .status(429)
        .json({ error: "A test was just sent. Try again in a minute." });
      return;
    }
    const { sent } = await send(me.email, "test");
    await pool.query(`UPDATE reminder_sends SET delivered = $2 WHERE id = $1`, [
      claimed.rows[0].id,
      sent,
    ]);
    res.json({ sent, to: me.email });
  } catch (err) {
    console.error("Test reminder error:", err);
    res.status(500).json({ error: "Failed to send the test" });
  }
});

const send = (to: string, kind: ReminderKind | "test") => {
  const message = MESSAGES[kind];
  return sendReminderEmail({
    to,
    subject: message.subject,
    line: message.line,
    button: message.button,
    url: `${APP_URL}${message.path}`,
    settingsUrl: `${APP_URL}/settings`,
  });
};

/** True when the family has already done what the reminder is for. */
async function alreadyDone(familyId: string, due: Due, day: string) {
  if (due.kind === "weekly_sync") {
    const r = await pool.query(
      `SELECT 1 FROM weekly_syncs WHERE family_id = $1 AND week_start = $2`,
      [familyId, weekStartOf(day)],
    );
    return r.rowCount !== 0;
  }
  if (due.kind === "money_date") {
    const r = await pool.query(
      `SELECT 1 FROM money_dates WHERE family_id = $1 AND month = $2`,
      [familyId, lastMonthOf(day)],
    );
    return r.rowCount !== 0;
  }
  const [year, quarter] = due.key.split("-Q");
  const r = await pool.query(
    `SELECT 1 FROM quarterly_reviews
     WHERE family_id = $1 AND year = $2 AND quarter = $3
       AND done_at IS NOT NULL`,
    [familyId, Number(year), Number(quarter)],
  );
  return r.rowCount !== 0;
}

interface SettingsRow {
  member_id: string;
  family_id: string;
  time_zone: string;
  settings: unknown;
  email: string;
}

/**
 * Sends every reminder that is due and has not gone out. Safe to run often
 * and from more than one server: a reminder is claimed in the database
 * before it is sent, so it goes out once.
 */
export async function runReminders(now = new Date()): Promise<number> {
  const rows = await pool.query(
    `SELECT rs.member_id, rs.family_id, rs.time_zone, rs.settings, u.email
     FROM reminder_settings rs
     JOIN family_members fm ON fm.id = rs.member_id AND fm.role = 'adult'
     JOIN users u ON u.id = fm.user_id
     WHERE rs.any_on`,
  );
  let sentCount = 0;
  for (const row of rows.rows as SettingsRow[]) {
    if (!isTimeZone(row.time_zone)) continue;
    const clock = wallClock(now, row.time_zone);
    for (const due of dueNow(withDefaults(row.settings), clock)) {
      if (await alreadyDone(row.family_id, due, clock.date)) continue;
      const claimed = await pool.query(
        `INSERT INTO reminder_sends (member_id, kind, due_key)
         VALUES ($1, $2, $3)
         ON CONFLICT (member_id, kind, due_key) DO NOTHING RETURNING id`,
        [row.member_id, due.kind, due.key],
      );
      if (claimed.rowCount === 0) continue;
      const id = claimed.rows[0].id as string;
      try {
        const { sent } = await send(row.email, due.kind);
        await pool.query(
          `UPDATE reminder_sends SET delivered = $2 WHERE id = $1`,
          [id, sent],
        );
        sentCount += 1;
      } catch (err) {
        // Give the claim back so the next check tries again.
        await pool.query(`DELETE FROM reminder_sends WHERE id = $1`, [id]);
        console.error("Reminder send error:", err);
      }
    }
  }
  return sentCount;
}

/** How often the server looks for due reminders. */
const CHECK_SECONDS = Math.max(
  1,
  Number(process.env.REMINDER_CHECK_SECONDS) || 60,
);

/** Starts the regular check. Called once, when the server starts. */
export function startReminders() {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runReminders();
    } catch (err) {
      console.error("Reminder check error:", err);
    } finally {
      running = false;
    }
  }, CHECK_SECONDS * 1000);
  timer.unref();
}

export default router;
