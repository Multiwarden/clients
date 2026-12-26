/**
 * Multiwarden: the order of "All items" in the popup. Bitwarden only sorts by name; people asked
 * for newest first since 2018 (community.bitwarden.com/t/2484), to rotate old passwords and find
 * what they just saved.
 */
export const ItemSort = Object.freeze({
  Name: "name",
  Modified: "modified",
  Created: "created",
  LastUsed: "lastUsed",
} as const);
export type ItemSort = (typeof ItemSort)[keyof typeof ItemSort];

export const ITEM_SORT_OPTIONS: readonly { value: ItemSort; labelKey: string }[] = [
  { value: ItemSort.Name, labelKey: "multiwardenSortName" },
  { value: ItemSort.Modified, labelKey: "multiwardenSortModified" },
  { value: ItemSort.Created, labelKey: "multiwardenSortCreated" },
  { value: ItemSort.LastUsed, labelKey: "multiwardenSortLastUsed" },
];

/** The fields the sort reads, present on both `CipherView` and the SDK's `CipherListView`. */
type Sortable = {
  name?: string | null;
  revisionDate?: Date | string | null;
  creationDate?: Date | string | null;
  localData?: { lastUsedDate?: Date | string | number | null } | null;
};

function time(value: Date | string | number | null | undefined): number {
  if (value == null) {
    return 0;
  }
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function sortTime(item: Sortable, sort: ItemSort): number {
  switch (sort) {
    case ItemSort.Modified:
      return time(item.revisionDate);
    case ItemSort.Created:
      return time(item.creationDate);
    case ItemSort.LastUsed:
      return time(item.localData?.lastUsedDate);
    default:
      return 0;
  }
}

/** Compares two items for `sort`: newest first for the date orders, ties by name. */
export function compareItems(a: Sortable, b: Sortable, sort: ItemSort): number {
  if (sort !== ItemSort.Name) {
    const diff = sortTime(b, sort) - sortTime(a, sort);
    if (diff !== 0) {
      return diff;
    }
  }
  return (a.name ?? "").localeCompare(b.name ?? "");
}

/** `items` in the order of `sort`; untouched for the name order, which Bitwarden already uses. */
export function sortItems<T extends Sortable>(items: T[], sort: ItemSort): T[] {
  return sort === ItemSort.Name ? items : [...items].sort((a, b) => compareItems(a, b, sort));
}

/**
 * `rows` with the rows `inSection` reordered by `sort` among themselves; every other row keeps its
 * place. With the name order the rows are returned untouched (Bitwarden already sorts by name).
 */
export function sortSectionRows<R>(
  rows: readonly R[],
  sort: ItemSort,
  inSection: (row: R) => boolean,
  itemOf: (row: R) => Sortable,
): R[] {
  if (sort === ItemSort.Name) {
    return rows as R[];
  }
  const sorted = rows.filter(inSection).sort((a, b) => compareItems(itemOf(a), itemOf(b), sort));
  let next = 0;
  return rows.map((row) => (inSection(row) ? sorted[next++] : row));
}
