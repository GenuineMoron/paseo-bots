import type { PluginOpenScreenInput } from "@getpaseo/plugin/client";
import { useRpc } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/react-native";
import { randomSeed } from "../shared/avatar";
import { newBotId, presetFromBot, type Bot, type BotListUi } from "../shared/bot";
import { displayTitle } from "../shared/chat";
import { moveKey, orderSidebarBots } from "../shared/sidebar";
import { exportBotRpc, importBotRpc } from "../shared/rpc";
import { chatTranscript } from "../shared/transcript";
import { botMenuEntries, chatMenuEntries } from "./BotDialogs";
import type { ChatInfo, ChatMenuContext } from "./BotSidebar";
import { fullTimeline, type BotHost } from "./data";
import { requestIntent, type BotAction } from "./intent";
import { errorText } from "./native";
import type { MenuEntry } from "./ui/Menu";
import { useBotSettings } from "./useBotSettings";

// The menus of the bot list, shared by the Bots screen and the sidebar.

type UpdateUi = (mutate: (current: BotListUi) => BotListUi) => void;

/** The list's display options: archived bots and chat order. */
export function displayMenuEntries(listUi: BotListUi, updateUi: UpdateUi, archivedCount: number): MenuEntry[] {
  return [
    {
      label: "Archived bots",
      trailing: listUi.showArchived ? "Shown" : archivedCount ? `Hidden (${archivedCount})` : "Hidden",
      onSelect: () => updateUi((current) => ({ ...current, showArchived: !current.showArchived })),
    },
    {
      label: "Chat order",
      trailing: listUi.chatSort === "manual" ? "Manual" : "Last activity",
      onSelect: () => updateUi((current) => ({ ...current, chatSort: current.chatSort === "manual" ? "activity" : "manual" })),
    },
  ];
}

/** A chat's menu: pin, order, copy, archive. */
export function useChatMenu() {
  const toast = useToast();
  const copy = (text: string, done: string) =>
    void copyText(text)
      .then(() => toast.show(done, { variant: "success" }))
      .catch(() => toast.error("Unable to copy"));

  return ({ bot, chat, context, host, listUi, updateUi }: { bot: Bot; chat: ChatInfo; context: ChatMenuContext; host: BotHost; listUi: BotListUi; updateUi: UpdateUi }): MenuEntry[] => {
    const move = (delta: -1 | 1) => {
      const order = moveKey(context.siblings, chat.id, delta);
      return order ? () => updateUi((current) => ({ ...current, chatOrder: { ...current.chatOrder, [bot.id]: order } })) : undefined;
    };
    const unpin = (current: BotListUi) => ({ ...current, pinnedChats: current.pinnedChats.filter((pin) => pin.chatId !== chat.id) });
    return chatMenuEntries({
      pinned: context.pinned,
      onCopyPath: () => (chat.cwd ? copy(chat.cwd, "Path copied") : toast.error("Chat path not available")),
      onCopyId: () => copy(chat.id, "Chat ID copied"),
      onCopyTranscript: async () => {
        if (!host.api) {
          toast.error("Host is not connected");
          return;
        }
        try {
          const entries = await fullTimeline(host.api, chat.id);
          await copyText(chatTranscript({ title: displayTitle(chat.title), botName: bot.name, entries, exportedAt: new Date() }));
          toast.show("Transcript copied", { variant: "success" });
        } catch (error) {
          toast.error(`Couldn't copy the transcript: ${errorText(error)}`);
        }
      },
      onTogglePin: () =>
        updateUi((current) => (context.pinned ? unpin(current) : { ...current, pinnedChats: [...current.pinnedChats, { botId: bot.id, chatId: chat.id }] })),
      move: context.pinned || listUi.chatSort !== "manual" ? null : { up: move(-1), down: move(1) },
      onArchive: async () => {
        if (!host.api) {
          toast.error("Host is not connected");
          return;
        }
        try {
          await host.api.agents.ref(chat.id).archive();
          if (context.pinned) updateUi(unpin);
        } catch (error) {
          toast.error(`Failed to archive chat: ${errorText(error)}`);
        }
      },
    });
  };
}

/**
 * A bot's menu outside the Bots screen (the sidebar): quick changes apply here, in the sidebar's
 * own order; settings, renaming, exporting and deleting open the bot's screen to do them.
 */
export function useOutsideBotMenu({ hostId, openScreen }: { hostId: string; openScreen(input: PluginOpenScreenInput): void }) {
  const { settings, commit } = useBotSettings();
  const toast = useToast();
  const exportBot = useRpc(exportBotRpc);
  const importBot = useRpc(importBotRpc);

  return (botId: string, close: () => void): MenuEntry[] | null => {
    const bot = settings.status === "ready" ? settings.values.bots.find((entry) => entry.id === botId) : undefined;
    if (!bot || settings.status !== "ready") return null;
    const ordered = orderSidebarBots(settings.values.bots, settings.values.sidebarBotOrder);
    const index = ordered.findIndex((entry) => entry.id === botId);
    const open = (target: Bot, action: BotAction) => {
      close();
      openScreen({ screenId: "bot-sessions", params: { botId: target.id, botName: target.name } });
      requestIntent({ kind: "bot-action", hostId, botId: target.id, action });
    };
    const move = (delta: -1 | 1) =>
      void commit((values) => {
        const next = moveKey(orderSidebarBots(values.bots, values.sidebarBotOrder).map((entry) => entry.id), botId, delta);
        return next ? { ...values, sidebarBotOrder: next } : values;
      });
    const toggle = (key: "pinned" | "archived") =>
      void commit((values) => ({
        ...values,
        sidebarBotOrder: key === "pinned" ? values.sidebarBotOrder?.filter((id) => id !== bot.id) : values.sidebarBotOrder,
        bots: values.bots.map((entry) => (entry.id === bot.id ? { ...entry, [key]: !entry[key], updatedAt: new Date().toISOString() } : entry)),
      }));
    const duplicate = async () => {
      const { json } = await exportBot({ bot, includeMemory: false });
      const { bot: copy } = await importBot({ botId: newBotId(), json });
      const next = { ...copy, name: `${bot.name} copy`, hostId: bot.hostId, cwd: bot.cwd, alwaysAllow: bot.alwaysAllow, skillIds: bot.skillIds, mcpServerIds: bot.mcpServerIds, avatar: { ...bot.avatar, seed: randomSeed() } };
      if (await commit((values) => ({ ...values, bots: [...values.bots, next] }))) open(next, "settings");
    };
    return botMenuEntries({
      bot,
      onOpenSettings: () => open(bot, "settings"),
      onTogglePin: () => toggle("pinned"),
      onMoveUp: index > 0 ? () => move(-1) : undefined,
      onMoveDown: index >= 0 && index < ordered.length - 1 ? () => move(1) : undefined,
      onRename: () => open(bot, "rename"),
      onDuplicate: () => duplicate().catch((error: unknown) => toast.error(`Couldn't duplicate: ${errorText(error)}`)),
      onExport: () => open(bot, "export"),
      onCopyId: () =>
        void copyText(bot.id)
          .then(() => toast.show("Bot ID copied", { variant: "success" }))
          .catch(() => toast.error("Unable to copy")),
      onSaveAsPreset: () =>
        void commit((values) => ({ ...values, presets: [...(values.presets ?? []), presetFromBot(bot)] })).then(
          (saved) => saved && toast.show(`Saved ${bot.name} as a preset`, { variant: "success" }),
        ),
      onToggleArchive: () => toggle("archived"),
      onDelete: async () => open(bot, "delete"),
    });
  };
}
