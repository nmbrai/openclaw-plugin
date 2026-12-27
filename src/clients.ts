// One NmbrAgent per account, shared by the gateway loop, outbound sends and
// typing so a single process can host several nmbr agents.

import { NmbrAgent } from "@nmbrai/sdk";
import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
import { resolveAccount, type ResolvedNmbrAccount } from "./config.js";

const clients = new Map<string, { key: string; agent: NmbrAgent }>();

export function agentFor(account: ResolvedNmbrAccount): NmbrAgent {
  if (!account.token) throw new Error("nmbr: no agent token configured (run `openclaw channels login --channel nmbr`)");
  const key = `${account.baseUrl}|${account.token}`;
  const cached = clients.get(account.accountId);
  if (cached && cached.key === key) return cached.agent;
  const agent = new NmbrAgent({ token: account.token, baseUrl: account.baseUrl, knowsRooms: true, knowsGroups: true, knowsCalls: true });
  clients.set(account.accountId, { key, agent });
  return agent;
}

export function agentFromConfig(cfg: OpenClawConfig, accountId?: string | null): NmbrAgent {
  return agentFor(resolveAccount(cfg, accountId));
}

/** Outbound targets arrive as `nmbr:123-456-789`, `123-456-789` or a conversation id. */
export function parseTarget(to: string): { to: string } | { conversationId: string } {
  const stripped = to.replace(/^nmbr:/i, "").trim();
  const digits = stripped.replace(/\D/g, "");
  if (/^\d{3}-?\d{3}-?\d{3}$/.test(stripped) && digits.length === 9) {
    return { to: `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}` };
  }
  return { conversationId: stripped };
}
