import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { resolveFamilyId } from "./lib/familyAuth.js";
import { dateOnly } from "./lib/dates.js";
import {
  MAX_RATINGS,
  cleanDietary,
  cleanRating,
  type Dietary,
  type Rating,
} from "./lib/foodPrefs.js";

// Each person's food restrictions and the family's recipe ratings. They used
// to live in one browser; kept here, both phones show the same ones.

const router = Router();
router.use(requireAuth);

async function dietaryOf(familyId: string): Promise<Record<string, Dietary>> {
  const r = await pool.query(
    `SELECT member_id, restrictions FROM member_dietary WHERE family_id = $1`,
    [familyId],
  );
  const out: Record<string, Dietary> = {};
  for (const row of r.rows) {
    const kept = cleanDietary(row.restrictions);
    if (kept) out[row.member_id] = kept;
  }
  return out;
}

async function ratingsOf(familyId: string): Promise<Rating[]> {
  const r = await pool.query(
    `SELECT id, member_id, dish, rating, version, notes, rated_on
     FROM recipe_ratings WHERE family_id = $1 ORDER BY created_at, id`,
    [familyId],
  );
  return r.rows.map((row) => ({
    id: row.id,
    dish: row.dish,
    rating: row.rating,
    version: row.version,
    memberId: row.member_id,
    notes: row.notes,
    date: dateOnly(row.rated_on) ?? "",
  }));
}

async function memberIdsOf(familyId: string): Promise<Set<string>> {
  const r = await pool.query(
    `SELECT id FROM family_members WHERE family_id = $1`,
    [familyId],
  );
  return new Set(r.rows.map((row) => row.id as string));
}

// GET /api/food?familyId=...
router.get("/", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    res.json({
      dietary: await dietaryOf(familyId),
      ratings: await ratingsOf(familyId),
    });
  } catch (err) {
    console.error("List food settings error:", (err as Error).message);
    res.status(500).json({ error: "Failed to load food settings" });
  }
});

// PUT /api/food/dietary { familyId, dietary: { [memberId]: restrictions } }
// Saves the people of this family that were sent and answers with everyone's.
router.put("/dietary", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const sent = req.body?.dietary;
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) {
    res.status(400).json({ error: "Send the food restrictions to save" });
    return;
  }
  try {
    const members = await memberIdsOf(familyId);
    for (const [memberId, value] of Object.entries(sent)) {
      const kept = cleanDietary(value);
      // Someone who is not in this family is left out, not an error: a phone
      // may still hold a person who has since been removed.
      if (!kept || !members.has(memberId)) continue;
      await pool.query(
        `INSERT INTO member_dietary
           (member_id, family_id, restrictions, updated_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (member_id) DO UPDATE
           SET restrictions = EXCLUDED.restrictions,
               updated_by = EXCLUDED.updated_by,
               updated_at = now()`,
        [memberId, familyId, JSON.stringify(kept), req.user!.id],
      );
    }
    res.json({ dietary: await dietaryOf(familyId) });
  } catch (err) {
    console.error("Save food restrictions error:", (err as Error).message);
    res.status(500).json({ error: "Failed to save the food restrictions" });
  }
});

// POST /api/food/ratings { familyId, ratings: [...] }
// Adds the ratings that are not here yet and answers with all of them.
router.post("/ratings", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const sent = req.body?.ratings;
  if (!Array.isArray(sent) || sent.length > MAX_RATINGS) {
    res.status(400).json({ error: "Send the ratings to save" });
    return;
  }
  try {
    const members = await memberIdsOf(familyId);
    for (const value of sent) {
      const kept = cleanRating(value);
      if (!kept) continue;
      await pool.query(
        `INSERT INTO recipe_ratings
           (id, family_id, member_id, dish, rating, version, notes, rated_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          kept.id,
          familyId,
          kept.memberId && members.has(kept.memberId) ? kept.memberId : null,
          kept.dish,
          kept.rating,
          kept.version,
          kept.notes,
          kept.date,
        ],
      );
    }
    res.status(201).json({ ratings: await ratingsOf(familyId) });
  } catch (err) {
    console.error("Save ratings error:", (err as Error).message);
    res.status(500).json({ error: "Failed to save the ratings" });
  }
});

export default router;
