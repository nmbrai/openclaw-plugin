// The ChannelPlugin: declarative bits via createChatChannelPlugin, plus the
// gateway loop and typing heartbeat attached directly (as the bundled
// channels do). Approvals need no channel code in v0.1: OpenClaw delivers
// exec/plugin approval prompts as normal messages and accepts `/approve <id>`
// from an authorized sender in the same nmbr chat.
import { isItsPersonsRoom } from "./inbound.js";
import { createChatChannelPlugin, createChannelPluginBase } from "openclaw/plugin-sdk/channel-core";
import { CHANNEL_ID, DEFAULT_ACCOUNT_ID, applyAccountConfig, isConfigured, normalizeNmbr, readSection, resolveAccount } from "./config.js";
import { agentFromConfig, parseTarget } from "./clients.js";
import { startNmbrAccount } from "./gateway.js";
import { NOT_A_CODE, PASTE_PROMPT, connectWith, readPasted, runNmbrLogin } from "./connect.js";
const setupWizard = {
    channel: CHANNEL_ID,
    status: {
        configuredLabel: "Connected",
        unconfiguredLabel: "Not configured",
        resolveConfigured: ({ cfg }) => isConfigured(cfg),
    },
    credentials: [
        {
            inputKey: "token",
            providerHint: CHANNEL_ID,
            credentialLabel: "Code or agent token",
            preferredEnvVar: "NMBR_AGENT_TOKEN",
            envPrompt: "Use NMBR_AGENT_TOKEN from the environment?",
            keepPrompt: "Keep the current agent token?",
            inputPrompt: PASTE_PROMPT,
            helpTitle: "nmbr",
            helpLines: [
                "In the nmbr app: Agents → Connect your AI agent. Copy the message it shows and paste it here; its code works once, for 15 minutes.",
                "No such entry in your app? Use Agents → Yours → Create an agent, and paste its token instead.",
            ],
            // A code is exchanged for the token here, and its maker goes on allowFrom; a token is stored as given.
            applySet: async ({ cfg, resolvedValue }) => (await connectWith(cfg, resolvedValue)).cfg,
            inspect: ({ cfg }) => {
                const token = readSection(cfg).token;
                return { accountConfigured: Boolean(token), hasConfiguredValue: Boolean(token) };
            },
        },
    ],
};
/**
 * What an agent can use from inside a chat between its person and somebody else: it looks things up on the web.
 * Not its memory: what it remembers of its person is not for whoever asks in that chat (OpenClaw itself keeps
 * MEMORY.md out of group conversations for the same reason).
 */
export const PERSON_CHAT_ALLOWED_TOOLS = ["group:web"];
/** What it can never use there (OpenClaw's tool groups and names); deny wins whatever else allows a tool. */
export const PERSON_CHAT_DENIED_TOOLS = ["group:runtime", "group:fs", "group:ui", "group:automation", "group:nodes", "group:messaging", "group:sessions", "group:agents", "group:memory", "subagents", "skill_workshop", "create_goal", "update_goal", "file_write", "file_fetch", "dir_list", "dir_fetch", "node_inference", "tts"];
const CAPABILITIES = { chatTypes: ["direct"], reply: true, reactions: true, media: false, blockStreaming: true };
const base = createChannelPluginBase({
    id: CHANNEL_ID,
    meta: {
        label: "nmbr",
        selectionLabel: "nmbr (your agent gets a number)",
        docsPath: "/developers/docs/openclaw",
        blurb: "Text your OpenClaw agent from the nmbr app.",
        markdownCapable: false,
        quickstartAllowFrom: true,
    },
    capabilities: { ...CAPABILITIES, chatTypes: [...CAPABILITIES.chatTypes] },
    setupWizard,
    config: {
        listAccountIds: () => [DEFAULT_ACCOUNT_ID],
        resolveAccount,
        inspectAccount: (cfg) => {
            const a = resolveAccount(cfg);
            return { enabled: a.enabled, configured: !!a.token, tokenStatus: a.token ? "available" : "missing" };
        },
        isEnabled: (account) => account.enabled,
        isConfigured: (account) => !!account.token,
        unconfiguredReason: () => "not connected — run `openclaw channels login --channel nmbr`",
        describeAccount: (account) => ({ accountId: account.accountId, name: account.name, enabled: account.enabled, configured: !!account.token }),
        resolveAllowFrom: ({ cfg }) => resolveAccount(cfg).allowFrom,
    },
    setup: {
        applyAccountConfig: ({ cfg, input }) => applyAccountConfig(cfg, input),
        validateInput: ({ input }) => {
            // The flags of `openclaw channels add` are applied without a network call, so a one-time
            // code cannot be exchanged on this path: it is taken by the login and the guided setup.
            const token = typeof input.token === "string" ? input.token.trim() : "";
            if (!token)
                return null;
            const pasted = readPasted(token);
            if (pasted?.kind === "code")
                return "That is a one-time code from nmbr, not a token. Run `openclaw channels login --channel nmbr` and paste it there.";
            if (pasted?.kind !== "token")
                return NOT_A_CODE;
            return null;
        },
    },
});
export const nmbrPlugin = createChatChannelPlugin({
    // createChannelPluginBase types capabilities/config as optional; the chat
    // builder wants them present — they are.
    base: { ...base, capabilities: base.capabilities ?? { ...CAPABILITIES, chatTypes: [...CAPABILITIES.chatTypes] }, config: base.config },
    security: {
        dm: {
            channelKey: CHANNEL_ID,
            resolvePolicy: (account) => account.dmPolicy,
            resolveAllowFrom: (account) => account.allowFrom,
            defaultPolicy: "pairing",
            normalizeEntry: (raw) => normalizeNmbr(raw) ?? raw,
        },
    },
    pairing: {
        text: {
            idLabel: "nmbr",
            message: "Send this code to the person running the agent, or approve it with `openclaw pairing approve nmbr <code>`.",
            notify: async ({ cfg, id, message }) => {
                const agent = agentFromConfig(cfg);
                await agent.sendText(parseTarget(id), message);
            },
        },
    },
    threading: { topLevelReplyToMode: "reply" },
    outbound: {
        base: { deliveryMode: "direct", textChunkLimit: 4000, chunkerMode: "text" },
        attachedResults: {
            channel: CHANNEL_ID,
            sendText: async ({ cfg, to, text, accountId, replyToId }) => {
                const agent = agentFromConfig(cfg, accountId);
                const res = await agent.sendText(parseTarget(to), text, replyToId ? { replyToId } : {});
                return { messageId: res.message.id, conversationId: res.conversationId };
            },
        },
    },
});
nmbrPlugin.gateway = { startAccount: startNmbrAccount };
// A chat between the agent's person and somebody else is a group to OpenClaw (src/inbound.ts). The agent is
// handed every line of it, not only the ones that name it: OpenClaw then tells the model "you see every
// message; most need no response" instead of "you are invoked only when mentioned".
//
// And it does not act from inside such a chat: there it has no tool that runs a command, touches a file, drives
// a browser, starts other agents or writes anywhere else. Whoever writes in the chat, the other person
// included, cannot make it do something; it acts from its person's own chat with it, where only its person
// speaks. It still looks things up on the web, and answers.
nmbrPlugin.groups = {
    resolveRequireMention: () => false,
    // Both: the short list of what it may use (so that a tool added later, by another plugin or an MCP server,
    // is not there either), and what it may never use (deny wins whatever else allows it).
    //
    // A person's room with their agents (nmbr Mesh step 4) is two groups (src/inbound.ts). The one that holds
    // only its person's own lines has the agent's own tools, as its chat with them does (no policy of ours).
    // The other, in which a line of another agent or of nmbr AI stands, has what a chat between two people
    // has. OpenClaw reads the group from the session key, so a line cannot claim the first.
    resolveToolPolicy: ({ groupId }) => (isItsPersonsRoom(groupId) ? undefined : { allow: [...PERSON_CHAT_ALLOWED_TOOLS], deny: [...PERSON_CHAT_DENIED_TOOLS] }),
};
// `openclaw channels login --channel nmbr`: asks for the code from nmbr (or a
// token), connects, and writes `channels.nmbr`. The two OpenClaw modules are
// loaded here, when a person logs in, not when the gateway loads the plugin.
nmbrPlugin.auth = {
    login: async ({ cfg }) => {
        const { createClackPrompter } = await import("openclaw/plugin-sdk/setup-runtime");
        const { replaceConfigFile } = await import("openclaw/plugin-sdk/config-mutation");
        const next = await runNmbrLogin({ cfg, prompter: createClackPrompter() });
        if (next !== cfg)
            await replaceConfigFile({ nextConfig: next, afterWrite: { mode: "auto" } });
    },
};
nmbrPlugin.heartbeat = {
    sendTyping: async ({ cfg, to, accountId }) => {
        const target = parseTarget(to);
        if (!("conversationId" in target))
            return; // typing needs a conversation; skip nmbr-addressed targets
        await agentFromConfig(cfg, accountId).setTyping(target.conversationId, true).catch(() => { });
    },
    clearTyping: async ({ cfg, to, accountId }) => {
        const target = parseTarget(to);
        if (!("conversationId" in target))
            return;
        await agentFromConfig(cfg, accountId).setTyping(target.conversationId, false).catch(() => { });
    },
};
//# sourceMappingURL=channel.js.map