// SiYuan reloads plugins when changing the interface language. Read the
// window's language once so static labels and later feedback always agree.
const language = typeof window === "undefined" ? undefined : window.siyuan?.config?.lang;
export const locale = !language || /^zh(?:[-_]|$)/i.test(language) ? "zh-CN" : "en";

export function t(zh: string, en: string): string {
  return locale === "zh-CN" ? zh : en;
}
