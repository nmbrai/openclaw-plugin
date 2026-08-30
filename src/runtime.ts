// The PluginRuntime handed to us by defineChannelPluginEntry.setRuntime.
// Everything that talks to OpenClaw's reply/routing/session helpers reads it
// from here; nothing else in the plugin imports OpenClaw runtime chunks.

import { createPluginRuntimeStore, type PluginRuntime } from "openclaw/plugin-sdk/runtime-store";

const store = createPluginRuntimeStore<PluginRuntime>("nmbr plugin runtime is not initialized");
export const setNmbrRuntime = store.setRuntime;
export const getNmbrRuntime = store.getRuntime;
export const tryGetNmbrRuntime = store.tryGetRuntime;
