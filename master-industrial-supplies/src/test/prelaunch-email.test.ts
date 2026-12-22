// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  renderPrelaunchEmail,
  sendPrelaunchEmail,
  type PrelaunchClaimResult,
  type PrelaunchEmailPayload,
} from "../../supabase/functions/_shared/prelaunch-email.ts";
import type {
  EmailSender,
  OutgoingEmail,
  SendResult,
} from "../../supabase/functions/_shared/order-email.ts";
import { handlePrelaunchEmail } from "../../supabase/functions/_shared/prelaunch-handler.ts";
import type {
  DbClient,
  HandlerEnv,
} from "../../supabase/functions/_shared/handler.ts";

// TEST ONLY fixtures; nothing here talks to Supabase or Resend.

const SIGNUP_ID = "44444444-4444-4444-8444-444444444444";
const TOKEN = "cd".repeat(32);

const payload = (
  overrides: Partial<PrelaunchEmailPayload> = {},
): PrelaunchEmailPayload => ({
  signup_id: SIGNUP_ID,
  recipient: "delivered@resend.dev",
  locale: "en",
  name: "Test <Buyer>",
  unsubscribe_token: TOKEN,
  attempt: 1,
  ...overrides,
});

function fakeOutbox(base: Partial<PrelaunchEmailPayload> = {}) {
  const job = { status: "pending" };
  const claim = vi.fn(async (): Promise<PrelaunchClaimResult> => {
    if (job.status === "sent") return { state: "already_sent" };
    if (job.status === "sending") return { state: "in_progress" };
    job.status = "sending";
    return { state: "claimed", email: payload(base) };
  });
  const complete = vi.fn(async (_id: string, result: SendResult) => {
    job.status = result.ok ? "sent" : "failed";
  });
  return { job, claim, complete };
}

describe("pre-launch thank-you email", () => {
  it("renders an escaped English email with the unsubscribe link", () => {
    const email = renderPrelaunchEmail(payload(), {
      siteUrl: "https://masteris.ly/",
    });
    expect(email.subject).toContain("on the list");
    expect(email.html).toContain("Hello Test &lt;Buyer&gt;,");
    expect(email.html).not.toContain("<Buyer>");
    expect(email.html).toContain(
      `https://masteris.ly/unsubscribe?token=${TOKEN}`,
    );
    expect(email.text).toContain(
      `Unsubscribe: https://masteris.ly/unsubscribe?token=${TOKEN}`,
    );
    expect(email.html).toContain('dir="ltr"');
  });

  it("renders Arabic right-to-left", () => {
    const email = renderPrelaunchEmail(payload({ locale: "ar", name: null }));
    expect(email.subject).toContain("تم تسجيلك");
    expect(email.html).toContain('dir="rtl"');
    expect(email.text.startsWith("مرحباً،")).toBe(true);
  });

  it("sends once with an idempotency key and one-click unsubscribe headers", async () => {
    const outbox = fakeOutbox();
    const sender = vi.fn<EmailSender>(async () => ({ ok: true, id: "re_1" }));
    const deps = {
      claim: outbox.claim,
      complete: outbox.complete,
      sender,
      from: "MIS <orders@masteris.ly>",
      replyTo: "contact@masteris.ly",
      unsubscribeEndpoint:
        "https://project.supabase.co/functions/v1/marketing-unsubscribe",
    };
    expect((await sendPrelaunchEmail(SIGNUP_ID, deps)).status).toBe("sent");
    const sent = sender.mock.calls[0]![0] as OutgoingEmail;
    expect(sent.to).toBe("delivered@resend.dev");
    expect(sent.replyTo).toBe("contact@masteris.ly");
    expect(sent.idempotencyKey).toBe(`prelaunch-thanks/${SIGNUP_ID}`);
    expect(sent.headers?.["List-Unsubscribe"]).toContain(
      `marketing-unsubscribe?token=${TOKEN}`,
    );
    expect(sent.headers?.["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click",
    );
    expect((await sendPrelaunchEmail(SIGNUP_ID, deps)).status).toBe(
      "already_sent",
    );
    expect(sender).toHaveBeenCalledTimes(1);
  });

  it("claims nothing when email is not configured", async () => {
    const outbox = fakeOutbox();
    const result = await sendPrelaunchEmail(SIGNUP_ID, {
      claim: outbox.claim,
      complete: outbox.complete,
      sender: null,
      from: undefined,
    });
    expect(result.status).toBe("not_configured");
    expect(outbox.claim).not.toHaveBeenCalled();
  });

  it("never sends without a valid unsubscribe token", async () => {
    const outbox = fakeOutbox({ unsubscribe_token: "bad" });
    const sender = vi.fn<EmailSender>(async () => ({ ok: true, id: "re_2" }));
    const result = await sendPrelaunchEmail(SIGNUP_ID, {
      claim: outbox.claim,
      complete: outbox.complete,
      sender,
      from: "MIS <orders@masteris.ly>",
    });
    expect(result.status).toBe("failed");
    expect(sender).not.toHaveBeenCalled();
    expect(outbox.job.status).toBe("failed");
  });

  it("records a Resend failure", async () => {
    const outbox = fakeOutbox();
    const result = await sendPrelaunchEmail(SIGNUP_ID, {
      claim: outbox.claim,
      complete: outbox.complete,
      sender: async () => ({ ok: false, error: "resend 500" }),
      from: "MIS <orders@masteris.ly>",
    });
    expect(result.status).toBe("failed");
    expect(outbox.complete).toHaveBeenCalledWith(SIGNUP_ID, {
      ok: false,
      error: "resend 500",
    });
  });
});

describe("prelaunch-email handler", () => {
  function env(state: PrelaunchClaimResult["state"] = "claimed") {
    const calls: Array<[string | null, string, Record<string, unknown>]> = [];
    const client = (authorization: string | null): DbClient => ({
      rpc: async (fn, args) => {
        calls.push([authorization, fn, args]);
        if (fn === "claim_prelaunch_email")
          return {
            data: state === "claimed" ? { state, email: payload() } : { state },
            error: null,
          };
        return { data: null, error: null };
      },
      from: () => {
        throw new Error("not used");
      },
    });
    const sender = vi.fn<EmailSender>(async () => ({ ok: true, id: "re_3" }));
    const handlerEnv: HandlerEnv = {
      get: (name) =>
        ({
          ORDER_EMAIL_FROM: "MIS <orders@masteris.ly>",
          SUPABASE_URL: "https://project.supabase.co",
        })[name],
      client,
      sender,
    };
    return { calls, sender, handlerEnv };
  }
  const post = (body: unknown, method = "POST") =>
    new Request("https://x/functions/v1/prelaunch-email", {
      method,
      ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
      headers: { "Content-Type": "application/json" },
    });

  it("answers the CORS preflight", async () => {
    const res = await handlePrelaunchEmail(
      post(null, "OPTIONS"),
      env().handlerEnv,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("rejects other methods and malformed ids", async () => {
    const e = env();
    expect(
      (await handlePrelaunchEmail(post(null, "GET"), e.handlerEnv)).status,
    ).toBe(405);
    expect(
      (await handlePrelaunchEmail(post({ signup_id: "x" }), e.handlerEnv))
        .status,
    ).toBe(400);
    expect(e.calls).toHaveLength(0);
  });

  it("claims and completes with service_role, then sends", async () => {
    const e = env();
    const res = await handlePrelaunchEmail(
      post({ signup_id: SIGNUP_ID }),
      e.handlerEnv,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "sent" });
    expect(e.calls.map(([auth, fn]) => [auth, fn])).toEqual([
      [null, "claim_prelaunch_email"],
      [null, "complete_prelaunch_email"],
    ]);
    expect(e.sender).toHaveBeenCalledTimes(1);
  });

  it("reports an unknown sign-up without sending", async () => {
    const e = env("not_found");
    const res = await handlePrelaunchEmail(
      post({ signup_id: SIGNUP_ID }),
      e.handlerEnv,
    );
    expect(res.status).toBe(404);
    expect(e.sender).not.toHaveBeenCalled();
  });
});
