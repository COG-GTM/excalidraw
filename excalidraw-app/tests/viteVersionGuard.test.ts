import fs from "fs";
import path from "path";

// CVE-2025-31125: Vite dev server `?inline&import` / `?raw?import` file disclosure.
// Fixed in 4.5.11, 5.4.16, 6.0.13, 6.1.3, 6.2.4 (6.3+ ships the fix).
const PATCHED_BY_MINOR: Record<string, string> = {
  "4.5": "4.5.11",
  "5.4": "5.4.16",
  "6.0": "6.0.13",
  "6.1": "6.1.3",
  "6.2": "6.2.4",
};

const parse = (version: string) =>
  version.split("-")[0].split(".").map(Number) as [number, number, number];

const compare = (a: string, b: string) => {
  const [pa, pb] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) {
      return pa[i] - pb[i];
    }
  }
  // a prerelease sorts before its release
  return Number(!a.includes("-")) - Number(!b.includes("-"));
};

const isPatched = (version: string) => {
  const [major, minor] = parse(version);
  const fixed = PATCHED_BY_MINOR[`${major}.${minor}`];
  if (fixed) {
    return compare(version, fixed) >= 0;
  }
  return (
    (major > 6 || (major === 6 && minor >= 3)) &&
    compare(version, `${major}.${minor}.0`) >= 0
  );
};

const lockedViteVersions = () => {
  const lockfile = fs.readFileSync(
    path.resolve(__dirname, "../../yarn.lock"),
    "utf8",
  );
  return lockfile
    .split(/\n(?=\S)/)
    .filter((block) => /^"?vite@/.test(block))
    .map((block) => block.match(/^\s+version "([^"]+)"/m)![1]);
};

describe("vite version guard (CVE-2025-31125)", () => {
  it("only locks patched vite versions", () => {
    const versions = lockedViteVersions();
    expect(versions.length).toBeGreaterThan(0);
    expect(versions.filter((version) => !isPatched(version))).toEqual([]);
  });

  it("pins a patched vite in the root package.json", () => {
    const { devDependencies } = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, "../../package.json"), "utf8"),
    );
    expect(isPatched(devDependencies.vite)).toBe(true);
  });

  it("flags known vulnerable versions", () => {
    expect(
      [
        "4.5.10",
        "5.0.12",
        "5.4.15",
        "5.4.16-beta.0",
        "6.0.12",
        "6.1.2",
        "6.2.0",
        "6.2.3",
        "6.3.0-beta.0",
      ].some(isPatched),
    ).toBe(false);
    expect(["4.5.11", "5.4.16", "6.2.4", "6.3.0"].every(isPatched)).toBe(true);
  });
});
