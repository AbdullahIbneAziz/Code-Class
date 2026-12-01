export type TestFormState =
  | { ok: true; id: string }
  | { ok: false; message: string; zoneChoice?: ("visibleFrom" | "start" | "end")[] }
  | null;
