import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

// CVE-2026-140009: ws memory exhaustion, fixed per major in these releases
const WS_FIXED_VERSIONS: Record<number, [number, number, number]> = {
  5: [5, 2, 8],
  6: [6, 2, 7],
  7: [7, 5, 14],
  8: [8, 23, 0],
};

const LOCKFILES = ["yarn.lock", "dev-docs/yarn.lock"];

// CI runs `yarn install` before the tests, which can rewrite stale entries
// in the working tree, so the committed lockfile is checked as well
const readLockfiles = (lockfile: string) => {
  const contents = [
    fs.readFileSync(path.resolve(__dirname, "../..", lockfile), "utf8"),
  ];
  try {
    contents.push(
      execFileSync("git", ["show", `HEAD:${lockfile}`], {
        cwd: path.resolve(__dirname, "../.."),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
  } catch {
    // not a git checkout
  }
  return contents;
};

const getLockedWsVersions = (lockfile: string) => {
  const versions = new Set<string>();
  for (const content of readLockfiles(lockfile)) {
    const entryRegex = /^"?ws@[^\n]*:\n {2}version "([^"]+)"/gm;
    let match;
    while ((match = entryRegex.exec(content))) {
      versions.add(match[1]);
    }
  }
  return [...versions];
};

const isPatched = (version: string) => {
  const [major, minor, patch] = version.split(".").map(Number);
  const fixed = WS_FIXED_VERSIONS[major];
  if (!fixed) {
    return major > 8;
  }
  return minor > fixed[1] || (minor === fixed[1] && patch >= fixed[2]);
};

describe("ws lockfile guard (CVE-2026-140009)", () => {
  it.each(LOCKFILES)("%s locks only patched ws versions", (lockfile) => {
    const versions = getLockedWsVersions(lockfile);
    expect(versions.length).toBeGreaterThan(0);
    expect(versions.filter((version) => !isPatched(version))).toEqual([]);
  });

  it("flags vulnerable ws versions", () => {
    expect(
      ["5.2.7", "6.2.6", "7.5.9", "7.5.13", "8.5.0", "8.17.1", "8.22.2"].filter(
        isPatched,
      ),
    ).toEqual([]);
    expect(
      ["5.2.8", "6.2.7", "7.5.14", "8.23.0", "8.23.1", "9.0.0"].every(
        isPatched,
      ),
    ).toBe(true);
  });
});
