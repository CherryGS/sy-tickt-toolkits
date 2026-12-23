import { endpoint, verify, type Candidate, type Facts } from "./sites";

export type Reply = { status: number; headers: Headers; contentType: string; body: string };
export type Request = (url: string, encoding: "text" | "base64", signal: AbortSignal) => Promise<Reply>;
type Service = Candidate["site"] | "cover";

function deadline(service: Service, { status, headers, body }: Reply, now: number) {
  const retry = headers.get("retry-after");
  const github = service === "github";
  const exhausted = github && headers.get("x-ratelimit-remaining") === "0";
  const limited = status === 429 || (status === 403 && (retry !== null ||
    (github && /rate limit|abuse detection/i.test(body))));
  let until = 0;
  if (exhausted) {
    const reset = headers.get("x-ratelimit-reset");
    if (reset && /^\d+$/.test(reset)) until = Number(reset) * 1000;
  }
  if (limited && retry) {
    const delay = /^\d+$/.test(retry) ? now + Number(retry) * 1000 :
      retry.endsWith("GMT") ? Date.parse(retry) : NaN;
    if (Number.isFinite(delay)) until = Math.max(until, delay);
  }
  if (Number.isFinite(until) && until > now) return until;
  return github && (limited || exhausted) ? now + 60_000 : 0;
}

type Entry = { facts: Facts; image?: string };
type Cached = Entry & { expires: number; timer: ReturnType<typeof setTimeout> };

export class Lookup {
  private cache = new Map<string, Cached>();
  private waits = new Map<Service, number>();
  private closed = false;

  constructor(private request: Request, private ttl = 10) {}

  private clearCache() {
    for (const entry of this.cache.values()) clearTimeout(entry.timer);
    this.cache.clear();
  }

  setLifetime(minutes: number) {
    if (minutes === this.ttl) return;
    this.ttl = minutes;
    // A new cache policy cannot waive a service's existing retry deadline.
    this.clearCache();
  }

  close() {
    this.closed = true;
    this.clearCache();
    this.waits.clear();
  }

  private async get(service: Service, url: string, lifetime: AbortSignal) {
    if (this.closed || lifetime.aborted || (this.waits.get(service) ?? 0) > Date.now()) return;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const timer = setTimeout(cancel, 8500);
    lifetime.addEventListener("abort", cancel);
    try {
      // A host call may not settle when aborted.
      const reply = await Promise.race([
        this.request(url, service === "cover" ? "base64" : "text", controller.signal),
        new Promise<undefined>(resolve => controller.signal.addEventListener("abort", () => resolve(undefined))),
      ]);
      if (!reply || this.closed || controller.signal.aborted) return;
      const until = deadline(service, reply, Date.now());
      if (until > (this.waits.get(service) ?? 0)) this.waits.set(service, until);
      if (reply.status === 200) return reply;
    } catch {
      // Transport and host failures are retryable on the next dwell.
    } finally {
      clearTimeout(timer);
      lifetime.removeEventListener("abort", cancel);
    }
  }

  cached(target: Candidate) {
    const entry = this.cache.get(endpoint(target));
    if (entry && entry.expires > Date.now()) return entry;
  }

  async load(target: Candidate, signal: AbortSignal) {
    const url = endpoint(target);
    const reply = await this.get(target.site, url, signal);
    if (!reply || signal.aborted || this.closed) return;
    let data: unknown;
    try {
      data = JSON.parse(reply.body);
    } catch {
      return;
    }
    const facts = verify(target, data);
    if (!facts) return;
    if (!this.ttl) return { facts };
    const reuse = this.ttl * 60_000;
    clearTimeout(this.cache.get(url)?.timer);
    const timer = setTimeout(() => this.cache.delete(url), reuse);
    const entry: Cached = { facts, expires: Date.now() + reuse, timer };
    this.cache.set(url, entry);
    return entry;
  }

  async cover(entry: Entry, signal: AbortSignal) {
    const url = entry.facts.site === "bilibili" && entry.facts.cover;
    if (!url || entry.image) return entry.image;
    const reply = await this.get("cover", url, signal);
    if (!reply || signal.aborted || this.closed) return;
    const type = reply.contentType.split(";")[0]!.toLowerCase();
    if (!/^image\/(?:jpeg|png|webp)$/.test(type) || !/^[a-z0-9+/]+=*$/i.test(reply.body)) return;
    entry.image = "data:" + type + ";base64," + reply.body;
    return entry.image;
  }
}
