import { compareItems, ItemSort, sortItems, sortSectionRows } from "./item-sort";

describe("Multiwarden item sort", () => {
  const old = { name: "B", revisionDate: "2024-01-01", creationDate: "2020-01-01" };
  const recent = { name: "A", revisionDate: "2026-11-01", creationDate: "2019-01-01" };
  const used = {
    name: "C",
    revisionDate: "2023-01-01",
    localData: { lastUsedDate: 1764000000000 },
  };

  it("puts the most recently modified first", () => {
    expect([old, recent].sort((a, b) => compareItems(a, b, ItemSort.Modified))[0]).toBe(recent);
  });

  it("puts the most recently created first", () => {
    expect([recent, old].sort((a, b) => compareItems(a, b, ItemSort.Created))[0]).toBe(old);
  });

  it("puts the most recently used first and never-used items last", () => {
    const sorted = [old, used, recent].sort((a, b) => compareItems(a, b, ItemSort.LastUsed));
    expect(sorted[0]).toBe(used);
    expect(sorted.slice(1)).toEqual([recent, old]);
  });

  it("sorts a copy of the items, and leaves them untouched for the name order", () => {
    const items = [old, recent];
    expect(sortItems(items, ItemSort.Modified)).toEqual([recent, old]);
    expect(items).toEqual([old, recent]);
    expect(sortItems(items, ItemSort.Name)).toBe(items);
  });

  it("reorders only the rows of the section", () => {
    const rows = [
      { section: "favorites", item: old },
      { section: "all", item: old },
      { section: "all", item: recent },
    ];
    const result = sortSectionRows(
      rows,
      ItemSort.Modified,
      (r) => r.section === "all",
      (r) => r.item,
    );
    expect(result.map((r) => [r.section, r.item.name])).toEqual([
      ["favorites", "B"],
      ["all", "A"],
      ["all", "B"],
    ]);
  });

  it("leaves rows untouched for the name order", () => {
    const rows = [{ item: old }, { item: recent }];
    expect(
      sortSectionRows(
        rows,
        ItemSort.Name,
        () => true,
        (r) => r.item,
      ),
    ).toBe(rows);
  });
});
