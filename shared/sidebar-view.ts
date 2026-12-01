import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** The Bots sidebar view's layout on this device: projects folded away. Bots fold with the Bots screen. */
export const sidebarViewPrefs = defineSettings({
  id: "sidebar-view",
  scope: "device",
  version: 1,
  schema: z.object({ collapsedProjects: z.array(z.string()).default([]) }),
});
