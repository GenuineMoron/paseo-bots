import type { PluginClientContext, PluginOpenScreenInput, PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { useHosts, useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { ActivityIndicator, Text, View, type LayoutRectangle } from "react-native";
import { EMPTY_LIBRARY, type Bot } from "../../shared/bot";
import { helloRpc } from "../../shared/rpc";
import { orderSidebarBots } from "../../shared/sidebar";
import { AvatarTheme } from "../Avatar";
import { displayMenuEntries, useChatMenu, useOutsideBotMenu } from "../bot-menus";
import { BotSidebar, type ChatInfo, type ChatMenuContext, type MenuSource } from "../BotSidebar";
import { useBotChatActions } from "../chats";
import { agentRef, useBotHost, useBotWorkspaces, useHostResolver, type LocalHost } from "../data";
import { requestIntent } from "../intent";
import { nativeTokens } from "../native";
import { useListUi } from "../surface/useListUi";
import { ui } from "../typography";
import { MenuProvider, useMenu } from "../ui/Menu";
import { useTooltipTheme } from "../ui/Tooltip";
import { useBotSettings } from "../useBotSettings";
import { hasTouchScreen } from "../web";
import { isTouchLayout } from "../../shared/layout";
import { useMarkBotsViewShown } from "./presence";
import { WorkspaceList } from "./WorkspaceList";

// The Bots sidebar view (Settings → Sidebar → View → Bots): Paseo's sidebar with the bots and their
// chats on top and your workspaces below. A chat opens in Paseo's chat view while the list stays
// put with the open chat highlighted, so moving between chats never leaves the bots.

type Props = PluginSidebarViewProps & { openScreen(input: PluginOpenScreenInput): void };

/** The view, bound to the client so it can open the plugin's own screens. */
export function botsSidebarView(client: PluginClientContext) {
  const openScreen = (input: PluginOpenScreenInput) => client.openScreen(input);
  return function BotsSidebarView(props: PluginSidebarViewProps) {
    const { colors } = props.theme;
    useTooltipTheme(colors);
    useMarkBotsViewShown();
    return (
      <MenuProvider colors={colors} compact={props.layout.compact}>
        <AvatarTheme dark={nativeTokens(colors).dark}>
          <Content {...props} openScreen={openScreen} />
        </AvatarTheme>
      </MenuProvider>
    );
  };
}

/** This plugin's host: the view spans every connected host and isn't told which one it came from. */
function usePluginHost(): LocalHost | null {
  const hello = useRpc(helloRpc);
  const hosts = useHosts();
  const serverId = useQuery({ queryKey: ["paseo-bots", "server-id"], staleTime: Infinity, queryFn: async () => (await hello({})).serverId }).data;
  if (!serverId) return null;
  return { id: serverId, label: hosts.find((host) => host.serverId === serverId)?.label ?? "This host" };
}

function Content(props: Props) {
  const host = usePluginHost();
  const { colors } = props.theme;
  if (!host) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.foregroundMuted} accessibilityLabel="Loading bots" />
      </View>
    );
  }
  return <Bots {...props} localHost={host} />;
}

function Bots({ theme, layout, active, navigation, dismiss, openScreen, localHost }: Props & { localHost: LocalHost }) {
  const { colors } = theme;
  const { settings, latest, commit } = useBotSettings();
  const { listUi, updateUi } = useListUi({ settings, latest, commit });
  const menu = useMenu();
  const chatMenuFor = useChatMenu();
  const botMenuFor = useOutsideBotMenu({ hostId: localHost.id, openScreen: (input) => { dismiss(); openScreen(input); } });
  const resolveHost = useHostResolver(localHost);
  const workspaces = useBotWorkspaces(useBotHost(null, localHost));
  const chatActions = useBotChatActions((host, agentId) => navigation.openAgent(agentRef(host.key, agentId)));

  if (settings.status !== "ready") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16 }}>
        {settings.status === "loading" ? (
          <ActivityIndicator color={colors.foregroundMuted} accessibilityLabel="Loading bots" />
        ) : (
          <Text style={{ fontSize: ui(13), color: colors.statusDanger }}>Couldn't read bots: {settings.error}</Text>
        )}
      </View>
    );
  }

  const all = orderSidebarBots(settings.values.bots, settings.values.sidebarBotOrder);
  const archivedCount = all.filter((bot) => bot.archived).length;
  const listed = all.filter((bot) => listUi.showArchived || !bot.archived);
  const library = settings.values.library ?? EMPTY_LIBRARY;
  const openAll = () => {
    dismiss();
    openScreen({ screenId: "bots" });
  };

  const openBotMenu = (bot: Bot, anchor: LayoutRectangle, source: MenuSource) => {
    const entries = botMenuFor(bot.id, () => {});
    if (entries) menu.open({ anchor, align: source === "kebab" ? "end" : "start", width: 220, title: "Bot actions", entries });
  };
  const openChatMenu = (bot: Bot, chat: ChatInfo, anchor: LayoutRectangle, source: MenuSource, context: ChatMenuContext) =>
    menu.open({ anchor, align: source === "kebab" ? "end" : "start", width: 260, title: "Chat actions", entries: chatMenuFor({ bot, chat, context, host: resolveHost(bot.hostId), listUi, updateUi }) });

  return (
    <BotSidebar
      colors={colors}
      bots={listed}
      openTab={null}
      hiddenArchivedCount={listUi.showArchived ? 0 : archivedCount}
      ui={listUi}
      localHost={localHost}
      touch={isTouchLayout(layout, hasTouchScreen())}
      bottomInset={0}
      activeChatKey={active.agent?.key ?? null}
      inSidebar={{
        onOpenAll: openAll,
        children: <WorkspaceList colors={colors} touch={isTouchLayout(layout, hasTouchScreen())} botWorkspaceIds={new Set(Object.keys(workspaces))} view={{ active, navigation }} />,
      }}
      onToggle={(botId) =>
        updateUi((current) => ({ ...current, collapsed: current.collapsed.includes(botId) ? current.collapsed.filter((id) => id !== botId) : [...current.collapsed, botId] }))
      }
      onTogglePinnedSection={() => updateUi((current) => ({ ...current, pinnedCollapsed: !current.pinnedCollapsed }))}
      onShowArchived={() => updateUi((current) => ({ ...current, showArchived: true }))}
      onOpenChat={(bot, chatId) => navigation.openAgent(agentRef(resolveHost(bot.hostId).key, chatId))}
      onNewChat={(bot) => void chatActions.startAndOpen(bot, resolveHost(bot.hostId), library)}
      onNewBot={() => {
        requestIntent({ kind: "new-bot" });
        openAll();
      }}
      onBotMenu={openBotMenu}
      onChatMenu={openChatMenu}
      onDisplayMenu={(anchor) => menu.open({ anchor, align: "end", width: 232, title: "Display", entries: displayMenuEntries(listUi, updateUi, archivedCount) })}
      onEditTeam={openAll}
      onTeamMap={openAll}
    />
  );
}
