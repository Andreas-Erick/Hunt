// Starts Hunt's MCP server over stdio, for Claude Code and Claude Desktop (ADR-0013):
//
//   node scripts/hunt-mcp.mjs
//
// It bundles src/mcp/main.ts on every start, so the server always runs the same rules as the
// source beside it. Settings: HUNT_DATA_DIR (default: this repo's data/) and HUNT_PORT (3000).
// Nothing here may write to stdout: it carries the MCP protocol.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_DIR = path.join(ROOT, "node_modules", ".cache", "hunt-mcp");

// The client may start this from any folder, so a relative path is read from the repo.
process.env.HUNT_DATA_DIR = path.resolve(ROOT, process.env.HUNT_DATA_DIR || "data");

const result = await build({
  entryPoints: [path.join(ROOT, "src", "mcp", "main.ts")],
  absWorkingDir: ROOT,
  tsconfig: path.join(ROOT, "tsconfig.json"),
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  target: "node22",
  external: ["@modelcontextprotocol/sdk", "zod"],
  logLevel: "silent",
});
const code = result.outputFiles[0].contents;

// Named by content: two clients starting at once never run a half-written file.
const file = path.join(CACHE_DIR, `${createHash("sha256").update(code).digest("hex").slice(0, 16)}.mjs`);
if (!existsSync(file)) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, code);
  try {
    renameSync(temp, file);
  } catch (err) {
    // Windows refuses to replace a file another client just put here and runs: use that one.
    rmSync(temp, { force: true });
    if (!existsSync(file)) throw err;
  }
}
await import(pathToFileURL(file).href);
