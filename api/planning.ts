import { Router, type Response } from "express";
import { requireAuth, type AuthRequest } from "./auth.js";
import pool from "./db.js";
import { resolveFamilyId } from "./lib/familyAuth.js";

// Saved planning records for the family money dashboard. One generic
// resource: each item has a `kind` and a JSON `data` object whose shape the
// frontend owns (app/types/planning.ts). See migration 013.

const router = Router();
router.use(requireAuth);

export const PLAN_ITEM_KINDS = [
  "goal",
  "budget",
  "planned_cost",
  "protection",
  "account_meta",
  "setting",
  "snapshot",
] as const;

export type PlanItemKind = (typeof PLAN_ITEM_KINDS)[number];

// express.json() caps the whole body at 100kb; keep data under that.
const MAX_DATA_BYTES = 90_000;

interface PlanItemRow {
  id: string;
  kind: string;
  data: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

function rowToDTO(row: PlanItemRow) {
  return {
    id: row.id,
    kind: row.kind,
    data: row.data ?? {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function isPlanItemKind(value: unknown): value is PlanItemKind {
  return (
    typeof value === "string" &&
    (PLAN_ITEM_KINDS as readonly string[]).includes(value)
  );
}

/** Returns an error message, or null when `data` is acceptable. */
export function validatePlanData(data: unknown): string | null {
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return "data must be an object";
  }
  if (JSON.stringify(data).length > MAX_DATA_BYTES) {
    return "data is too large";
  }
  return null;
}

// GET /api/planning/items?familyId=...&kind=...
router.get("/items", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const kind = req.query.kind;
  if (kind !== undefined && !isPlanItemKind(kind)) {
    res.status(400).json({ error: "Unknown kind" });
    return;
  }
  try {
    const r = kind
      ? await pool.query(
          `SELECT id, kind, data, created_at, updated_at
             FROM finance_plan_items
            WHERE family_id = $1 AND kind = $2
            ORDER BY created_at ASC`,
          [familyId, kind],
        )
      : await pool.query(
          `SELECT id, kind, data, created_at, updated_at
             FROM finance_plan_items
            WHERE family_id = $1
            ORDER BY created_at ASC`,
          [familyId],
        );
    res.json(r.rows.map(rowToDTO));
  } catch (err) {
    console.error("List plan items error:", err);
    res.status(500).json({ error: "Failed to load planning data" });
  }
});

// POST /api/planning/items { familyId, kind, data }
router.post("/items", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const { kind, data } = (req.body ?? {}) as { kind?: unknown; data?: unknown };
  if (!isPlanItemKind(kind)) {
    res.status(400).json({ error: "Unknown kind" });
    return;
  }
  const problem = validatePlanData(data);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  try {
    const r = await pool.query(
      `INSERT INTO finance_plan_items (family_id, kind, data)
       VALUES ($1, $2, $3)
       RETURNING id, kind, data, created_at, updated_at`,
      [familyId, kind, JSON.stringify(data)],
    );
    res.status(201).json(rowToDTO(r.rows[0]));
  } catch (err) {
    console.error("Create plan item error:", err);
    res.status(500).json({ error: "Failed to save" });
  }
});

// PUT /api/planning/items/:id { familyId, data } — replaces data
router.put("/items/:id", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  const { data } = (req.body ?? {}) as { data?: unknown };
  const problem = validatePlanData(data);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  try {
    const r = await pool.query(
      `UPDATE finance_plan_items
          SET data = $1, updated_at = now()
        WHERE id = $2 AND family_id = $3
        RETURNING id, kind, data, created_at, updated_at`,
      [JSON.stringify(data), req.params.id, familyId],
    );
    if (r.rows.length === 0) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(rowToDTO(r.rows[0]));
  } catch (err) {
    console.error("Update plan item error:", err);
    res.status(500).json({ error: "Failed to save" });
  }
});

// DELETE /api/planning/items/:id?familyId=...
router.delete("/items/:id", async (req: AuthRequest, res: Response) => {
  const familyId = await resolveFamilyId(req, res);
  if (!familyId) return;
  try {
    const r = await pool.query(
      `DELETE FROM finance_plan_items WHERE id = $1 AND family_id = $2`,
      [req.params.id, familyId],
    );
    if (r.rowCount === 0) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("Delete plan item error:", err);
    res.status(500).json({ error: "Failed to delete" });
  }
});

export default router;
