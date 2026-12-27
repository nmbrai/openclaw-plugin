import { defineChannelPluginEntry } from "openclaw/plugin-sdk/channel-core";
import type { OpenClawPluginDefinition } from "openclaw/plugin-sdk/plugin-entry";
import { askNmbrAiTool } from "./ask.js";
import { nmbrPlugin } from "./channel.js";
import { ringMyPersonTool } from "./ring.js";
import { setNmbrRuntime } from "./runtime.js";

const entry: OpenClawPluginDefinition = defineChannelPluginEntry({
  id: "nmbr",
  name: "nmbr",
  description: "Talk to your OpenClaw agent from the nmbr app — give your agent a number.",
  plugin: nmbrPlugin,
  setRuntime: setNmbrRuntime,
  // The agent's tools: asking nmbr AI about its person's chats (ask.ts) and ringing its person (ring.ts). Declared in openclaw.plugin.json, contracts.tools.
  registerFull(api) {
    api.registerTool(askNmbrAiTool);
    api.registerTool(ringMyPersonTool);
  },
});

export default entry;
