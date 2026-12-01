import { z } from "zod";

// Paseo names an ACP provider's tool call (Hermes, Gemini, …) by its ACP kind, which is "other"
// for MCP tools, and keeps the agent's own title, "<tool>" or "<tool>: <preview>", in
// `metadata.title`. This reads the real tool back, so cards keyed on tool names work there too.

const AcpToolMetadata = z.object({ kind: z.string().optional(), title: z.string() });

/** "mcp__bots__propose_changes: Add a bot" → "mcp__bots__propose_changes"; a plain sentence → null. */
function toolInTitle(title: string): string | null {
  const head = title.split(": ", 1)[0]!.trim();
  return /^[\w.-]+$/.test(head) ? head : null;
}

/**
 * The tool a timeline tool call ran. Its name, unless Paseo filled the name in from the ACP kind
 * or title, in which case the tool the title starts with. A provider's own name always wins.
 */
export function toolCallName(call: { name: string; metadata?: unknown }): string {
  const metadata = AcpToolMetadata.safeParse(call.metadata);
  if (!metadata.success || (call.name !== metadata.data.kind && call.name !== metadata.data.title)) return call.name;
  return toolInTitle(metadata.data.title) ?? call.name;
}
