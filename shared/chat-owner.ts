import { BOT_LABEL } from "./bot";

// Which bot a chat belongs to. Chats the plugin starts carry the bot in their labels. A chat
// started with Paseo's own New agent in a bot's workspace gets the bot stamped into its metadata
// when it's created (Paseo 0.18). Older chats of that kind have neither, and belong to the bot
// whose workspace they run in.

export interface OwnedChat {
  labels: Readonly<Record<string, string>>;
  metadata?: Readonly<Record<string, unknown>> | null;
  workspaceId?: string | null;
  archivedAt?: string | null;
  internal?: boolean;
  /** Helpers Paseo hides from tabs and lists. */
  background?: boolean;
}

/** The bot id stamped into a chat's metadata, if any. */
export function stampedBot(metadata: OwnedChat["metadata"]): string | null {
  const value = metadata?.[BOT_LABEL];
  return typeof value === "string" && value ? value : null;
}

/** A chat's bot, or null for other agents. Archived, internal and background agents are no one's. */
export function chatOwner(chat: OwnedChat, workspaces: Readonly<Record<string, string>> = {}): string | null {
  if (chat.archivedAt || chat.internal || chat.background) return null;
  return chat.labels[BOT_LABEL] ?? stampedBot(chat.metadata) ?? (chat.workspaceId ? (workspaces[chat.workspaceId] ?? null) : null);
}
