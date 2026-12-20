const reserved = new Set((
  "account apps auth codespaces collections copilot customer-stories enterprise enterprises events " +
  "explore features invitations issues join login logout marketplace new notifications organizations " +
  "orgs pricing pulls search security sessions settings signup sponsors stars topics trending users"
).split(" "));

type Video = { site: "bilibili"; kind: "aid" | "bvid"; id: string; part: number | undefined };
export type Candidate = Video | { site: "github"; id: string };

// Inspect the literal authority and path before URL normalization can
// collapse dot segments, decode hosts or turn backslashes into slashes.
export function recognize(address: string): Candidate | undefined {
  const match = /^(https?):\/\/([a-z0-9.-]+)(?::(\d+))?(\/[^?#]*)(?:\?([^#]*))?(?:#.*)?$/i.exec(address);
  if (!match || /\p{Cc}/u.test(address)) return;
  const [, scheme, host, port, path, query] = match;
  if (port && Number(port) !== (scheme!.toLowerCase() === "https" ? 443 : 80)) return;
  if (host!.toLowerCase() === "github.com") {
    const repo = /^([a-z0-9]+(?:-+[a-z0-9]+)*)\/([a-z0-9_.-]+)\/?$/i.exec(path!.slice(1));
    if (!repo || reserved.has(repo[1]!.toLowerCase()) || /^(?:\.|\.\.)$|\.git$/i.test(repo[2]!)) return;
    return { site: "github", id: (repo[1] + "/" + repo[2]).toLowerCase() };
  }
  if (!/^(?:(?:www|m)\.)?bilibili\.com$/i.test(host!)) return;
  const video = /^\/video\/(?:(BV[a-zA-Z0-9]{10})|av0*([1-9]\d*))\/?$/.exec(path!);
  if (!video) return;
  const parts = new URLSearchParams(query).getAll("p");
  const part = parts.length === 0 ? undefined :
    parts.length === 1 && /^\d+$/.test(parts[0]!) ? Number(parts[0]) : 0;
  return { site: "bilibili", kind: video[1] ? "bvid" : "aid", id: video[1] ?? video[2]!, part };
}

export function endpoint(target: Candidate) {
  return target.site === "github" ? "https://api.github.com/repos/" + target.id :
    "https://api.bilibili.com/x/web-interface/view?" + target.kind + "=" + target.id;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && !!value && !Array.isArray(value);
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function archive(value: unknown) {
  if (typeof value !== "string") return;
  const path = /^https?:\/\/(i[0-2]\.hdslb\.com\/bfs\/archive\/[a-f0-9]+\.(?:jpg|jpeg|png|webp))$/i.exec(value);
  return path ? "https://" + path[1] : undefined;
}

type Part = { name: string | undefined; duration: number | undefined };
export type Facts = {
  title: string;
  description: string | undefined;
} & ({
  site: "github";
  language: string | undefined;
  stars: number | undefined;
} | {
  site: "bilibili";
  uploader: string | undefined;
  duration: number | undefined;
  cover: string | undefined;
  total: number | undefined;
  parts: Map<number, Part | null>;
});

export function verify(target: Candidate, response: unknown): Facts | undefined {
  if (!record(response)) return;
  if (target.site === "github") {
    const title = text(response.full_name);
    if (response.private !== false || (response.visibility !== undefined && response.visibility !== "public") ||
        !title || !/^[a-z0-9_./-]+$/i.test(title) || title.toLowerCase() !== target.id) return;
    return { site: target.site, title, description: text(response.description),
      language: text(response.language), stars: count(response.stargazers_count) };
  }
  const data = response.data;
  if (response.code !== 0 || !record(data)) return;
  const title = text(data.title);
  const identity = target.kind === "aid" ? count(data.aid)?.toString() : data.bvid;
  if (!title || identity !== target.id) return;
  const parts = new Map<number, Part | null>();
  if (Array.isArray(data.pages)) {
    for (const page of data.pages) {
      if (!record(page)) continue;
      const number = count(page.page);
      if (number) parts.set(number, parts.has(number) ? null :
        { name: text(page.part), duration: count(page.duration) });
    }
  }
  return { site: target.site, title, description: text(data.desc), duration: count(data.duration),
    uploader: record(data.owner) ? text(data.owner.name) : undefined,
    cover: archive(data.pic), total: count(data.videos) || undefined, parts };
}

export function selectedPart(facts: Extract<Facts, {site: "bilibili"}>, number: number | undefined) {
  if (number === undefined) return;
  if (!number || (facts.total && number > facts.total)) return null;
  if (number === 1 && (facts.total === 1 || (!facts.total && facts.parts.size === 1 && facts.parts.has(1)))) return;
  const part = facts.parts.get(number);
  return part && (part.name || part.duration !== undefined) ? part : null;
}
