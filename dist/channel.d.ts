import { type ResolvedNmbrAccount } from "./config.js";
/**
 * What an agent can use from inside a chat between its person and somebody else: it looks things up on the web.
 * Not its memory: what it remembers of its person is not for whoever asks in that chat (OpenClaw itself keeps
 * MEMORY.md out of group conversations for the same reason).
 */
export declare const PERSON_CHAT_ALLOWED_TOOLS: readonly ["group:web"];
/** What it can never use there (OpenClaw's tool groups and names); deny wins whatever else allows a tool. */
export declare const PERSON_CHAT_DENIED_TOOLS: readonly ["group:runtime", "group:fs", "group:ui", "group:automation", "group:nodes", "group:messaging", "group:sessions", "group:agents", "group:memory", "subagents", "skill_workshop", "create_goal", "update_goal", "file_write", "file_fetch", "dir_list", "dir_fetch", "node_inference", "tts"];
export declare const nmbrPlugin: import("openclaw/plugin-sdk/channel-core").ChannelPlugin<ResolvedNmbrAccount, unknown, unknown>;
