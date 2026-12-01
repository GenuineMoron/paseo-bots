import { getPaseoClient, useAgents, usePaseo, useHosts, useRpc, useWorkspaces, type AgentRef } from "@getpaseo/plugin/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { chatOwner } from "../shared/chat-owner";
import { paseoToolsState, type PaseoToolsConfig } from "../shared/paseo-tools";
import { botWorkspacesRpc } from "../shared/rpc";
import { aggregateBuckets, chatBucket, type ChatBucket, type ChatSort } from "../shared/sidebar";
import type { PaseoAgent, PaseoApi } from "./paseo";
import { removeItem } from "./storage";

export interface LocalHost {
  id: string;
  label: string;
}

export interface BotHost {
  api: PaseoApi | null;
  /** Stable key for queries; the local host uses its own id. */
  key: string;
  label: string;
  isLocal: boolean;
  online: boolean;
}

type HostSummaries = ReturnType<typeof useHosts>;

function resolveHost(hostId: string | null, local: LocalHost, localApi: PaseoApi, hosts: HostSummaries): BotHost {
  if (!hostId || hostId === local.id) {
    return { api: localApi, key: local.id, label: local.label, isLocal: true, online: true };
  }
  const summary = hosts.find((host) => host.serverId === hostId);
  const label = summary?.label ?? "Unknown host";
  if (summary?.status !== "online") return { api: null, key: hostId, label, isLocal: false, online: false };
  try {
    return { api: getPaseoClient(hostId), key: hostId, label, isLocal: false, online: true };
  } catch {
    return { api: null, key: hostId, label, isLocal: false, online: false };
  }
}

/** Resolves the host a bot runs on. `hostId === null` is the host that stores the bots. */
export function useBotHost(hostId: string | null, local: LocalHost): BotHost {
  const localApi = usePaseo();
  const hosts = useHosts();
  const summary = hostId ? hosts.find((host) => host.serverId === hostId) : undefined;
  const status = summary?.status;
  return useMemo(
    () => resolveHost(hostId, local, localApi, hosts),
    // Only the fields that change the result.
    [hostId, local.id, local.label, localApi, summary?.label, status],
  );
}

/** The same resolution outside render, e.g. for menu actions. */
export function useHostResolver(local: LocalHost): (hostId: string | null) => BotHost {
  const localApi = usePaseo();
  const hosts = useHosts();
  return (hostId) => resolveHost(hostId, local, localApi, hosts);
}

export function useProviders(host: BotHost) {
  return useQuery({
    queryKey: ["paseo-bots", "providers", host.key],
    enabled: !!host.api,
    staleTime: 60_000,
    queryFn: async () => {
      const snapshot = await host.api!.providers.snapshot();
      return snapshot.entries.filter((entry) => entry.enabled);
    },
  });
}

export function useAgentProfiles(host: BotHost) {
  return useQuery({
    queryKey: ["paseo-bots", "profiles", host.key],
    enabled: !!host.api,
    staleTime: 60_000,
    queryFn: async () => (await host.api!.config.get()).config.agentProfiles ?? [],
  });
}

export function useHostWorkspaces(host: BotHost) {
  return useQuery({
    queryKey: ["paseo-bots", "workspaces", host.key],
    enabled: !!host.api,
    staleTime: 30_000,
    queryFn: async () => {
      const result = await host.api!.workspaces.list();
      return result.entries.map((workspace) => ({
        id: workspace.id,
        label: workspace.title || `${workspace.projectDisplayName} · ${workspace.name}`,
        directory: workspace.workspaceDirectory ?? workspace.projectRootPath,
      }));
    },
  });
}

// ------------------------------------------------------------------ bot chats
//
// Lists and status come from Paseo's own live agent state (useAgents): the app keeps it current and
// knows each chat's real last activity, so viewing a chat doesn't reorder the list. Details only a
// settings page needs (usage, titles for a picker) are read from the host when that page opens.

/** Paseo's page size for agent lists. */
const AGENT_PAGE = 200;
const NO_WORKSPACES: Readonly<Record<string, string>> = {};

// Stores of earlier versions (the custom chat view, then the saved chat lists).
for (const key of ["paseo-bots:chats:v1", "paseo-bots:chat-lists:v1", "paseo-bots:chat-lists:v2", "@paseo-bots:composer-drafts"]) void removeItem(key);

/** A chat on a host as Paseo's navigation and agent hooks take it. */
export function agentRef(hostId: string, id: string): AgentRef {
  return { kind: "agent", key: JSON.stringify([hostId, id]), hostId, id };
}

/** Workspace id → bot id for the host's bot workspaces. Only this host's plugin knows them. */
export function useBotWorkspaces(host: BotHost): Readonly<Record<string, string>> {
  const botWorkspaces = useRpc(botWorkspacesRpc);
  // Asked again when the host's workspaces change, e.g. a bot's first chat makes its workspace.
  const workspaceCount = useWorkspaces({ hosts: [host.key] }).length;
  const query = useQuery({
    queryKey: ["paseo-bots", "bot-workspaces", host.key, workspaceCount],
    placeholderData: (previous) => previous,
    enabled: host.isLocal,
    staleTime: 60_000,
    queryFn: async () => Object.fromEntries((await botWorkspaces({})).workspaces.map((entry) => [entry.workspaceId, entry.botId])),
  });
  return query.data ?? NO_WORKSPACES;
}

/** A bot's chats, live: most recently active first, or (for manual order) newest first. */
export function useBotChatRefs(host: BotHost, botId: string, sort: ChatSort = "activity"): readonly AgentRef[] {
  const workspaces = useBotWorkspaces(host);
  return useAgents({
    hosts: [host.key],
    where: (agent) => chatOwner(agent, workspaces) === botId,
    orderBy: sort === "manual" ? ["createdAt", "desc"] : ["lastActivityAt", "desc"],
  });
}

/** A bot's most urgent chat state, live: working, needs you, failed, unread, or done. */
export function useBotStatus(host: BotHost, botId: string): ChatBucket {
  const workspaces = useBotWorkspaces(host);
  const groups = useAgents({ hosts: [host.key], where: (agent) => chatOwner(agent, workspaces) === botId, groupBy: (agent) => chatBucket(agent) });
  return aggregateBuckets(groups.map((group) => group.key as ChatBucket));
}

async function listAgents(api: PaseoApi): Promise<PaseoAgent[]> {
  const agents: PaseoAgent[] = [];
  let cursor: string | undefined;
  for (let pages = 0; pages < 50; pages++) {
    const result = await api.agents.list({ includeBackground: true, page: { limit: AGENT_PAGE, ...(cursor ? { cursor } : {}) } });
    agents.push(...result.entries.map((entry) => entry.agent));
    cursor = result.pageInfo.nextCursor ?? undefined;
    if (!result.pageInfo.hasMore || !cursor) break;
  }
  return agents;
}

/** A bot's chats with all the host knows about them (usage, titles), read when a settings page opens. */
export function useBotChatDetails(host: BotHost, botId: string) {
  const workspaces = useBotWorkspaces(host);
  return useQuery({
    queryKey: ["paseo-bots", "chat-details", host.key, botId, workspaces],
    enabled: !!host.api,
    staleTime: 15_000,
    queryFn: async () => (await listAgents(host.api!)).filter((agent) => chatOwner(agent, workspaces) === botId),
  });
}

/** A chat's whole timeline, oldest first, page by page (a transcript needs all of it). */
export async function fullTimeline(api: PaseoApi, agentId: string) {
  const handle = api.agents.ref(agentId);
  let page = await handle.timeline.refetch({ direction: "tail", projection: "projected", limit: AGENT_PAGE });
  if (page.error) throw new Error(page.error);
  let entries = page.entries;
  for (let pages = 0; pages < 100 && page.hasOlder && page.startCursor; pages++) {
    page = await handle.timeline.refetch({ direction: "before", cursor: page.startCursor, projection: "projected", limit: AGENT_PAGE });
    if (page.error) throw new Error(page.error);
    if (page.entries.length === 0) break;
    entries = [...page.entries, ...entries];
  }
  return entries;
}

/** The host's Paseo-tools settings for a provider, and a way to turn them on. */
export function usePaseoTools(host: BotHost, provider: string) {
  const queryClient = useQueryClient();
  const key = ["paseo-bots", "paseo-tools", host.key];
  const config = useQuery({
    queryKey: key,
    enabled: !!host.api,
    staleTime: 30_000,
    queryFn: async () => (await host.api!.config.get()).config as PaseoToolsConfig,
  });
  const state = config.data ? paseoToolsState(config.data, provider) : null;
  const turnOn = async () => {
    if (!host.api || !state || state.on) return;
    await host.api.config.patch(state.reason === "provider" ? { providers: { [provider]: { paseoTools: { enabled: true } } } } : { mcp: { injectIntoAgents: true } });
    await queryClient.invalidateQueries({ queryKey: key });
  };
  return { state, loading: config.isLoading, turnOn };
}
