import { format } from "date-fns";

/** What the server sends: every record the family keeps there. */
export interface ServerCopy {
  app: string;
  version: number;
  exportedAt: string;
  schema: string | null;
  records: number;
  leftOut: string[];
  data: Record<string, unknown[]>;
}

/** What only this browser holds, so only this browser can add it. */
export interface DeviceOnly {
  memberDietary: Record<string, unknown>;
  foodlabRatings: unknown[];
}

export interface ExportFile extends ServerCopy {
  thisDevice: DeviceOnly & { note: string };
}

/** The name the copy is saved under, by the day it was made. */
export function fileName(day: Date): string {
  return `homebase-${format(day, "yyyy-MM-dd")}.json`;
}

/** The server's copy plus what is kept only in this browser. */
export function buildFile(copy: ServerCopy, device: DeviceOnly): ExportFile {
  return {
    ...copy,
    thisDevice: {
      note: "Kept only in the browser this copy was made from: each person's food restrictions and recipe ratings.",
      memberDietary: device.memberDietary ?? {},
      foodlabRatings: device.foodlabRatings ?? [],
    },
  };
}

/** How many records a file holds, counting what came from this browser. */
export function recordCount(file: ExportFile): number {
  return (
    file.records +
    Object.keys(file.thisDevice.memberDietary).length +
    file.thisDevice.foodlabRatings.length
  );
}

/** Hand a file to the browser to save. */
export function saveFile(name: string, contents: string): void {
  const url = URL.createObjectURL(
    new Blob([contents], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Let the browser start saving before the address stops working.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
