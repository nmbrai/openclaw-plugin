// The ChannelPlugin: declarative bits via createChatChannelPlugin, plus the
// gateway loop and typing heartbeat attached directly (as the bundled
// channels do). Approvals need no channel code in v0.1: OpenClaw delivers
// exec/plugin approval prompts as normal messages and accepts `/approve <id>`
// from an authorized sender in the same nmbr chat.
import { createChatChannelPlugin, createChannelPluginBase } from "openclaw/plugin-sdk/channel-core";
import { CHANNEL_ID, DEFAULT_ACCOUNT_ID, applyAccountConfig, isConfigured, normalizeNmbr, readSection, resolveAccount } from "./config.js";
import { agentFromConfig, parseTarget } from "./clients.js";
import { startNmbrAccount } from "./gateway.js";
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
            credentialLabel: "Agent token",
            preferredEnvVar: "NMBR_AGENT_TOKEN",
            envPrompt: "Use NMBR_AGENT_TOKEN from the environment?",
            keepPrompt: "Keep the current agent token?",
            inputPrompt: "Paste the agent token from the nmbr app (Agents → Yours → your agent → New token):",
            inspect: ({ cfg }) => {
                const token = readSection(cfg).token;
                return { accountConfigured: Boolean(token), hasConfiguredValue: Boolean(token) };
            },
        },
    ],
};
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
        unconfiguredReason: () => "no agent token — run `openclaw channels login --channel nmbr`",
        describeAccount: (account) => ({ accountId: account.accountId, name: account.name, enabled: account.enabled, configured: !!account.token }),
        resolveAllowFrom: ({ cfg }) => resolveAccount(cfg).allowFrom,
    },
    setup: {
        applyAccountConfig: ({ cfg, input }) => applyAccountConfig(cfg, input),
        validateInput: ({ input }) => {
            const token = typeof input.token === "string" ? input.token.trim() : "";
            if (token && !token.startsWith("agent:"))
                return "That doesn't look like an nmbr agent token (they start with `agent:`).";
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