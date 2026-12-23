// A line someone typed in a hurry, waiting for an adult to say yes.

export type CaptureKind = "event" | "task";

export interface Capture {
  id: string;
  /** The words as they were typed. */
  text: string;
  /** The family member who typed it. null when they have since left. */
  createdBy: string | null;
  createdAt: string;
}
