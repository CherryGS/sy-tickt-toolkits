import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Lookup, type Request } from "./lookup";
import { recognize } from "./sites";

const repo = recognize("https://github.com/a/b")!;
const other = recognize("https://github.com/a/c")!;
const video = recognize("https://bilibili.com/video/av1")!;
const signal = new AbortController().signal;
const request = vi.fn<Request>();
let lookup: Lookup;
function reply(status: number, headers: Record<string, string> = {}, body = '{"full_name":"a/b","private":false}') {
  return { status, headers: new Headers(headers), body, contentType: "application/json" };
}
beforeEach(() => {
  vi.useFakeTimers({ now: 1000000 });
  request.mockReset().mockResolvedValue(reply(200));
  lookup = new Lookup(request);
});
afterEach(() => vi.useRealTimers());

it("isolates successes per window and expires at ten minutes even after a cache hit", async () => {
  const result = await lookup.load(repo, signal);
  expect(result?.facts.title).toBe("a/b");
  expect(new Lookup(request).cached(repo)).toBeUndefined();
  vi.advanceTimersByTime(599999);
  expect(lookup.cached(repo)).toBe(result);
  vi.advanceTimersByTime(1);
  expect(lookup.cached(repo)).toBeUndefined();
  for (const failure of [reply(301), reply(403), reply(404), reply(500), reply(200, {}, "{"), reply(200, {}, "null")]) {
    request.mockResolvedValueOnce(failure);
    expect(await lookup.load(repo, signal)).toBeUndefined();
    expect(lookup.cached(repo)).toBeUndefined();
  }
  expect(await lookup.load(repo, signal)).toBeTruthy();
  lookup.close();
  expect(lookup.cached(repo)).toBeUndefined();
});

it("changes expiry from receipt and keeps service waits while reuse is off", async () => {
  lookup.setLifetime(1);
  const first = await lookup.load(repo, signal);
  vi.advanceTimersByTime(59999);
  expect(lookup.cached(repo)).toBe(first);
  lookup.setLifetime(1);
  vi.advanceTimersByTime(1);
  expect(lookup.cached(repo)).toBeUndefined();
  request.mockResolvedValueOnce(reply(200, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1080" }));
  await lookup.load(repo, signal);
  lookup.setLifetime(0);
  expect(lookup.cached(repo)).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
  expect(await lookup.load(repo, signal)).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(20000);
  expect((await lookup.load(repo, signal))?.facts.title).toBe("a/b");
  expect(lookup.cached(repo)).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

it("respects remaining quota, the last successful reset and service isolation", async () => {
  request.mockResolvedValueOnce(reply(200, { "x-ratelimit-remaining": "1", "x-ratelimit-reset": "1200" }))
    .mockResolvedValueOnce(reply(200, { "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "1100" }));
  await lookup.load(other, signal);
  expect(await lookup.load(repo, signal)).toBeTruthy();
  vi.advanceTimersByTime(99999);
  await lookup.load(other, signal);
  expect(request).toHaveBeenCalledTimes(2);
  expect(lookup.cached(repo)).toBeTruthy();
  await lookup.load(video, signal);
  await new Lookup(request).load(other, signal);
  vi.advanceTimersByTime(1);
  await lookup.load(other, signal);
  expect(request).toHaveBeenCalledTimes(5);
});

it.each([
  [403, { "Retry-After": "12", "X-RateLimit-Remaining": "9" }, 12],
  [403, { "X-RateLimit-Remaining": "4" }, 60],
  [429, { "Retry-After": "8", "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "1080" }, 80],
  [429, { "Retry-After": "92", "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "1080" }, 92],
  [429, { "Retry-After": new Date(1040000).toUTCString() }, 40],
  [429, {}, 60],
] as const)("waits on %i with %j for %i seconds", async (status, headers, seconds) => {
  request.mockResolvedValueOnce(reply(status, headers, "secondary rate limit"));
  await lookup.load(repo, signal);
  vi.advanceTimersByTime(seconds * 1000 - 1);
  await lookup.load(repo, signal);
  expect(request).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);
  expect(await lookup.load(repo, signal)).toBeTruthy();
});

it("never shortens an existing wait", async () => {
  request.mockResolvedValueOnce(reply(429, { "Retry-After": "180" })).mockResolvedValueOnce(reply(429));
  await Promise.all([lookup.load(repo, signal), lookup.load(other, signal)]);
  vi.advanceTimersByTime(60001);
  await lookup.load(other, signal);
  expect(request).toHaveBeenCalledTimes(2);
});

it("bounds a stalled host, retries and ignores a late delivery after disposal", async () => {
  request.mockImplementationOnce(() => new Promise(() => {}));
  const pending = lookup.load(repo, signal);
  await vi.advanceTimersByTimeAsync(8500);
  expect(await pending).toBeUndefined();
  expect(request.mock.calls[0]![2].aborted).toBe(true);
  expect(await lookup.load(repo, signal)).toBeTruthy();
  const late = lookup.load(repo, signal);
  lookup.close();
  expect(await late).toBeUndefined();
  expect(lookup.cached(repo)).toBeUndefined();
});
