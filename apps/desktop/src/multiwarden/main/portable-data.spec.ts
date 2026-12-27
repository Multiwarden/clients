import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import { portableDataPath } from "./portable-data";

describe("portableDataPath", () => {
  let folder: string;
  const at = (...parts: string[]) => path.join(folder, ...parts);

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "multiwarden-portable-"));
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it("uses its own folder on a new installation", () => {
    expect(portableDataPath(folder)).toBe(at("multiwarden-appdata"));
  });

  it("copies the data of the shared folder once, and leaves the original", () => {
    fs.mkdirSync(at("bitwarden-appdata", "Cache"), { recursive: true });
    fs.writeFileSync(at("bitwarden-appdata", "data.json"), "old");
    fs.writeFileSync(at("bitwarden-appdata", "Cache", "x"), "x");

    expect(portableDataPath(folder)).toBe(at("multiwarden-appdata"));
    expect(fs.readFileSync(at("multiwarden-appdata", "data.json"), "utf8")).toBe("old");
    expect(fs.existsSync(at("multiwarden-appdata", "Cache"))).toBe(false);
    expect(fs.existsSync(at("bitwarden-appdata", "data.json"))).toBe(true);

    fs.writeFileSync(at("multiwarden-appdata", "data.json"), "new");
    expect(portableDataPath(folder)).toBe(at("multiwarden-appdata"));
    expect(fs.readFileSync(at("multiwarden-appdata", "data.json"), "utf8")).toBe("new");
  });

  it("starts over when an earlier copy was cut off", () => {
    fs.mkdirSync(at("bitwarden-appdata"));
    fs.writeFileSync(at("bitwarden-appdata", "data.json"), "old");
    fs.mkdirSync(at("multiwarden-appdata.copying"));
    fs.writeFileSync(at("multiwarden-appdata.copying", "stale"), "");

    expect(portableDataPath(folder)).toBe(at("multiwarden-appdata"));
    expect(fs.readdirSync(at("multiwarden-appdata"))).toEqual(["data.json"]);
  });

  it("keeps the shared folder in use when copying fails", () => {
    fs.mkdirSync(at("bitwarden-appdata"));
    const copy = jest.spyOn(fs, "cpSync").mockImplementation(() => {
      throw new Error("disk full");
    });

    expect(portableDataPath(folder)).toBe(at("bitwarden-appdata"));

    copy.mockRestore();
  });
});
