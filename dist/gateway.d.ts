import type { ChannelGatewayContext } from "openclaw/plugin-sdk/channel-contract";
import type { ResolvedNmbrAccount } from "./config.js";
export declare function startNmbrAccount(ctx: ChannelGatewayContext<ResolvedNmbrAccount>): Promise<void>;
