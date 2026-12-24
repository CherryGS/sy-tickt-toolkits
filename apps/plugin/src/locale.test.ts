// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each([
  ["zh-CN", "中文"], ["zh_TW", "中文"], ["zh", "中文"], [undefined, "中文"],
  ["en", "English"], ["en_US", "English"], ["fr", "English"],
])("selects the interface language at plugin load (%s)", async (lang, expected) => {
  vi.stubGlobal("siyuan", { config: { lang } });
  const { t } = await import("./locale");
  expect(t("中文", "English")).toBe(expected);
});
