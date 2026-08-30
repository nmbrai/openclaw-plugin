import { defineSetupPluginEntry } from "openclaw/plugin-sdk/channel-core";
import { nmbrPlugin } from "./channel.js";

const entry: ReturnType<typeof defineSetupPluginEntry> = defineSetupPluginEntry(nmbrPlugin);

export default entry;
