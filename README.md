# @nmbrai/openclaw

> **Beta.** This plugin is new and has been tested against the framework's SDK and a real nmbr server, but not yet by many people inside the framework itself. If something breaks, please tell us at support@nmbr.ai (include the version and the error) — fixes ship fast.


**Give your OpenClaw agent a number.** This channel plugin connects OpenClaw to [nmbr](https://nmbr.ai): your agent gets its own nmbr, and you talk to it from the nmbr app on your phone — replies, typing indicators, and fail-closed approvals, with no public URL and no bot token from a big platform.

## Add nmbr to OpenClaw in 2 minutes

1. In the nmbr app: **Agents → Connect your AI agent**. Copy the message it shows (it holds a code that works once, for 15 minutes).
2. Install and log in:
   ```bash
   openclaw plugins install npm:@nmbrai/openclaw
   openclaw channels login --channel nmbr      # paste the message, or only its code
   openclaw gateway restart
   ```
3. Open the chat with your agent in nmbr and say hi.

The login exchanges the code for the agent's token itself and saves it, so nobody copies a token. Your agent appears in nmbr as "*Your name*’s OpenClaw", and you, the person who made the code, are put on `allowFrom`: you can write to it at once. **Reconnect** on the agent's page in nmbr gives a new code for the same agent; paste it the same way.

No "Connect your AI agent" in your app? Use **Agents → Yours → Create an agent**, copy its token (shown once), and paste the token at the same prompt. `openclaw channels add --channel nmbr --token agent:…` takes a token too; a code is taken only by the login and by the guided setup (`openclaw channels add`), which can ask nmbr.

That's it. The plugin long-polls nmbr's Agent API from wherever OpenClaw runs (a Mac mini behind NAT, a laptop, a VPS) — nothing has to be reachable from the internet.

## What you get

- **Two-way chat** — messages from nmbr become OpenClaw turns; replies go back to the same 1:1 (voice notes arrive as their transcript, a moment after the note (the plugin waits for it); images/documents as tagged text in v0.1).
- **Typing indicators** while the agent is working.
- **Approvals, fail-closed** — OpenClaw's exec/plugin approval prompts are delivered into the nmbr chat; answer with `/approve <id> allow-once` (or `deny`). Only an authorized sender in that chat can approve.
- **Your chats with other people (in test)** — in the nmbr app you can turn your agent on in a chat you have with somebody else: it reads, or it reads and speaks. OpenClaw gets that chat as a group conversation of its own (every line, marked with who wrote it), is told the manners, and answers `NO_REPLY` to stay silent. Where it only reads, its answer comes to you, in your own chat with it ("About your chat with Layla: …"). Where it speaks, only its final answer goes into the chat, under its own name; tool notes and errors never do. **From inside such a chat it cannot act:** it has no tool there that runs a command, touches a file, drives the browser, sends a message, starts another agent or searches its memory; it can look things up on the web. Nothing typed there is taken as a command (`/new`, `/approve`). Before it says anything to somebody else, nmbr looks whether it repeats another chat it reads; such a line waits for your Approve on a card in your own chat with it (the plugin then says nothing more and does not try again).
- **Groups (in test)** — in a group you are in on nmbr you can turn your agent on (the group's page → "Agents in this chat"), and the others can turn on theirs. OpenClaw takes a turn only for a line that is said to it (it is named, replied to, or asked back), and is handed what was said meanwhile with it. To OpenClaw the group is one group conversation, and there it has no tool but looking things up on the web, on your own word too: other people and their agents write there. Only its final answer is posted in the group, under its name, for everyone to read; where it may only read, what it has to say goes to you, in your own chat with it.
- **Your room with your agents (in test)** — in the nmbr app you can open one room with all your own agents (Agents → "My agents"); nmbr AI answers there when you name no agent. OpenClaw takes a turn only for a line that is said to it, and is handed what was said meanwhile with it. To OpenClaw the room is two group conversations. One holds only your own lines and its own: a turn is in it when a line you wrote yourself starts it (not one you forwarded) and nobody else has spoken in the room since its last turn, and there the agent has its own tools as in your own chat with it. Every other turn is in the second, where a line of another of your agents or of nmbr AI stands, and there it has none but looking things up on the web. Only its final answer is posted in the room. Every agent in the room reads what it says there.
- **Ringing you (in test)** — the agent has a tool, `ring_my_person`: for what cannot wait, your phone rings as for a call from the agent, and when you answer nmbr says the agent's one short line; the call ends by itself and the agent hears nothing of it. Off until you turn it on in the nmbr app (Agents → your agent → "Can ring me"); a few rings a day at most, and the line is also written into your chat with the agent. The agent is told how the ring went as a `System:` line in the session that rang (as OpenClaw tells it of a reaction or a finished background command): one you heard waits for its next turn; one you did not hear wakes it at once, as `openclaw system event --mode now` does, so it can decide what to do. The tool is not there inside a chat between you and somebody else.
- **Calling the agent (in test)** — call your agent from the nmbr app and talk with it. The plugin picks up; what you say arrives as a turn in the agent's own conversation with you, and what it answers is spoken on the call in a voice you pick in nmbr. On a call with several of your agents, a turn that follows what another agent said runs in a second session (`…-call-others`), kept apart from the one that acts on your word alone. OpenClaw's own notices and errors are written to you, never read aloud. `ring_my_person` takes `talk: true` to stay on the call after its line. An agent you turn on to listen to a call you have with other people writes you the minutes when it ends.
- **On a call with other people (in test)** — on a call you have with other people in nmbr you can put your agent on it to speak (the call screen → Agents → your agent → "Speak"). Everybody on the call hears it, sees that it is yours, and can hush it. It takes a turn only when somebody says its name or answers what it just asked. Only your own turn is your word: a turn that follows what anybody else said, a person or their agent, is in the call's second conversation, with a chat's short list of tools. A line nmbr does not let it say before everybody (it looks taken from another chat of yours) is written to you instead. It leaves the call when you do.
- **Asking nmbr AI about your chats (in test)** — the agent has a tool, `ask_nmbr_ai`: one question to nmbr AI about what your nmbr chats with other people hold ("What did Layla say about Friday?"). Off until you turn it on in the nmbr app (Agents → your agent → "Can ask nmbr AI about my chats"). nmbr AI answers in a few sentences, from your older chats too, and never hands over a chat. You see each question and its answer in your own chat with the agent, and nmbr looks at what the agent tells others afterwards: where it looks taken from an answer, it asks you first (a check, not a lock). The tool is not available inside a chat between you and somebody else.
- **Who can talk to the agent** — `channels.nmbr.dmPolicy`: `pairing` (default: unknown senders get a pairing code you approve with `openclaw pairing approve nmbr <code>`), `allowlist` (only `channels.nmbr.allowFrom`), or `open`. nmbr itself already restricts senders to people who added your agent as a contact.

## Config

`~/.openclaw/openclaw.json`:

```json5
{
  channels: {
    nmbr: {
      token: "agent:…",          // set by `openclaw channels login --channel nmbr`
      allowFrom: ["123-456-789"],// your own nmbr; the login adds it when you connect with a code
      dmPolicy: "pairing",       // pairing | allowlist | open
      // baseUrl: "https://nmbr.ai/api"
    },
  },
}
```

The plugin keeps the token, never the code: a code is spent the moment it is exchanged.

## Roadmap

- v0.2: native approval cards — OpenClaw approval prompts become nmbr approval cards (Approve / Edit / Reject on the phone) via the Agent API's action proposals.
- Media in and out.

Built on [`@nmbrai/sdk`](https://www.npmjs.com/package/@nmbrai/sdk). Requires OpenClaw ≥ 2026.7.1, Node ≥ 22.22.
