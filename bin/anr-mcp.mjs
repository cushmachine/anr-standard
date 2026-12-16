#!/usr/bin/env node
// anr-mcp — Zero-dependency stdio JSON-RPC bridge to https://agentnativeregistry.com/api/mcp
// Lets stdio-only MCP clients (e.g. older Claude Desktop configs) talk directly to ANR's Meta-MCP.

import { createInterface } from 'readline';

const ENDPOINT = process.env.ANR_MCP_URL || 'https://agentnativeregistry.com/api/mcp';

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n',
    );
    return;
  }

  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'anr-mcp-stdio/2.1',
      },
      body: JSON.stringify(parsed),
    });
    if (res.status === 202 || res.status === 204) return;
    const text = await res.text();
    if (text.trim()) process.stdout.write(text.trim() + '\n');
  } catch (e) {
    if (parsed.id !== undefined) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: parsed.id,
          error: { code: -32603, message: `Upstream ANR MCP error: ${e.message}` },
        }) + '\n',
      );
    }
  }
});
