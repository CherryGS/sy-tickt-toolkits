// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import type * as SiYuan from "siyuan";
import { withBookmarks } from "../../tools/hover-outline";
import { attribute, decode, encode, label, plain } from "../../tools/page-bookmarks";
import { project } from "./data";

it("keeps names separate from an absent or unnamed bookmark and counts graphemes", () => {
  expect(decode(null)).toBeUndefined();
  expect(decode(encode("  "))).toBe("");
  expect(decode(encode(" n:<例子> & 😃 "))).toBe("n:<例子> & 😃");
  const twelve = "👩‍👩‍👧‍👦".repeat(12);
  expect(label("", twelve).title).toBe(twelve);
  expect(label("", twelve + "a").title).toBe(twelve + "…");
  expect(label("", "  a\nb\u200b ").title).toBe("a b");
  expect(label("", "").title).toBe("空白块");
  expect(plain({ content: " alt assets/x.png ", markdown: "![alt](assets/x.png)" }).trim()).toBe("alt");
  expect(plain({ content: " assets/x.png ", markdown: "![](assets/x.png)" })).toBe("图片");
  expect(plain({ content: "link https://example.com", markdown: "[link](https://example.com)" })).toBe("link");
});

it("uses physical order across truncated pages, nested marks, fresh attributes and a marked heading", async () => {
  const root = "20261211000000-aaaaaaa";
  const top = "20261211000000-bbbbbbb";
  const heading = "20261211000000-ccccccc";
  const item = "20261211000000-ddddddd";
  const para = "20261211000000-eeeeeee";
  const removed = "20261211000000-fffffff";
  const body = document.createElement("div");
  document.body.append(body);
  body.innerHTML = `<div data-node-id="${top}" data-type="NodeParagraph" ${attribute}="1"></div>`;
  const fetch = vi.fn(async (path: string, { id, stmt }: { id: string; stmt: string }) => {
    if (path.endsWith("/sql")) return stmt.includes(item)
      ? { code: 0, data: [{ id: para }, { id: removed }] }
      : { code: 0, data: [{ id: heading }, { id: item }], truncated: true };
    if (path.endsWith("/batchGetBlockAttrs")) return { code: 0, data: {
      [heading]: { [attribute]: "n:alias" }, [top]: { [attribute]: "1" }, [item]: { [attribute]: "1" },
      [para]: { [attribute]: "1" }, [removed]: {},
    } };
    if (path.endsWith("/getBlockTreeInfos")) return { code: 0, data: {
      [para]: { parentID: item, parentType: "NodeListItem" },
    } };
    if (path.endsWith("/getChildBlocks")) return { code: 0, data: id === root
      ? [{ id: top, content: "Intro" }, { id: heading }, { id: item, content: "Item" }]
      : [{ id: para, content: "Text" }] };
    throw Error(path);
  });
  const result = await project(fetch as unknown as typeof SiYuan.fetchSyncPost, root, body,
    new Set([heading]), new AbortController().signal);
  const rows = withBookmarks([{ id: heading, title: "Heading", level: 1, children: [] }], result.order, result.marks);
  expect(rows.map(r => r.id)).toEqual([top, heading]);
  expect(rows[1]!.bookmark?.title).toBe("alias");
  expect(rows[1]!.children.map(r => r.id)).toEqual([item, para]);
  expect(rows[1]!.children[1]!.title).toBe("Text");
  expect(result.marks.has(removed)).toBe(false);
  body.remove();
});
