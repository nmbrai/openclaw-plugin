import { type PluginRuntime } from "openclaw/plugin-sdk/runtime-store";
export declare const setNmbrRuntime: (next: PluginRuntime) => void;
export declare const getNmbrRuntime: () => PluginRuntime;
export declare const tryGetNmbrRuntime: () => PluginRuntime | null;
