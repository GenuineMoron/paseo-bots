import { describe, expect, it } from "vitest";
import { lastTurn } from "../shared/activity";
import { appSignIns } from "../shared/apps";
import { interactionIdOf } from "../shared/interaction";
import { proposalIdOf } from "../shared/proposals";
import { toolCallName } from "../shared/tool-name";
import { buildToolCallDisplayModel, humanizeToolName } from "../shared/tools";

// Paseo names an ACP provider's tool call (Hermes, Gemini) by its ACP kind, "other" for MCP tools,
// and keeps the real tool in metadata.title: "<tool>" or "<tool>: <preview>".
const acp = (title: string) => ({ name: "other", metadata: { kind: "other", title } });

describe("tool calls from ACP providers", () => {
  it("reads the real tool from the title Paseo keeps", () => {
    expect(toolCallName(acp("mcp__bots__propose_skill: Invoices"))).toBe("mcp__bots__propose_skill");
    expect(toolCallName({ name: "Read file", metadata: { title: "Read file" } })).toBe("Read file");
    // A provider's own name wins over its title.
    expect(toolCallName({ name: "mcp__bots__ask_bot", metadata: { kind: "other", title: "anything" } })).toBe("mcp__bots__ask_bot");
    expect(toolCallName({ name: "shell" })).toBe("shell");
  });

  it("finds proposals, sign-ins and cards in their chats", () => {
    const output = "Proposal p-0123456789: the user sees a card";
    expect(proposalIdOf({ ...acp("mcp__bots__propose_skill: Invoices"), status: "completed", detail: { type: "unknown", input: {}, output } })).toBe("p-0123456789");
    const results = { data: { results: { notion: { redirect_url: "https://connect.composio.dev/x", accounts: [{ id: "ca_1", alias: "work" }] } } } };
    expect(appSignIns({ ...acp("mcp__composio__COMPOSIO_MANAGE_CONNECTIONS"), status: "completed", detail: { type: "unknown", input: {}, output: results } })).toHaveLength(1);
    expect(interactionIdOf({ ...acp("mcp__bots__show_card"), status: "failed", detail: {} })).toBeNull();
  });

  it("names the tool in the daily log and the tool row", () => {
    const turn = lastTurn([
      { type: "user_message", text: "hi" },
      { type: "tool_call", ...acp("mcp__bots__search_chats: invoices") },
      { type: "assistant_message", text: "Found two." },
    ]);
    expect(turn.tools).toEqual(["bots/search_chats"]);
    const row = buildToolCallDisplayModel({ ...acp("mcp__bots__search_chats: invoices"), status: "completed", error: null, detail: { type: "unknown", input: {}, output: null } });
    expect(row.displayName).toBe(humanizeToolName("mcp__bots__search_chats"));
  });
});
