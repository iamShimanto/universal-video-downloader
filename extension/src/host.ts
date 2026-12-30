import type { Link, SendResult } from "./types";

const HOST_NAME = "com.uvd.desktop";

interface Reply {
  id: number;
  running: boolean;
  ok?: boolean;
  duplicate?: boolean;
  error?: string;
}

type Request = { type: "status" } | { type: "launch" } | { type: "send"; link: Link };

/** The browser can't start the helper: it isn't installed, or was removed. */
class HostMissing extends Error {}

const browserName = () => {
  if ("brave" in navigator) return "Brave";
  return navigator.userAgent.includes("Edg/") ? "Microsoft Edge" : "Google Chrome";
};

/** A connection to the desktop app's helper program. */
export class Host {
  #port: chrome.runtime.Port | null = null;
  #waiting = new Map<number, PromiseWithResolvers<Reply>>();
  #lastId = 0;

  #connect(): chrome.runtime.Port {
    if (this.#port !== null) return this.#port;
    const port = chrome.runtime.connectNative(HOST_NAME);
    port.onMessage.addListener((reply: Reply) => {
      this.#waiting.get(reply.id)?.resolve(reply);
      this.#waiting.delete(reply.id);
    });
    port.onDisconnect.addListener(() => {
      const reason = chrome.runtime.lastError?.message ?? "";
      const error = /not found|forbidden/i.test(reason)
        ? new HostMissing(reason)
        : new Error("The app's browser bridge stopped. Try again.");
      for (const { reject } of this.#waiting.values()) reject(error);
      this.#waiting.clear();
      this.#port = null;
    });
    this.#port = port;
    return port;
  }

  #ask(request: Request): Promise<Reply> {
    const port = this.#connect();
    const id = ++this.#lastId;
    const answer = Promise.withResolvers<Reply>();
    this.#waiting.set(id, answer);
    port.postMessage({ ...request, id, browser: browserName() });
    return answer.promise;
  }

  async #status(type: "status" | "launch"): Promise<"connected" | "stopped" | "missing"> {
    try {
      return (await this.#ask({ type })).running ? "connected" : "stopped";
    } catch (error) {
      return error instanceof HostMissing ? "missing" : "stopped";
    }
  }

  status = () => this.#status("status");

  /** Starts the app and waits until it is ready. */
  launch = () => this.#status("launch");

  async send(link: Link): Promise<SendResult> {
    try {
      const reply = await this.#ask({ type: "send", link });
      if (reply.ok !== true) {
        return { status: "failed", error: reply.error ?? "The app didn't accept this link." };
      }
      if (!reply.running) return { status: "launched" };
      return { status: reply.duplicate === true ? "duplicate" : "sent" };
    } catch (error) {
      if (error instanceof HostMissing) return { status: "missing" };
      return { status: "failed", error: error instanceof Error ? error.message : String(error) };
    }
  }

  close() {
    this.#port?.disconnect();
    this.#port = null;
  }
}
