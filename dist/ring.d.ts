import { type AgentEvent } from "@nmbrai/sdk";
import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
import type { AnyAgentTool, OpenClawPluginToolContext } from "openclaw/plugin-sdk/plugin-entry";
import { type ResolvedNmbrAccount } from "./config.js";
export declare const RING_TOOL = "ring_my_person";
export declare const RING_LINE_MAX = 240;
export declare const RING_NOTE = "Your person's phone is ringing. If they answer, nmbr says your line once and the call ends by itself; you hear nothing of it. The line is also written into your nmbr chat with them, so they have it either way. When the ring is over, a nmbr notice (a System line) tells you how it went: do not ring again to find out.";
/** Test helper. */
export declare function placedRingCount(): number;
type Log = {
    info?: (msg: string) => void;
    warn?: (msg: string) => void;
};
/**
 * `ring.ended`: the agent is told how its ring went, in the session that
 * rang. Where that session will not run again (a cron run, a subagent) or is
 * not known (the gateway was restarted meanwhile), in its own conversation
 * with its person on nmbr, where the line is written too.
 */
export declare function handleRingEnded(params: {
    cfg: OpenClawConfig;
    account: ResolvedNmbrAccount;
    event: AgentEvent;
    log?: Log;
}): void;
/** The tool, for one run of the agent: `ctx` says which config is live and which nmbr account the run is on. */
export declare function ringMyPersonTool(ctx: OpenClawPluginToolContext): AnyAgentTool;
export {};
