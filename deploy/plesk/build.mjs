import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const [os = "linux", arch = "amd64", ...extra] = process.argv.slice(2);
if (extra.length || !["linux", "windows"].includes(os) || !["amd64", "arm64"].includes(arch)) {
  throw new Error("Usage: node deploy/plesk/build.mjs [linux|windows] [amd64|arm64]");
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const revisionResult = spawnSync("git", ["rev-parse", "HEAD"], {
  cwd: root,
  encoding: "utf8",
});
if (revisionResult.status !== 0) throw new Error("Cannot read the source revision");
const revision = revisionResult.stdout.trim();
if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Invalid source revision");
const goVersion = /^go[ \t]+(\S+)/m.exec(
  readFileSync(path.join(root, "apps/server/go.mod"), "utf8"),
)?.[1];
const bunVersion = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).packageManager;
console.log(`Build requirements: Go ${goVersion}, ${bunVersion}, Node.js; no containers.`);
run("go", ["version"]);
run("bun", ["--version"]);
run("bun", ["install", "--frozen-lockfile"]);
run("bun", ["run", "build", "--", "frontend"]);

const output = path.join(
  root,
  "tmp/plesk",
  `openpost-server-${os}-${arch}${os === "windows" ? ".exe" : ""}`,
);
mkdirSync(path.dirname(output), { recursive: true });
run(
  "go",
  [
    "build",
    "-buildvcs=false",
    `-ldflags=-s -w -X main.version=fork-${revision.slice(0, 12)} -X main.commit=${revision}`,
    "-o",
    output,
    "./cmd/openpost",
  ],
  {
    cwd: path.join(root, "apps/server"),
    env: { ...process.env, CGO_ENABLED: "0", GOOS: os, GOARCH: arch },
  },
);
console.log(`Built ${output}`);
