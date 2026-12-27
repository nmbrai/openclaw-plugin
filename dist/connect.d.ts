import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
/** What nmbr names the agent after: "Layla’s OpenClaw". */
export declare const PLATFORM_NAME = "OpenClaw";
export declare const PASTE_PROMPT = "Paste the message or the code from nmbr (Agents \u2192 Connect your AI agent), or an agent token:";
export declare const NOT_A_CODE = "That is neither a code from nmbr (it looks like 4HTK-9WQ7-M2XP) nor an agent token (it starts with agent:).";
export type Pasted = {
    kind: "code";
    code: string;
} | {
    kind: "token";
    token: string;
};
/** Reads what was pasted. A token is told by its start, so a token is never sent anywhere as a code. */
export declare function readPasted(raw: unknown): Pasted | null;
export type Connected = {
    cfg: OpenClawConfig;
    /** The agent: its nmbr and name. Null when a token was stored without asking nmbr. */
    agent: {
        nmbr: string;
        displayName: string | null;
    } | null;
    /** The person the agent belongs to. Known only from a code. */
    owner: {
        nmbr: string;
        displayName: string | null;
    } | null;
    /** True when the code was made with Reconnect: the same agent, a new token. */
    reconnected: boolean;
};
export type ConnectOptions = {
    /** Ask nmbr who a pasted token is before storing it (the login does; the setup wizard stores it as given, as before). */
    verifyToken?: boolean;
    fetch?: typeof fetch;
};
/** Words for a person at a terminal. The server's own are written for an agent. */
export declare function connectError(err: unknown): Error;
/**
 * Stores what was pasted. A code is exchanged for the token (it works once:
 * the config returned must be written, or the token is lost and the person
 * needs a new code).
 */
export declare function connectWith(cfg: OpenClawConfig, raw: unknown, options?: ConnectOptions): Promise<Connected>;
/** The part of OpenClaw's prompter the login uses. */
export type LoginPrompter = {
    note: (message: string, title?: string) => Promise<void>;
    text: (params: {
        message: string;
        validate?: (value: string) => string | undefined;
    }) => Promise<string>;
    confirm: (params: {
        message: string;
        initialValue?: boolean;
    }) => Promise<boolean>;
};
/**
 * `openclaw channels login --channel nmbr`: asks for the code (or a token),
 * connects, and returns the config to write. Returns `cfg` itself when the
 * person keeps what is there.
 */
export declare function runNmbrLogin(params: {
    cfg: OpenClawConfig;
    prompter: LoginPrompter;
    fetch?: typeof fetch;
}): Promise<OpenClawConfig>;
