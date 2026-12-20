import { expect, it } from "vitest";
import { endpoint, recognize, selectedPart, verify } from "./sites";

const github = recognize("HTTPS://GitHub.com:443/SiYuan-Note/SiYuan/?utm_source=private#x")!;
const video = recognize("http://m.bilibili.com:80/video/BV1GJ411x7h7/?p=2&share=x")!;
const av = recognize("https://bilibili.com/video/av00080433022")!;

it("constructs HTTPS endpoints from literal identifiers only", () => {
  expect(endpoint(github)).toBe("https://api.github.com/repos/siyuan-note/siyuan");
  expect(endpoint(video)).toBe("https://api.bilibili.com/x/web-interface/view?bvid=BV1GJ411x7h7");
  expect(endpoint(av)).toBe("https://api.bilibili.com/x/web-interface/view?aid=80433022");
  expect(recognize("https://github.com/abc-4/.github_1-x/")).toBeTruthy();
});

it("rejects credentials, normalized or ambiguous paths, reserved routes, and unrelated pages", () => {
  for (const address of [
    "//github.com/a/b", "https://@github.com/a/b", "https://a:b@github.com/a/b", "https://github.com:80/a/b",
    "https://github.com./a/b", "https://git%68ub.com/a/b", "https://github.com\\a/b", "https://b23.tv/123",
    "https://bilibili.com/video/av0", "https://www.bilibili.com/video/bv1GJ411x7h7",
    "https://x.bilibili.com/video/av1", "https://www.bilibili.com/video/av1/a",
    ...["a/b.GiT", "a/b/issues", "a/b/pulls", "a/b/blob/x", "a//b", "a/b//", "a/x/../b", "a/.",
      "a/..", "_a/b", "-a/b", "a-/b", "a/b%20c", "a/%62", "a/b\n", "MARKETPLACE/a", "Collections/x",
      "users/abc", "copilot/chat", "customer-stories/a"].map(path => "https://github.com/" + path),
  ]) expect(recognize(address), address).toBeUndefined();
});

it("requires a public matching qualified name and preserves spelling and zero stars", () => {
  const repo = { full_name: "SiYuan-Note/SiYuan", private: false, stargazers_count: 0, language: null };
  expect(verify(github, repo)).toMatchObject({ title: repo.full_name, stars: 0, language: undefined });
  for (const change of [{ private: true }, { private: undefined }, { visibility: "internal" },
    { full_name: "Other/SiYuan" }, { full_name: "siyuan-note/siyuan2" }]) {
    expect(verify(github, { ...repo, ...change })).toBeUndefined();
  }
});

it("verifies each video identity and independently projects requested pages", () => {
  const data = { bvid: video.id, aid: 80433022, title: "作品", desc: "-", duration: 32, videos: 3,
    pic: "http://i1.hdslb.com/bfs/archive/5242750857121e05146d5d5b13a47a2a6dd36e98.jpg",
    pages: [null, { page: 2, part: "第二段", duration: 8 }, { page: 1, duration: 24 }] };
  const facts = verify(video, { code: 0, data });
  if (facts?.site !== "bilibili") throw new Error("Expected video");
  expect(facts).toMatchObject({ description: "-", duration: 32, cover: data.pic.replace("http:", "https:") });
  expect(verify(av, { code: 0, data })).toEqual(facts);
  expect(verify(av, { code: 0, data: { ...data, aid: 42 } })).toBeUndefined();
  expect(verify(video, { code: 1, data })).toBeUndefined();
  for (const change of [{ title: " " }, { bvid: video.id.toLowerCase() }]) {
    expect(verify(video, { code: 0, data: { ...data, ...change } })).toBeUndefined();
  }
  const select = (query: string) => {
    const candidate = recognize("https://www.bilibili.com/video/av80433022?" + query);
    if (candidate?.site === "bilibili") return selectedPart(facts, candidate.part);
  };
  expect(select("p=02")).toEqual({ name: "第二段", duration: 8 });
  expect(select("p=1")).toEqual({ duration: 24 });
  expect(select("")).toBeUndefined();
  expect(selectedPart({ ...facts, total: 1 }, 1)).toBeUndefined();
  for (const query of ["p=0", "p", "p=-1", "p=2.0", "p=1&%70=2", "p=3", "p=4"]) {
    expect(select(query)).toBeNull();
  }
});

it("keeps verified partial facts without forwarding arbitrary covers", () => {
  for (const pic of ["https://i0.hdslb.com/bfs/archive/1.jpg?x", "https://i1.hdslb.com/bfs/archive/../1.jpg",
    "https://i1.hdslb.com/bfs/archive/1.svg", "https://i1.hdslb.com.example/bfs/archive/1.jpg", 1]) {
    expect(verify(av, { code: 0, data: { aid: 80433022, title: "ok", pic, duration: -1, desc: [] } }))
      .toMatchObject({ title: "ok", cover: undefined, duration: undefined, description: undefined });
  }
});
