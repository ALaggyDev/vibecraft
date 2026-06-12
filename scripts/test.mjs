import { mkdir, readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

await mkdir(".test-dist", { recursive: true });
await writeFile(".test-dist/package.json", '{"type":"commonjs"}\n');

const packageJson = JSON.parse(await readFile("package.json", "utf8"));
const runtimeDependencies = Object.keys(packageJson.dependencies ?? {}).sort();
if (
  runtimeDependencies.length !== 1 ||
  runtimeDependencies[0] !== "three"
) {
  throw new Error(
    `Runtime dependencies must contain only Three.js; found: ${runtimeDependencies.join(", ")}`,
  );
}

const compiler = spawnSync(
  process.execPath,
  ["node_modules/typescript/bin/tsc", "-p", "tsconfig.test.json"],
  { stdio: "inherit" },
);
if (compiler.status !== 0) process.exit(compiler.status ?? 1);

await import(
  `${pathToFileURL(".test-dist/tests/invariants.js").href}?run=${Date.now()}`
);
