import { NmbrAgent } from "@nmbrai/sdk";
import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
import { type ResolvedNmbrAccount } from "./config.js";
export declare function agentFor(account: ResolvedNmbrAccount): NmbrAgent;
export declare function agentFromConfig(cfg: OpenClawConfig, accountId?: string | null): NmbrAgent;
/** Outbound targets arrive as `nmbr:123-456-789`, `123-456-789` or a conversation id. */
export declare function parseTarget(to: string): {
    to: string;
} | {
    conversationId: string;
};
