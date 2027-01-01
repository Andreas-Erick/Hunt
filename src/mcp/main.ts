import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { resolveSyncDataPaths } from "@/lib/serverSyncAuth";
import { createHuntClient } from "./huntClient";
import { createHuntMcpServer } from "./server";

/** Entry point, bundled and started by scripts/hunt-mcp.mjs. stdout carries the protocol only. */

const DEFAULT_PORT = 3000;

function portFromEnv(raw: string | undefined): number {
  if (!raw) return DEFAULT_PORT;
  const port = Number(raw);
  if (Number.isInteger(port) && port > 0 && port <= 65_535) return port;
  throw new Error("HUNT_PORT must be a port number");
}

const client = createHuntClient({
  dataDir: resolveSyncDataPaths().dataDir,
  port: portFromEnv(process.env.HUNT_PORT),
});

createHuntMcpServer(client)
  .connect(new StdioServerTransport())
  .catch((err: unknown) => {
    console.error("[hunt-mcp] could not start", err);
    process.exit(1);
  });
