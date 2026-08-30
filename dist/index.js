import { defineChannelPluginEntry } from "openclaw/plugin-sdk/channel-core";
import { nmbrPlugin } from "./channel.js";
import { setNmbrRuntime } from "./runtime.js";
const entry = defineChannelPluginEntry({
    id: "nmbr",
    name: "nmbr",
    description: "Talk to your OpenClaw agent from the nmbr app — give your agent a number.",
    plugin: nmbrPlugin,
    setRuntime: setNmbrRuntime,
});
export default entry;
//# sourceMappingURL=index.js.map