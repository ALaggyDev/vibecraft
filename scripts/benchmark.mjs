import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

await mkdir(".test-dist", { recursive: true });
await writeFile(".test-dist/package.json", '{"type":"commonjs"}\n');

const compiler = spawnSync(
  process.execPath,
  ["node_modules/typescript/bin/tsc", "-p", "tsconfig.test.json"],
  { stdio: "inherit" },
);
if (compiler.status !== 0) process.exit(compiler.status ?? 1);

const require = createRequire(import.meta.url);
const { Chunk, TerrainGenerator } = require("../.test-dist/src/chunk.js");
const generator = new TerrainGenerator();
const start = performance.now();
let chunks = 0;

for (let z = -4; z < 4; z += 1) {
  for (let x = -4; x < 4; x += 1) {
    generator.generate(new Chunk(x, z));
    chunks += 1;
  }
}

const totalMs = performance.now() - start;
console.log(
  `Generated ${chunks} chunks in ${totalMs.toFixed(1)} ms ` +
    `(${(totalMs / chunks).toFixed(2)} ms/chunk).`,
);
