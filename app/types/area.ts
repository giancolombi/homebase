// Who owns what at home. An area has one owner, a written "good enough"
// standard, who else helps, and who covers when the owner is away.

export interface Area {
  id: string;
  name: string;
  /** null: nobody owns it yet. */
  ownerId: string | null;
  /** What "good enough" looks like, in the family's own words. */
  standard: string;
  /** Who else helps, for example a cleaner or a grandparent. */
  helper: string;
  /** Who covers when the owner is away. null: nobody yet. */
  coverId: string | null;
  /** What to do when the usual help is away. */
  coverNote: string;
}

export type AreaDraft = Omit<Area, "id">;
