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

import { GroupLines, NmbrApiError, RoomTurns, aboutChat, chatLineText, chatManners, chatMaySpeak, chatName, isChatSilence, isGroup, isHeldForPerson, isRoom, roomLineUse } from "@nmbrai/sdk";
import type { NmbrAgent, AgentEvent, AgentMessage, AgentUser, ChatMessageEvent, ChatTranscriptEvent } from "@nmbrai/sdk";
import type { OpenClawConfig } from "openclaw/plugin-sdk/channel-core";
import { getNmbrRuntime } from "./runtime.js";
import { CHANNEL_ID, normalizeNmbr, type ResolvedNmbrAccount } from "./config.js";

type Log = { info?: (msg: string) => void; warn?: (msg: string) => void; error?: (msg: string) => void };

export type MessageReceivedPayload = { conversationId: string; from: AgentUser; message: AgentMessage };
export type MessageTranscriptPayload = { conversationId: string; messageId: string; from: AgentUser; transcript: string | null };

/** How long a voice note waits for its transcript before being dispatched without one. */
export const TRANSCRIPT_WAIT_MS = 45_000;
const heldVoiceNotes = new Map<string, { event: AgentEvent; timer: ReturnType<typeof setTimeout> }>();
/** The same for a voice note in a chat between the agent's person and somebody else (`chat.message`, then `chat.transcript`). */
const heldChatVoiceNotes = new Map<string, { payload: PersonChatLine; timer: ReturnType<typeof setTimeout> }>();
/** Test helper. */
export function heldVoiceNoteCount(): number { return heldVoiceNotes.size + heldChatVoiceNotes.size; }

export function isVoiceNoteWithoutTranscript(m: AgentMessage | null | undefined): boolean {
  return !!m && m.type === "voice" && !m.transcript;
}

/** Routes `message.received` (holding transcript-less voice notes), `message.transcript`, and the two events of a person's chat. */
export async function handleInboundEvent(params: Parameters<typeof handleMessageReceived>[0]): Promise<void> {
  const { event, log } = params;
  if (event.type === "chat.message") {
    const p = event.payload as unknown as ChatMessageEvent["payload"];
    if (p.deleted || !p.message) return; // deleted for everyone before it was read: nothing to say
    if (p.message.type === "voice" && !p.message.transcript) {
      // Its words follow as chat.transcript: one turn with them, as for a note sent to the agent.
      const id = p.message.id;
      if (heldChatVoiceNotes.has(id)) return;
      const timer = setTimeout(() => {
        heldChatVoiceNotes.delete(id);
        handlePersonChatLine(params, p as PersonChatLine).catch((err) => log?.error?.(`nmbr: a line of a person's chat failed: ${String(err)}`));
      }, TRANSCRIPT_WAIT_MS);
      timer.unref?.();
      heldChatVoiceNotes.set(id, { payload: p as PersonChatLine, timer });
      return;
    }
    return handlePersonChatLine(params, p as PersonChatLine);
  }
  if (event.type === "chat.transcript") {
    const t = event.payload as unknown as ChatTranscriptEvent["payload"];
    const held = heldChatVoiceNotes.get(t.messageId);
    if (held) { clearTimeout(held.timer); heldChatVoiceNotes.delete(t.messageId); }
    if (t.deleted || (!held && !t.transcript)) return;
    const base: PersonChatLine = held?.payload ?? { conversationId: t.conversationId, chat: t.chat, from: t.from, message: { id: t.messageId, type: "voice", content: null, createdAt: event.ts } };
    // In a room, whom a voice note is said to is known once its words are.
    return handlePersonChatLine(params, { ...base, chat: t.chat, toYou: t.toYou ?? base.toYou, message: { ...base.message, transcript: t.transcript ?? undefined } });
  }
  if (event.type === "message.received") {
    const p = event.payload as unknown as MessageReceivedPayload;
    if (!isVoiceNoteWithoutTranscript(p.message)) return handleMessageReceived(params);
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
    const t = event.payload as unknown as MessageTranscriptPayload;
    const held = heldVoiceNotes.get(t.messageId);
    if (held) { clearTimeout(held.timer); heldVoiceNotes.delete(t.messageId); }
    if (!held && !t.transcript) return; // masked, and nothing waiting: nothing to say
    const base: MessageReceivedPayload = held
      ? (held.event.payload as unknown as MessageReceivedPayload)
      : { conversationId: t.conversationId, from: t.from, message: { id: t.messageId, type: "voice", content: "", createdAt: event.ts } as unknown as AgentMessage };
    const merged: AgentEvent = { ...(held?.event ?? event), type: "message.received", payload: { ...base, message: { ...base.message, transcript: t.transcript ?? undefined } } as unknown as AgentEvent["payload"] };
    return handleMessageReceived({ ...params, event: merged });
  }
}

/** Text the agent should see for a message: content plus a tag for non-text types. */
export function describeMessage(m: AgentMessage): string {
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
export function isSenderAllowed(account: ResolvedNmbrAccount, senderNmbr: string): boolean {
  if (account.dmPolicy === "open") return true;
  return account.allowFrom.includes(senderNmbr);
}

export async function handleMessageReceived(params: {
  cfg: OpenClawConfig;
  account: ResolvedNmbrAccount;
  agent: NmbrAgent;
  agentNmbr: string;
  event: AgentEvent;
  log?: Log;
}): Promise<void> {
  const { cfg, account, agent, agentNmbr, event, log } = params;
  const payload = event.payload as unknown as MessageReceivedPayload;
  const senderNmbr = normalizeNmbr(payload.from?.nmbr);
  if (!senderNmbr || !payload.message) return;
  const conversationId = payload.conversationId;

  if (!isSenderAllowed(account, senderNmbr)) {
    if (account.dmPolicy === "pairing") {
      await sendPairingPrompt({ cfg, account, agent, conversationId, senderNmbr, log });
    } else {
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
    if (!typing) return;
    typing = false;
    await agent.setTyping(conversationId, false).catch(() => {});
  };

  await ch.reply.dispatchReplyWithBufferedBlockDispatcher({
    ctx,
    cfg,
    dispatcherOptions: {
      deliver: async (reply) => {
        const body = reply.text?.trim();
        if (!body) return;
        await stopTyping();
        try {
          await agent.sendText({ conversationId }, body, reply.replyToId ? { replyToId: reply.replyToId } : {});
        } catch (err) {
          // nmbr is asking the agent's person before this is said (it looked like something from another chat): not a failure.
          if (!isHeldForPerson(err)) throw err;
          log?.info?.("nmbr: an answer waits for its person's word");
        }
      },
      onError: (err) => {
        log?.error?.(`nmbr: reply failed: ${String(err)}`);
      },
      typingCallbacks: {
        onReplyStart: async () => {
          typing = true;
          await agent.setTyping(conversationId, true).catch(() => {});
        },
        onIdle: () => { void stopTyping(); },
        onCleanup: () => { void stopTyping(); },
      },
    },
  });
}

// ---- A person's chats (nmbr Mesh step 2) -----------------------------------
//
// A person can turn their own agent on in a chat they have with somebody
// else. Its lines arrive as `chat.message`, never `message.received`: they
// were not written to the agent. OpenClaw gets a conversation of its own for
// each such chat (a group, by the chat's id), so it is never mixed with the
// private chat. The agent is a guest there:
//  - nothing in the chat is a command (`CommandAuthorized: false`, and the
//    words are inside « » marks: OpenClaw strips "[…]" and "Name:" before it
//    looks for "/new"), and the manners go with every turn;
//  - only the turn's answer leaves: no typing, no tool notes, no pairing code;
//  - where it may speak, the answer is posted in the chat under its own name;
//    where it may only read, the answer goes to its person, in their own chat;
//  - "nothing to say" (NO_REPLY) is nothing sent.

//
// A person's room with their agents (nmbr Mesh step 4) arrives the same way,
// with `chat.kind: "room"`. To OpenClaw it is TWO conversations (the SDK's
// `RoomTurns`):
//  - one that holds only its person's own lines and the agent's own (a group,
//    by the room's id). A turn is in it only when the line that starts it is
//    its person's own (not a forward) AND nobody else has spoken in the room
//    since the agent's last turn there. Such a turn has the agent's own
//    tools, as its chat with its person does;
//  - one for everything else (a group, by the room's id and "-others"): a
//    turn that a line of another agent or of nmbr AI starts, and a turn of
//    its person's that comes after others have spoken. It has what a chat
//    between two people has (channel.ts).
// So a line of another agent or of nmbr AI never stands in a turn that has
// the agent's own tools. Which tools a turn has is decided by which
// conversation it is in, and that OpenClaw reads from the session key, never
// from what a line says.
// In both:
//  - only a line that is said to this agent (`toYou`) gets a turn; any other
//    line is kept and handed over with a next turn, so the agent knows what
//    is being talked about without answering everything that is said;
//  - nothing is a command, and the manners say whose word a line is.
//
// A group of several people and the agents some of them turned on (nmbr Mesh
// step 6) arrives the same way, with `chat.kind: "group"`. To OpenClaw it is
// ONE conversation (a group, by the chat's id), and it has what a chat
// between two people has (channel.ts): the lines of other people and of
// their agents stand in every turn of it, so no turn of a group has the
// agent's own tools, whoever speaks. Only a line that is said to this agent
// (`toYou`) gets a turn; the others are kept and handed over with a next one.

export type PersonChatLine = { conversationId: string; chat: ChatMessageEvent["payload"]["chat"]; from: ChatMessageEvent["payload"]["from"]; message: NonNullable<ChatMessageEvent["payload"]["message"]>; toYou?: boolean };

/** The second conversation a room is to OpenClaw: every turn in which somebody other than its person has a word. */
export const ROOM_OTHERS = "-others";
/** Which of a room's two conversations a turn is in, and what each has not been told yet. */
const roomTurns = new RoomTurns();
/** The lines of each group said since this agent's last turn there. */
const groupLines = new GroupLines();
/** The conversations that hold only a person's own lines in their room: a turn there has the agent's own tools. */
const itsPersonsRooms = new Set<string>();
/** Is this group a room as its person speaks in it? Asked by the tool policy (channel.ts). */
export function isItsPersonsRoom(groupId: string | null | undefined): boolean {
  return !!groupId && itsPersonsRooms.has(groupId);
}
/** Test helper. */
export function forgetRooms(): void { roomTurns.clear(); itsPersonsRooms.clear(); groupLines.clear(); }

/** How OpenClaw's own notices begin (a failed run, a rate limit): the runtime speaking, not the agent. */
const RUNTIME_NOTICE = /^\s*[\u26a0\u23f1\u23f3\u274c]/u;

export async function handlePersonChatLine(params: Parameters<typeof handleMessageReceived>[0], p: PersonChatLine): Promise<void> {
  const { cfg, account, agent, agentNmbr, log } = params;
  const person = normalizeNmbr(p.chat?.yourPerson?.nmbr);
  const line = chatLineText(p);
  if (!person || !line || p.from?.isYou) return;
  const conversationId = p.conversationId;
  const room = isRoom(p.chat);
  // The conversation this turn is in: the chat's own; in a room, one of its two (see above).
  let sessionId = conversationId;
  let text = line;
  let trusted = false;
  if (room) {
    // A line that is not said to this agent starts no turn: it is kept for a next one.
    const turn = roomTurns.take(conversationId, line, roomLineUse(p));
    if (!turn) return;
    trusted = turn.trusted;
    sessionId = trusted ? conversationId : `${conversationId}${ROOM_OTHERS}`;
    text = turn.text;
    if (trusted) itsPersonsRooms.add(conversationId);
  } else if (isGroup(p.chat)) {
    // A group of several people: a line that is not said to this agent starts no turn, and is kept for a next one.
    const turn = groupLines.take(conversationId, line, p.toYou === true);
    if (turn === null) return;
    text = turn;
  }
  const label = room ? `${chatName(p.chat.yourPerson)}'s room with their agents`
    : isGroup(p.chat) ? `${chatName({ displayName: p.chat.name ?? "a group" })} (a group on nmbr)`
    : `${chatName(p.chat.yourPerson)} and ${chatName(p.chat.with)}`;

  const ch = getNmbrRuntime().channel;
  const route = ch.routing.resolveAgentRoute({
    cfg,
    channel: CHANNEL_ID,
    accountId: account.accountId,
    peer: { kind: "group", id: sessionId },
  });
  const ctx = ch.reply.finalizeInboundContext({
    Body: text,
    BodyForAgent: text,
    RawBody: text,
    CommandBody: text,
    From: `nmbr:chat:${sessionId}`,
    To: `nmbr:${agentNmbr}`,
    SessionKey: route.sessionKey,
    AccountId: route.accountId,
    ChatType: "group",
    ConversationLabel: label,
    GroupSubject: label,
    GroupSystemPrompt: chatManners(p.chat),
    SenderName: chatName(p.from),
    SenderId: normalizeNmbr(p.from.nmbr) ?? undefined,
    MessageSid: p.message.id,
    Timestamp: Date.parse(String(p.message.createdAt)) || Date.now(),
    Provider: CHANNEL_ID,
    Surface: CHANNEL_ID,
    OriginatingChannel: CHANNEL_ID,
    // Anything OpenClaw sends "back to where this came from" outside the answer goes to the agent's person, not into the chat.
    OriginatingTo: `nmbr:${person}`,
    ChatId: conversationId,
    CommandAuthorized: false,
  });

  const tellPerson = (body: string) => agent.sendText({ to: person }, `${aboutChat(p.chat)}${body}`.slice(0, 10_000));
  let maySpeak = chatMaySpeak(p.chat);
  await ch.reply.dispatchReplyWithBufferedBlockDispatcher({
    ctx,
    cfg,
    replyOptions: { disableBlockStreaming: true }, // one answer, one message
    dispatcherOptions: {
      deliver: async (reply, info) => {
        const body = reply.text?.trim();
        if (!body || isChatSilence(body)) return;
        if (info?.kind === "tool") return; // what the agent does while it works is not for the chat
        if (maySpeak && !reply.isError && !RUNTIME_NOTICE.test(body)) {
          try {
            await agent.sendText({ conversationId }, body.slice(0, 10_000));
            // In a room, the agent's other conversation there knows what it said.
            if (room) roomTurns.said(conversationId, trusted, body);
            return;
          } catch (err) {
            // nmbr is asking its person before this is said (it looked like something from another chat): they have the card, nothing more to tell them.
            if (isHeldForPerson(err)) return;
            // Its person has since made the chat read only: what it had to say goes to them.
            if (!(err instanceof NmbrApiError && err.code === "read_only_chat")) throw err;
            maySpeak = false;
          }
        }
        await tellPerson(body);
      },
      onError: (err) => {
        log?.error?.(`nmbr: an answer in a person's chat failed: ${String(err)}`);
      },
    },
  });
}

async function sendPairingPrompt(params: {
  cfg: OpenClawConfig;
  account: ResolvedNmbrAccount;
  agent: NmbrAgent;
  conversationId: string;
  senderNmbr: string;
  log?: Log;
}): Promise<void> {
  const { cfg, account, agent, conversationId, senderNmbr, log } = params;
  try {
    const ch = getNmbrRuntime().channel;
    const { code, created } = await ch.pairing.upsertPairingRequest({
      channel: CHANNEL_ID,
      accountId: account.accountId,
      id: senderNmbr,
      meta: { name: senderNmbr },
    });
    if (!created) return; // already prompted this sender
    const text = ch.pairing.buildPairingReply({ channel: CHANNEL_ID, idLine: `Your nmbr: ${senderNmbr}`, code });
    await agent.sendText({ conversationId }, text);
    log?.info?.(`nmbr: pairing code sent to ${senderNmbr}`);
  } catch (err) {
    log?.warn?.(`nmbr: pairing prompt failed for ${senderNmbr}: ${String(err)}`);
  }
}
