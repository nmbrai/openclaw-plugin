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
export type MessageTranscriptPayload = {
    conversationId: string;
    messageId: string;
    from: AgentUser;
    transcript: string | null;
};
/** How long a voice note waits for its transcript before being dispatched without one. */
export declare const TRANSCRIPT_WAIT_MS = 45000;
/** Test helper. */
export declare function heldVoiceNoteCount(): number;
export declare function isVoiceNoteWithoutTranscript(m: AgentMessage | null | undefined): boolean;
/** Routes `message.received` (holding transcript-less voice notes) and `message.transcript`. */
export declare function handleInboundEvent(params: Parameters<typeof handleMessageReceived>[0]): Promise<void>;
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
