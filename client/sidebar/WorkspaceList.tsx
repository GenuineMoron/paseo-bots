import type { PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import { useSettings, useWorkspace, useWorkspaces, type PluginSidebarViewProps, type WorkspaceRef } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { sidebarViewPrefs } from "../../shared/sidebar-view";
import { SIDEBAR_GROUP_LIMIT } from "../../shared/sidebar";
import { ChatStatusSlot, ShowMoreRow } from "../BotSidebar";
import { nativeTokens, useHover, type NativeTokens } from "../native";
import { ui } from "../typography";
import { tooltip } from "../ui/Tooltip";

// Your other workspaces, under the bots in the Bots sidebar view, grouped by project like Paseo's
// own sidebar: pinned first, then the most recently prompted. Bot workspaces are left out (their
// chats are listed under the bots) and so are Paseo's background helpers.

type Colors = PluginSidebarViewProps["theme"]["colors"];
type SidebarNav = Pick<PluginSidebarViewProps, "active" | "navigation">;

const time = (value: string | null) => (value ? Date.parse(value) : 0);
const byPinnedThenRecent = (a: PluginWorkspaceSnapshot, b: PluginWorkspaceSnapshot) =>
  Number(!!b.pinnedAt) - Number(!!a.pinnedAt) || time(b.lastPromptAt ?? b.createdAt) - time(a.lastPromptAt ?? a.createdAt);

export function WorkspaceList({ colors, touch, botWorkspaceIds, view }: { colors: Colors; touch: boolean; botWorkspaceIds: ReadonlySet<string>; view: SidebarNav }) {
  const tokens = nativeTokens(colors);
  const prefs = useSettings(sidebarViewPrefs);
  const collapsed = new Set(prefs.status === "ready" ? prefs.values.collapsedProjects : []);
  const groups = useWorkspaces({
    where: (workspace) => !workspace.background && !workspace.archivingAt && !botWorkspaceIds.has(workspace.id),
    groupBy: (workspace) => ({ key: workspace.project.key, title: workspace.projectDisplayName }),
    orderBy: byPinnedThenRecent,
  });
  const toggle = (key: string) => {
    if (prefs.status !== "ready") return;
    const next = collapsed.has(key) ? prefs.values.collapsedProjects.filter((entry) => entry !== key) : [...prefs.values.collapsedProjects, key];
    void prefs.save({ ...prefs.values, collapsedProjects: next }, prefs.revision);
  };
  if (groups.length === 0) return null;
  return (
    <View style={{ marginTop: 8 }}>
      <Text accessibilityRole="header" style={{ fontSize: ui(12), color: colors.foregroundMuted, paddingLeft: 8, paddingTop: 8, paddingBottom: 4 }}>
        Workspaces
      </Text>
      {[...groups]
        .sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""))
        .map((group) => (
          <ProjectGroup key={group.key} colors={colors} tokens={tokens} touch={touch} title={group.title ?? "Project"} items={group.items} open={!collapsed.has(group.key)} onToggle={() => toggle(group.key)} view={view} />
        ))}
    </View>
  );
}

function ProjectGroup({ colors, tokens, touch, title, items, open, onToggle, view }: { colors: Colors; tokens: NativeTokens; touch: boolean; title: string; items: readonly WorkspaceRef[]; open: boolean; onToggle(): void; view: SidebarNav }) {
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const plus = useHover();
  // The project of the group, from its first workspace.
  const project = useWorkspace(items[0]!, (workspace) => workspace.project);
  const visible = expanded ? items : items.slice(0, SIDEBAR_GROUP_LIMIT);
  return (
    <View role="group" accessibilityLabel={title} style={{ paddingBottom: open ? 8 : 0 }}>
      <View
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        style={{ position: "relative", minHeight: 32, paddingHorizontal: 8, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: hovered ? colors.surface1 : "transparent" }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded: open }}
          onPress={onToggle}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 8 }}
        />
        <View pointerEvents="none" style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name={open ? "ChevronDown" : "ChevronRight"} size={14} color={colors.foregroundMuted} />
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: ui(14), color: colors.foregroundMuted }}>
            {title}
          </Text>
        </View>
        {project && (hovered || touch) ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`New workspace in ${title}`}
            {...tooltip("New workspace", "bottom")}
            hitSlop={8}
            onPress={() => view.navigation.openProject(project)}
            {...plus.hoverProps}
            style={{ width: 24, height: 24, borderRadius: 6, alignItems: "center", justifyContent: "center", marginRight: -6, backgroundColor: plus.hovered ? colors.surface2 : "transparent" }}
          >
            <Icon name="Plus" size={15} color={plus.hovered ? colors.foreground : colors.foregroundMuted} />
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <>
          {visible.map((reference) => (
            <WorkspaceRow key={reference.key} colors={colors} tokens={tokens} reference={reference} view={view} />
          ))}
          {items.length > SIDEBAR_GROUP_LIMIT ? <ShowMoreRow colors={colors} expanded={expanded} onPress={() => setExpanded(!expanded)} /> : null}
        </>
      ) : null}
    </View>
  );
}

function WorkspaceRow({ colors, tokens, reference, view }: { colors: Colors; tokens: NativeTokens; reference: WorkspaceRef; view: SidebarNav }) {
  const workspace = useWorkspace(reference);
  const { hovered, hoverProps } = useHover();
  if (!workspace) return null;
  const active = view.active.workspace?.key === reference.key;
  const title = workspace.title ?? workspace.name;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={workspace.indicatorLabel ? `${title}, ${workspace.indicatorLabel}` : title}
      accessibilityState={{ selected: active }}
      onPress={() => view.navigation.openWorkspace(reference)}
      {...hoverProps}
      style={({ pressed }) => ({
        minHeight: 36,
        marginBottom: 2,
        paddingVertical: 8,
        paddingLeft: 8,
        paddingRight: 12,
        borderRadius: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        backgroundColor: pressed ? colors.surface2 : active ? tokens.surfaceSidebarSelected : hovered ? colors.surface1 : "transparent",
      })}
    >
      <ChatStatusSlot colors={colors} tokens={tokens} bucket={workspace.indicator} />
      <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, fontSize: ui(14), lineHeight: 20, color: colors.foreground, opacity: hovered || active ? 1 : 0.76 }}>
        {title}
      </Text>
      {workspace.pinnedAt ? <Icon name="Pin" size={12} color={colors.foregroundMuted} /> : null}
    </Pressable>
  );
}
