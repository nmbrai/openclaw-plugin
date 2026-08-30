import type { NmbrAgent, AgentEvent, AgentMessage, AgentUser } from "@nmbrai/sdk";
import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
import { type ResolvedNmbrAccount } from "./config.js";
type Log = {
    info?: (msg: string) => void;
    warn?: (msg: string) => void;
    error?: (msg: string) => void;
};
export type MessageReceivedPayload = {
    conversationId: string;
    from: AgentUser;
    message: AgentMessage;
};
/** Text the agent should see for a message: content plus a tag for non-text types. */
export declare function describeMessage(m: AgentMessage): string;
/** DM policy: who may talk to the agent. nmbr already limits senders to users who added the agent. */
export declare function isSenderAllowed(account: ResolvedNmbrAccount, senderNmbr: string): boolean;
export declare function handleMessageReceived(params: {
    cfg: OpenClawConfig;
    account: ResolvedNmbrAccount;
    agent: NmbrAgent;
    agentNmbr: string;
    event: AgentEvent;
    log?: Log;
}): Promise<void>;
export {};
