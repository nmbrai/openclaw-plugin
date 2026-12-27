import type { AnyAgentTool, OpenClawPluginToolContext } from "openclaw/plugin-sdk/plugin-entry";
export declare const ASK_TOOL = "ask_nmbr_ai";
export declare const ASK_QUESTION_MAX = 500;
/** The tool, for one run of the agent: `ctx` says which config is live and which nmbr account the run is on. */
export declare function askNmbrAiTool(ctx: OpenClawPluginToolContext): AnyAgentTool;
