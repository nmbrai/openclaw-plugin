// Inbound: one nmbr `message.received` event → one OpenClaw turn.
//
// Voice notes: nmbr transcribes them AFTER `message.received` is queued and
// sends the words as a separate `message.transcript` event a moment later.
// A note without a transcript is therefore held (not dispatched) until its
// transcript arrives, or for TRANSCRIPT_WAIT_MS, whichever comes first — so
// the model sees "[voice note] …the words…" as one turn instead of a
// "[voice note — no transcript]" it can't act on.
//
// The route, session key and MsgContext follow the bundled channels' shape
// (Provider/Surface "nmbr", From/To as `nmbr:<nmbr>`), so commands, session
// persistence, same-chat `/approve` and reply threading work unchanged. The
// reply comes back through `deliver`, which sends it over the Agent API.
import { getNmbrRuntime } from "./runtime.js";
import { CHANNEL_ID, normalizeNmbr } from "./config.js";
/** How long a voice note waits for its transcript before being dispatched without one. */
export const TRANSCRIPT_WAIT_MS = 45_000;
const heldVoiceNotes = new Map();
/** Test helper. */
export function heldVoiceNoteCount() { return heldVoiceNotes.size; }
export function isVoiceNoteWithoutTranscript(m) {
    return !!m && m.type === "voice" && !m.transcript;
}
/** Routes `message.received` (holding transcript-less voice notes) and `message.transcript`. */
export async function handleInboundEvent(params) {
    const { event, log } = params;
    if (event.type === "message.received") {
        const p = event.payload;
        if (!isVoiceNoteWithoutTranscript(p.message))
            return handleMessageReceived(params);
        const id = p.message.id;
        const timer = setTimeout(() => {
            heldVoiceNotes.delete(id);
            handleMessageReceived(params).catch((err) => log?.error?.(`nmbr: inbound handling failed: ${String(err)}`));
        }, TRANSCRIPT_WAIT_MS);
        timer.unref?.();
        heldVoiceNotes.set(id, { event, timer });
        return;
    }
    if (event.type === "message.transcript") {
        const t = event.payload;
        const held = heldVoiceNotes.get(t.messageId);
        if (held) {
            clearTimeout(held.timer);
            heldVoiceNotes.delete(t.messageId);
        }
        if (!held && !t.transcript)
            return; // masked, and nothing waiting: nothing to say
        const base = held
            ? held.event.payload
            : { conversationId: t.conversationId, from: t.from, message: { id: t.messageId, type: "voice", content: "", createdAt: event.ts } };
        const merged = { ...(held?.event ?? event), type: "message.received", payload: { ...base, message: { ...base.message, transcript: t.transcript ?? undefined } } };
        return handleMessageReceived({ ...params, event: merged });
    }
}
/** Text the agent should see for a message: content plus a tag for non-text types. */
export function describeMessage(m) {
    const content = (m.content ?? "").trim();
    switch (m.type) {
        case "text":
            return content;
        case "voice":
            return m.transcript ? `[voice note] ${m.transcript}` : "[voice note — no transcript]";
        case "image":
            return content ? `[image] ${content}` : "[image]";
        case "video":
            return content ? `[video] ${content}` : "[video]";
        case "document":
            return `[document${m.document?.name ? `: ${m.document.name}` : ""}]${content ? ` ${content}` : ""}`;
        case "location":
            return `[location ${m.location?.latitude},${m.location?.longitude}]${content ? ` ${content}` : ""}`;
        case "contact":
            return `[shared contact ${m.sharedContact?.nmbr ?? ""}]${content ? ` ${content}` : ""}`;
        default:
            return content || `[${m.type}]`;
    }
}
/** DM policy: who may talk to the agent. nmbr already limits senders to users who added the agent. */
export function isSenderAllowed(account, senderNmbr) {
    if (account.dmPolicy === "open")
        return true;
    return account.allowFrom.includes(senderNmbr);
}
export async function handleMessageReceived(params) {
    const { cfg, account, agent, agentNmbr, event, log } = params;
    const payload = event.payload;
    const senderNmbr = normalizeNmbr(payload.from?.nmbr);
    if (!senderNmbr || !payload.message)
        return;
    const conversationId = payload.conversationId;
    if (!isSenderAllowed(account, senderNmbr)) {
        if (account.dmPolicy === "pairing") {
            await sendPairingPrompt({ cfg, account, agent, conversationId, senderNmbr, log });
        }
        else {
            log?.info?.(`nmbr: ignoring message from ${senderNmbr} (not in allowFrom)`);
        }
        return;
    }
    const runtime = getNmbrRuntime();
    const ch = runtime.channel;
    const route = ch.routing.resolveAgentRoute({
        cfg,
        channel: CHANNEL_ID,
        accountId: account.accountId,
        peer: { kind: "direct", id: senderNmbr },
    });
    const text = describeMessage(payload.message);
    const ctx = ch.reply.finalizeInboundContext({
        Body: text,
        BodyForAgent: text,
        RawBody: text,
        From: `nmbr:${senderNmbr}`,
        To: `nmbr:${agentNmbr}`,
        SessionKey: route.sessionKey,
        AccountId: route.accountId,
        ChatType: "direct",
        ConversationLabel: payload.from.displayName ?? senderNmbr,
        SenderName: payload.from.displayName ?? senderNmbr,
        SenderId: senderNmbr,
        MessageSid: payload.message.id,
        ReplyToId: payload.message.replyToId ?? undefined,
        Timestamp: Date.parse(String(payload.message.createdAt)) || Date.now(),
        Provider: CHANNEL_ID,
        Surface: CHANNEL_ID,
        OriginatingChannel: CHANNEL_ID,
        OriginatingTo: `nmbr:${senderNmbr}`,
        ChatId: conversationId,
        CommandAuthorized: true,
    });
    let typing = false;
    const stopTyping = async () => {
        if (!typing)
            return;
        typing = false;
        await agent.setTyping(conversationId, false).catch(() => { });
    };
    await ch.reply.dispatchReplyWithBufferedBlockDispatcher({
        ctx,
        cfg,
        dispatcherOptions: {
            deliver: async (reply) => {
                const body = reply.text?.trim();
                if (!body)
                    return;
                await stopTyping();
                await agent.sendText({ conversationId }, body, reply.replyToId ? { replyToId: reply.replyToId } : {});
            },
            onError: (err) => {
                log?.error?.(`nmbr: reply failed: ${String(err)}`);
            },
            typingCallbacks: {
                onReplyStart: async () => {
                    typing = true;
                    await agent.setTyping(conversationId, true).catch(() => { });
                },
                onIdle: () => { void stopTyping(); },
                onCleanup: () => { void stopTyping(); },
            },
        },
    });
}
async function sendPairingPrompt(params) {
    const { cfg, account, agent, conversationId, senderNmbr, log } = params;
    try {
        const ch = getNmbrRuntime().channel;
        const { code, created } = await ch.pairing.upsertPairingRequest({
            channel: CHANNEL_ID,
            accountId: account.accountId,
            id: senderNmbr,
            meta: { name: senderNmbr },
        });
        if (!created)
            return; // already prompted this sender
        const text = ch.pairing.buildPairingReply({ channel: CHANNEL_ID, idLine: `Your nmbr: ${senderNmbr}`, code });
        await agent.sendText({ conversationId }, text);
        log?.info?.(`nmbr: pairing code sent to ${senderNmbr}`);
    }
    catch (err) {
        log?.warn?.(`nmbr: pairing prompt failed for ${senderNmbr}: ${String(err)}`);
    }
}
//# sourceMappingURL=inbound.js.map