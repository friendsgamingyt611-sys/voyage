/**
 * Official PeerTube default category ID <-> label mapping.
 * IDs match PeerTube's REST API `categoryOneOf` parameter and Sepia Search.
 */
export const PEERTUBE_CATEGORY_LIST = [
  { id: 1, label: 'Music' },
  { id: 2, label: 'Films' },
  { id: 3, label: 'Vehicles' },
  { id: 4, label: 'Art' },
  { id: 5, label: 'Sports' },
  { id: 6, label: 'Travels' },
  { id: 7, label: 'Gaming' },
  { id: 8, label: 'People' },
  { id: 9, label: 'Comedy' },
  { id: 10, label: 'Entertainment' },
  { id: 11, label: 'News & Politics' },
  { id: 12, label: 'How To' },
  { id: 13, label: 'Education' },
  { id: 14, label: 'Activism' },
  { id: 15, label: 'Science & Technology' },
  { id: 16, label: 'Animals' },
  { id: 17, label: 'Kids' },
  { id: 18, label: 'Food' },
] as const;

export const CATEGORY_ID_TO_LABEL: ReadonlyMap<number, string> = new Map(
  PEERTUBE_CATEGORY_LIST.map((c) => [c.id, c.label]),
);

export const CATEGORY_LABEL_TO_ID: ReadonlyMap<string, number> = new Map(
  PEERTUBE_CATEGORY_LIST.map((c) => [c.label.toLowerCase(), c.id]),
);

export function resolveCategoryId(input?: string | number | null): number | null {
  if (input == null || input === '') return null;
  if (typeof input === 'number') {
    return CATEGORY_ID_TO_LABEL.has(input) ? input : null;
  }
  const asNum = Number(input);
  if (Number.isInteger(asNum) && CATEGORY_ID_TO_LABEL.has(asNum)) {
    return asNum;
  }
  return CATEGORY_LABEL_TO_ID.get(input.trim().toLowerCase()) ?? null;
}

export function resolveCategoryLabel(
  raw: { id?: number | null; label?: string | null } | number | null | undefined,
): { id: number | null; label: string } {
  if (typeof raw === 'number') {
    return { id: raw, label: CATEGORY_ID_TO_LABEL.get(raw) ?? '' };
  }
  if (!raw) return { id: null, label: '' };
  const id = typeof raw.id === 'number' ? raw.id : null;
  const known = id !== null ? CATEGORY_ID_TO_LABEL.get(id) : undefined;
  const label =
    known ?? (raw.label && raw.label.toLowerCase() !== 'unknown' ? raw.label : '');
  return { id, label };
}
