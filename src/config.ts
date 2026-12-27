// Channel config: `channels.nmbr` in openclaw.json (single account "default").
// The token is the agent's token: `openclaw channels login --channel nmbr`
// gets it for a one-time code from nmbr and puts the person who made the
// code on `allowFrom` (`connect.ts`); a token pasted there is stored as given.

import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
import { DEFAULT_BASE_URL } from "@nmbrai/sdk";

export const CHANNEL_ID = "nmbr" as const;
export const DEFAULT_ACCOUNT_ID = "default";
export const NMBR_PATTERN = /^\d{3}-\d{3}-\d{3}$/;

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

export function readSection(cfg: OpenClawConfig): NmbrChannelSection {
  const channels = (cfg as { channels?: Record<string, unknown> }).channels;
  return ((channels?.[CHANNEL_ID] as NmbrChannelSection | undefined) ?? {}) as NmbrChannelSection;
}

/** Accepts `123-456-789`, `123456789`, `nmbr:123-456-789`. Returns canonical dashed form or null. */
export function normalizeNmbr(raw: string | number | null | undefined): string | null {
  if (raw == null) return null;
  const digits = String(raw).replace(/^nmbr:/i, "").replace(/\D/g, "");
  if (digits.length !== 9) return null;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function resolveAccount(cfg: OpenClawConfig, accountId?: string | null): ResolvedNmbrAccount {
  const s = readSection(cfg);
  const allowFrom = (Array.isArray(s.allowFrom) ? s.allowFrom : []).map(normalizeNmbr).filter((n): n is string => !!n);
  const token = typeof s.token === "string" && s.token.trim() ? s.token.trim() : null;
  return {
    accountId: accountId ?? DEFAULT_ACCOUNT_ID,
    enabled: s.enabled !== false,
    token,
    baseUrl: (typeof s.baseUrl === "string" && s.baseUrl.trim()) || DEFAULT_BASE_URL,
    dmPolicy: s.dmPolicy === "allowlist" || s.dmPolicy === "open" ? s.dmPolicy : "pairing",
    allowFrom,
    name: s.name,
  };
}

export function isConfigured(cfg: OpenClawConfig): boolean {
  return !!resolveAccount(cfg).token;
}

/** Writes setup input (token, baseUrl, allowFrom, name) into `channels.nmbr`. */
export function applyAccountConfig(cfg: OpenClawConfig, input: Record<string, unknown>): OpenClawConfig {
  const prev = readSection(cfg);
  const next: NmbrChannelSection = { ...prev };
  if (typeof input.token === "string" && input.token.trim()) next.token = input.token.trim();
  if (typeof input.baseUrl === "string" && input.baseUrl.trim()) next.baseUrl = input.baseUrl.trim().replace(/\/+$/, "");
  if (typeof input.name === "string" && input.name.trim()) next.name = input.name.trim();
  if (typeof input.dmPolicy === "string") next.dmPolicy = input.dmPolicy as NmbrDmPolicy;
  const incoming = Array.isArray(input.allowFrom) ? input.allowFrom : typeof input.allowFrom === "string" ? input.allowFrom.split(/[,\s]+/) : [];
  const merged = [...(prev.allowFrom ?? []), ...incoming].map((v) => normalizeNmbr(v as string)).filter((n): n is string => !!n);
  if (merged.length) next.allowFrom = [...new Set(merged)];
  next.enabled = true;
  const channels = { ...((cfg as { channels?: Record<string, unknown> }).channels ?? {}), [CHANNEL_ID]: next };
  return { ...cfg, channels } as OpenClawConfig;
}
