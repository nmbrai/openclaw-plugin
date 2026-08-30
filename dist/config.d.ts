import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
export declare const CHANNEL_ID: "nmbr";
export declare const DEFAULT_ACCOUNT_ID = "default";
export declare const NMBR_PATTERN: RegExp;
export type NmbrDmPolicy = "allowlist" | "pairing" | "open";
export type NmbrChannelSection = {
    enabled?: boolean;
    name?: string;
    token?: string;
    baseUrl?: string;
    dmPolicy?: NmbrDmPolicy;
    allowFrom?: string[];
};
export type ResolvedNmbrAccount = {
    accountId: string;
    enabled: boolean;
    token: string | null;
    baseUrl: string;
    dmPolicy: NmbrDmPolicy;
    allowFrom: string[];
    name?: string;
};
export declare function readSection(cfg: OpenClawConfig): NmbrChannelSection;
/** Accepts `123-456-789`, `123456789`, `nmbr:123-456-789`. Returns canonical dashed form or null. */
export declare function normalizeNmbr(raw: string | number | null | undefined): string | null;
export declare function resolveAccount(cfg: OpenClawConfig, accountId?: string | null): ResolvedNmbrAccount;
export declare function isConfigured(cfg: OpenClawConfig): boolean;
/** Writes setup input (token, baseUrl, allowFrom, name) into `channels.nmbr`. */
export declare function applyAccountConfig(cfg: OpenClawConfig, input: Record<string, unknown>): OpenClawConfig;
