import type { AgentEvent, NmbrAgent } from "@nmbrai/sdk";
import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
import { type ResolvedNmbrAccount } from "./config.js";
type Log = {
    info?: (msg: string) => void;
    warn?: (msg: string) => void;
    error?: (msg: string) => void;
};
/** The second conversation a call with several agents is to OpenClaw: every turn in which another agent has a word. */
export declare const CALL_OTHERS = "-call-others";
/** The conversation in which the minutes of a call the agent listened to are written. */
export declare const CALL_MINUTES = "-call-minutes";
/** Test helper. */
export declare function forgetCalls(): void;
type Params = {
    cfg: OpenClawConfig;
    account: ResolvedNmbrAccount;
    agent: NmbrAgent;
    agentNmbr: string;
    event: AgentEvent;
    log?: Log;
};
/** Routes `call.incoming`, `call.said`, `call.over`, and the `call.ended` of a call the agent listened to. */
export declare function handleCallEvent(params: Params): Promise<void>;
export {};
