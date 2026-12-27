// Connecting: what a person pastes becomes the agent's token in `channels.nmbr`.
//
// Two things can be pasted. The usual one is what nmbr gives under
// "Connect your AI agent": a message with a one-time code ("… My code is
// 4HTK-9WQ7-M2XP."), or the code alone. The plugin exchanges it for the agent's
// token itself, so nobody copies a token, and the person who made the code
// is put on `allowFrom`: they can write to their agent at once. The other is
// an agent token (`agent:…`) from "Create an agent", as before.

import { NmbrAgent, NmbrApiError, pairWithCode, readPairingCode } from "@nmbrai/sdk";
import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
import { applyAccountConfig, resolveAccount } from "./config.js";

/** What nmbr names the agent after: "Layla’s OpenClaw". */
export const PLATFORM_NAME = "OpenClaw";

export const PASTE_PROMPT = "Paste the message or the code from nmbr (Agents → Connect your AI agent), or an agent token:";
export const NOT_A_CODE = "That is neither a code from nmbr (it looks like 4HTK-9WQ7-M2XP) nor an agent token (it starts with agent:).";
const CODE_REFUSED = "nmbr did not take that code: it is wrong, was already used, or is older than 15 minutes. Make a new one in nmbr: Agents → Connect your AI agent.";

export type Pasted = { kind: "code"; code: string } | { kind: "token"; token: string };

/** Reads what was pasted. A token is told by its start, so a token is never sent anywhere as a code. */
export function readPasted(raw: unknown): Pasted | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (/^agent:\S+$/.test(text)) return { kind: "token", token: text };
  const code = readPairingCode(text);
  return code ? { kind: "code", code } : null;
}

export type Connected = {
  cfg: OpenClawConfig;
  /** The agent: its nmbr and name. Null when a token was stored without asking nmbr. */
  agent: { nmbr: string; displayName: string | null } | null;
  /** The person the agent belongs to. Known only from a code. */
  owner: { nmbr: string; displayName: string | null } | null;
  /** True when the code was made with Reconnect: the same agent, a new token. */
  reconnected: boolean;
};

export type ConnectOptions = {
  /** Ask nmbr who a pasted token is before storing it (the login does; the setup wizard stores it as given, as before). */
  verifyToken?: boolean;
  fetch?: typeof fetch;
};

/** Words for a person at a terminal. The server's own are written for an agent. */
export function connectError(err: unknown): Error {
  if (err instanceof NmbrApiError) {
    if (err.code === "invalid_code") return new Error(CODE_REFUSED);
    if (err.code === "agent_limit_reached") return new Error("You already have as many agents as nmbr allows. Remove one in nmbr (Agents → Yours), then use the same code again.");
    if (err.status === 401) return new Error("nmbr did not accept that token. Make a new one in nmbr: Agents → Yours → your agent → New token.");
    if (err.code === "rate_limited") return new Error(`nmbr asks you to wait${err.retryAfterSeconds ? ` ${err.retryAfterSeconds} seconds` : " a moment"} and try again.`);
    return new Error(`nmbr answered ${err.code}: ${err.message}`);
  }
  return err instanceof Error ? err : new Error(String(err));
}

/**
 * Stores what was pasted. A code is exchanged for the token (it works once:
 * the config returned must be written, or the token is lost and the person
 * needs a new code).
 */
export async function connectWith(cfg: OpenClawConfig, raw: unknown, options: ConnectOptions = {}): Promise<Connected> {
  const pasted = readPasted(raw);
  if (!pasted) throw new Error(NOT_A_CODE);
  const baseUrl = resolveAccount(cfg).baseUrl;
  try {
    if (pasted.kind === "token") {
      const me = options.verifyToken ? await new NmbrAgent({ token: pasted.token, baseUrl, fetch: options.fetch, knowsRooms: true, knowsGroups: true, knowsCalls: true }).me() : null;
      return { cfg: applyAccountConfig(cfg, { token: pasted.token }), agent: me ? { nmbr: me.nmbr, displayName: me.displayName ?? null } : null, owner: null, reconnected: false };
    }
    const paired = await pairWithCode(pasted.code, { platform: PLATFORM_NAME, baseUrl, fetch: options.fetch, knowsRooms: true, knowsGroups: true, knowsCalls: true });
    return {
      cfg: applyAccountConfig(cfg, { token: paired.token, allowFrom: [paired.owner.nmbr] }),
      agent: { nmbr: paired.agent.nmbr, displayName: paired.agent.displayName ?? null },
      owner: { nmbr: paired.owner.nmbr, displayName: paired.owner.displayName ?? null },
      reconnected: paired.reconnected,
    };
  } catch (err) {
    throw connectError(err);
  }
}

/** The part of OpenClaw's prompter the login uses. */
export type LoginPrompter = {
  note: (message: string, title?: string) => Promise<void>;
  text: (params: { message: string; validate?: (value: string) => string | undefined }) => Promise<string>;
  confirm: (params: { message: string; initialValue?: boolean }) => Promise<boolean>;
};

const MAX_TRIES = 3;

/**
 * `openclaw channels login --channel nmbr`: asks for the code (or a token),
 * connects, and returns the config to write. Returns `cfg` itself when the
 * person keeps what is there.
 */
export async function runNmbrLogin(params: { cfg: OpenClawConfig; prompter: LoginPrompter; fetch?: typeof fetch }): Promise<OpenClawConfig> {
  const { cfg, prompter } = params;
  if (resolveAccount(cfg).token) {
    const again = await prompter.confirm({ message: "nmbr is already connected here. Connect again? What you paste replaces the current token.", initialValue: false });
    if (!again) return cfg;
  }
  await prompter.note(
    [
      "In the nmbr app: Agents → Connect your AI agent. Copy the message it shows and paste it here.",
      "The code in it works once, for 15 minutes.",
      "No such entry in your app? Use Agents → Yours → Create an agent, and paste its token instead.",
    ].join("\n"),
    "nmbr",
  );
  for (let attempt = 1; ; attempt++) {
    const pasted = await prompter.text({ message: PASTE_PROMPT, validate: (value) => (readPasted(value) ? undefined : NOT_A_CODE) });
    try {
      const done = await connectWith(cfg, pasted, { verifyToken: true, fetch: params.fetch });
      const who = done.agent ? `${done.agent.displayName ?? "your agent"} (${done.agent.nmbr})` : "your agent";
      const lines = [done.reconnected ? `Connected again as ${who}.` : `Connected as ${who}.`];
      if (done.owner) lines.push(`${done.owner.displayName ?? done.owner.nmbr} (${done.owner.nmbr}) can write to it now: open the chat with it in nmbr and say hi.`);
      else lines.push("To write to it from nmbr, put your own nmbr in channels.nmbr.allowFrom, or approve the code it sends you with `openclaw pairing approve nmbr <code>`.");
      await prompter.note(lines.join("\n"), "nmbr");
      return done.cfg;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // A refused code or token is asked for again; anything else (no network, a limit) ends the login.
      const retry = (message === CODE_REFUSED || message.startsWith("nmbr did not accept that token")) && attempt < MAX_TRIES;
      if (!retry) throw err;
      await prompter.note(message, "nmbr");
    }
  }
}
