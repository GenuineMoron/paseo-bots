# Local fork notes

This fork is upstream [`oliexe/paseo-bots`](https://github.com/oliexe/paseo-bots) plus a friend's
changes (bots at the top of Paseo's sidebar, drag to reorder), a hardening pass on 2026-11-04, an
overhaul on 2026-11-10 that moved bot chats into Paseo's own chat view, and a Bots sidebar view on
Paseo 0.18 (2026-12-01). The README is upstream's, with a note about the fork and its install line.

## The Bots sidebar view (Paseo 0.18)

Settings → Sidebar → View → **Bots**. Paseo's sidebar then lists the bots with their recent chats,
and your workspaces below them, grouped by project. A chat opens in Paseo's chat view while the list
stays where it is, with the open chat highlighted, so moving between chats never leaves the bots.
Each bot row has New chat and its menu (settings, rename, pin, archive and the rest); the grid
button opens the full Bots screen (new bot, teams, Skills & Tools). While the view is showing, the
Bots section at the top of the sidebar hides itself and a bot's screen shows only its settings.
With the Default view, the Bots section and the bot screens work as before.

## How bot chats work (since 2026-11-10)

A bot chat is an ordinary Paseo agent in the bot's workspace, opened in Paseo's own chat view. So
images, files, voice, the model picker, history and phones all work as in any other chat. The plugin
no longer has a chat view of its own (that view is where images, files and mobile attachments broke).

- **Which bot a chat belongs to** (`shared/chat-owner.ts`): its `paseo-bots.bot` label (chats the
  plugin starts), else the bot stamped into its metadata (chats made with Paseo's own "+" in a bot's
  workspace, since Paseo 0.18), else the bot whose managed folder
  (`plugin-data/paseo-bots/shared/Bots/<id>`, symlinks resolved) it runs in (older chats; they get
  stamped the next time they open). A bot with a working folder of your own only owns the chats the
  plugin starts there, since that folder is shared with your other agents.
- **Setup** (`agent.create.before` hook): any new agent in a bot's folder gets the bot's provider,
  model, mode, system prompt, MCP servers and tool grants, and the bot stamp.
- **Plugin tools** (`bots` MCP server, `composio` for apps): chats the plugin starts carry them in
  their saved setup, so the quiet tools can be pre-approved. Chats started outside the plugin get
  them from the `agent.open.before` hook. Paseo refuses a session that adds a server the saved
  setup already has, so the hook skips labelled chats. Bots with **Bot tools** off (Access) get none.
- **New chat** reuses the bot's untouched new chat (label `paseo-bots.new`, no message yet) instead
  of piling up empty chats.
- **Cards** in Paseo's chat view: proposals, app sign-ins and routine runs, through timeline
  transformers and renderers. ACP providers (Hermes) report MCP tool calls by kind with the tool in
  `metadata.title`; `shared/tool-name.ts` reads it back.
- **Lists and status** come from Paseo's own live agent state (`useAgents`), ordered by each chat's
  last real activity, so opening a chat doesn't reorder the list. Usage and the routine chat picker
  read the host when their page opens.
- **Navigation**: the Bots sidebar view (above), or with the Default view the sidebar Bots section →
  a bot's screen (chats + settings) → a chat opens natively. Each bot workspace has an avatar button
  in its header that goes back to the bot.
- **Workspace names** follow the bot's name (renamed server-side a moment after the bots change).

## Where things live

| Area | Files |
|---|---|
| Recognising and starting bot chats | `server/bot-chats.ts`, `shared/chat.ts` (`startBotChat`), `shared/bot.ts` (`applyBotSetup`) |
| Chat lists in the app | `shared/chat-owner.ts`, `client/data.ts` (`useBotChatRefs`, `useBotStatus` on Paseo's live agents; `useBotChatDetails` for settings pages) |
| Opening and starting chats | `client/chats.ts` (`useBotChatActions`, `useChatBot`) |
| Bots sidebar view | `client/sidebar/` (`BotsSidebarView.tsx`, `WorkspaceList.tsx`, `presence.ts`), `shared/sidebar-view.ts` (device-only folds) |
| Bots screen | `client/BotsSurface.tsx` (list + settings), `client/BotSidebar.tsx` (the list, also inside the sidebar view), `client/bot-menus.ts` (bot, chat and display menus), `client/BotShortcuts.tsx` (sidebar section) |
| Header buttons | `client/header-buttons.tsx` |
| Cards | `client/cards/*` |
| Durable server state | `server/json-file.ts` (atomic writes, queued edits, damaged files kept aside) |
| Fetching pasted links | `server/safe-fetch.ts` (https, public addresses only, size and time limits) |

## Tests

`npm test` (vitest) and `npx tsc --noEmit`. `tests/native-chats.test.ts` covers chat ownership,
setup, plugin tools, chat lists and ACP tool names.

The end-to-end check on 2026-11-10 ran a throwaway Paseo 0.14 daemon (its own `PASEO_HOME` and port)
driven by Playwright: New chat opened Paseo's chat view; a picture sent through Paseo's composer showed
and was answered; a chat started with Paseo's "+" tab became the bot's chat with its prompt and tools;
New chat twice made one chat; the phone layout opened chats natively; the Bots screen, settings and
the Bot tools switch rendered. `.claude/skills/verify` (from
[markahesketh's fork](https://github.com/markahesketh/paseo-bots)) is a harness for the same checks;
its recipes are updated for the native chat view.

## Known limits

- Plugin RPCs reach this host only, so for a bot on another host chats are started through that
  host's API without the plugin's tools, and Paseo's "+" tab there doesn't make bot chats.
- Turning **Bot tools** off or adding apps changes new chats; existing chats keep their saved setup.
- In a bot's workspace, Paseo's "+" tab always gives the bot's provider, whatever the picker says.
- Skill review hashes SKILL.md only, not the other files in a skill folder.
- The Bots sidebar view lists your workspaces simply (project, status, pinned first, newest
  prompt); drag-ordering, labels and the other extras of Paseo's Default view aren't there.

## Upstream review (2026-12-01)

Upstream main up to `3a85a8d` (after npm 0.3.1). Its design is the opposite of this fork's: bot chats
run in the plugin's own chat view, which upstream keeps polishing. So a merge would bring back the
view this fork removed, and only self-contained fixes travel between the two.

Taken from upstream:

- `34f6b79` bot row actions stay visible on touch screens (an iPad in the browser), cherry-picked.
- The idea of `c58040c`: "Set up with the bot" titles its chat "Setup".
- `90a9cd2` / PR #22 (viewing a chat moved it up the list): solved here by ordering on Paseo's own
  `lastActivityAt`, which only real activity changes, instead of upstream's client-side tracker.
- `f20836b` / PR #20 (the list jumped to the top after opening a chat): doesn't arise in the
  sidebar view, which stays mounted while chats open.

Left out, with the reason:

- `2b53327`, `cfca663`, `0affbd8`, `afde1cc`, `a2a8493`, `2c460f9`: upstream's own chat view and desktop
  feature, which this fork doesn't have.
- `5d7017a`, `35d07de` (delegated work between bots), `a8e5f2a` (notify after proposal decisions),
  `e794160` (OAuth for remote MCP servers, ~3,100 lines plus dependencies): need Bot tools, which the
  Hermes bots run without. Worth another look if a non-Hermes bot with Bot tools is added.
- Open PRs #24 (OMP tool names) and #26 (memory opt-out): #24 is already covered here
  (`shared/tool-name.ts` reads `bots / ask_bot`); #26 only changes the plugin's system prompt, which
  ACP providers such as Hermes don't receive.

Offered back: branch `acp-tool-names` on this fork, based on upstream main, makes proposal, sign-in
and show_card cards appear for ACP providers (Hermes, Gemini) in upstream's own chat view, with tests.

## Credits

- [oliexe/paseo-bots](https://github.com/oliexe/paseo-bots), the original plugin (MIT).
- [kiawin/paseo-bots](https://github.com/kiawin/paseo-bots) first opened bot chats in Paseo's chat view;
  `client/header-buttons.tsx` is adapted from it.
- [markahesketh/paseo-bots](https://github.com/markahesketh/paseo-bots) for the verify harness in `.claude/skills/verify`.
