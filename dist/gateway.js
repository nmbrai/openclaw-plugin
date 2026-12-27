// gateway.startAccount: the long-lived loop. Long-polls the Agent API and
// feeds each inbound message to OpenClaw; returns when the gateway aborts.
import { NmbrApiError } from "@nmbrai/sdk";
import { agentFor } from "./clients.js";
import { handleCallEvent } from "./calls.js";
import { handleInboundEvent } from "./inbound.js";
import { handleRingEnded } from "./ring.js";
export async function startNmbrAccount(ctx) {
    const { account, cfg, abortSignal, log } = ctx;
    if (!account.token) {
        ctx.setStatus({ ...ctx.getStatus(), accountId: account.accountId, configured: false, running: false, lastError: "no agent token" });
        log?.warn?.("nmbr: not configured — run `openclaw channels login --channel nmbr`");
        return;
    }
    const agent = agentFor(account);
    let me;
    try {
        me = await agent.me();
    }
    catch (err) {
        ctx.setStatus({ ...ctx.getStatus(), accountId: account.accountId, configured: true, running: false, connected: false, lastError: String(err) });
        log?.error?.(`nmbr: cannot reach the Agent API: ${String(err)}`);
        return;
    }
    ctx.setStatus({ ...ctx.getStatus(), accountId: account.accountId, configured: true, running: true, connected: true, lastConnectedAt: Date.now(), lastError: null });
    log?.info?.(`nmbr: connected as ${me.displayName ?? "agent"} (${me.nmbr}); waiting for messages`);
    try {
        for await (const event of agent.updates({
            signal: abortSignal,
            onError: (err, retryInMs) => {
                ctx.setStatus({ ...ctx.getStatus(), connected: false, lastError: String(err) });
                log?.warn?.(`nmbr: long-poll error, retrying in ${Math.round(retryInMs / 1000)} s: ${String(err)}`);
            },
        })) {
            if (!ctx.getStatus().connected)
                ctx.setStatus({ ...ctx.getStatus(), connected: true, lastError: null });
            if (event.type === "message.received" || event.type === "message.transcript" || event.type === "chat.message" || event.type === "chat.transcript") {
                handleInboundEvent({ cfg, account, agent, agentNmbr: me.nmbr, event, log }).catch((err) => {
                    log?.error?.(`nmbr: inbound handling failed: ${String(err)}`);
                });
            }
            else if (event.type === "call.incoming" || event.type === "call.said" || event.type === "call.over" || (event.type === "call.ended" && event.payload?.listened === true)) {
                // A call its person placed, or one it listens to (calls.ts). Any other `call.ended` is not this plugin's.
                handleCallEvent({ cfg, account, agent, agentNmbr: me.nmbr, event, log }).catch((err) => {
                    log?.error?.(`nmbr: a call's event was not handled: ${String(err)}`);
                });
            }
            else if (event.type === "ring.ended") {
                try {
                    handleRingEnded({ cfg, account, event, log });
                }
                catch (err) {
                    log?.error?.(`nmbr: a ring's end was not told to the agent: ${String(err)}`);
                }
            }
            else if (event.type === "contact.added") {
                const user = event.payload.user;
                log?.info?.(`nmbr: ${user?.nmbr ?? "someone"} added the agent as a contact`);
            }
        }
    }
    catch (err) {
        if (abortSignal.aborted)
            return;
        const fatal = err instanceof NmbrApiError ? `${err.code}: ${err.message}` : String(err);
        ctx.setStatus({ ...ctx.getStatus(), running: false, connected: false, lastError: fatal });
        log?.error?.(`nmbr: stopped — ${fatal}`);
    }
    finally {
        ctx.setStatus({ ...ctx.getStatus(), running: false, connected: false });
    }
}
//# sourceMappingURL=gateway.js.map