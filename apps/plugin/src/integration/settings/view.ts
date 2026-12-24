import type * as SiYuan from "siyuan";
import { t } from "../../locale";
import type { Details } from "../tool-details";
import { defaults, pages, titles, tools, type Change, type Choices, type Options, type Page, type Tool, type Value } from "./options";
import { all, keywords, layout, samples } from "./layout";
import css from "./view.css?inline";

function press(group: HTMLElement, value: string) {
  for (const b of group.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.value === value));
}

function controlValue(control: HTMLInputElement | HTMLSelectElement): Value {
  if (control instanceof HTMLInputElement && control.type === "checkbox") return control.checked;
  return ["range", "number"].includes(control.type) || ["min", "depth"].includes(control.dataset.key!) ? Number(control.value) : control.value;
}

function showValue(control: HTMLInputElement | HTMLSelectElement) {
  if (control.type !== "range") return;
  const output = control.nextElementSibling as HTMLOutputElement;
  output.value = control.value + output.dataset.unit;
  control.setAttribute("aria-valuetext", output.value);
}

export function settingsView(sy: typeof SiYuan, details: Details, save: (change: Change) => void) {
  const root = document.createElement("div");
  root.className = "tt-settings";
  root.innerHTML = layout();
  const style = document.createElement("style");
  style.textContent = css;
  root.prepend(style);
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const panel = (id: Page) => get(`[data-panel="${id}"]`);
  const nav = (id: Page) => get<HTMLButtonElement>(`nav [data-page="${id}"]`);
  const search = get<HTMLInputElement>(".tt-find input");
  const select = get<HTMLSelectElement>("aside select");
  const reset = get<HTMLButtonElement>(".tt-reset");
  const message = get("footer [role=status]");
  let page: Page = "general";
  let stored: Choices | undefined;
  let current = defaults;
  let locked = true;
  let sample = "auto";

  for (const id of ["memo", "move"] as const) {
    const detail = details.get(id);
    const slot = panel(id).querySelector<HTMLElement>(".tt-detail")!;
    const description = document.createElement("p");
    description.textContent = detail?.description ?? t("块移动验证仅支持 Windows 桌面端。",
      "Block move verification is available only on Windows desktop.");
    slot.append(description);
    if (detail) slot.append(detail.mount());
  }

  function filter() {
    const term = search.value.trim().toLowerCase();
    for (const id of all) {
      const content = [titles[id], keywords[id], panel(id).querySelector(".tt-fields")?.textContent].join(" ");
      nav(id).hidden = !content.toLowerCase().includes(term);
    }
    get("nav p").hidden = all.some(id => !nav(id).hidden);
  }
  search.oninput = filter;
  search.onkeydown = event => {
    if (event.key === "Enter") {
      const first = all.find(id => !nav(id).hidden);
      if (first) go(first);
    }
  };
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-page]")) {
    b.onclick = () => go(b.dataset.page as Page);
  }
  select.onchange = () => go(select.value as Page);

  function footer(status = "") {
    reset.hidden = page === "general" || !stored?.[tools[page]];
    reset.disabled = locked;
    reset.querySelector("span")!.textContent = page === "memo" ? t("还原草稿", "Revert draft") : t("恢复此页默认设置", "Reset this page");
    message.textContent = status || (page === "memo" ? t("路径需手动保存，保存后同步到手机。", "Save the path manually to sync it to your phone.") :
      page === "move" ? t("偏好自动同步，验证结果仅本机有效。", "Preferences sync automatically. Verification is local.") :
      t("更改自动保存，随工作区同步。", "Changes save automatically and sync with the workspace."));
  }
  function go(next: Page) {
    page = next;
    select.value = next;
    search.value = "";
    filter();
    for (const id of all) {
      panel(id).hidden = page !== id;
      if (page === id) nav(id).setAttribute("aria-current", "page");
      else nav(id).removeAttribute("aria-current");
    }
    panel(page).querySelector(".tt-pane")!.scrollTop = 0;
    footer();
  }
  reset.onclick = () => {
    const id = page;
    if (id === "general" || locked || !stored?.[tools[id]]) return;
    const draft = id === "memo";
    const form = panel(id).querySelector("form");
    if (draft && (!form || form.querySelector("select:disabled"))) {
      sy.showMessage(t("请等待闪念设置读取或保存完成后再还原草稿。", "Wait for Quick notes to finish loading or saving before reverting the draft."));
      return;
    }
    const kept = id === "night" ? t("和单张图片的选择", " and per-image filters") :
      id === "move" ? t("和兼容性验证记录", " and compatibility verification results") : "";
    const note = draft ? t("将恢复为上次保存的笔记本和路径，未配置时清空。不会更改手机设置。",
      "Restore the last saved notebook and path, or clear both if never saved. Phone settings stay unchanged.") :
      t(`仅恢复「${titles[id]}」的偏好，保留功能开关${kept}。`,
        `Reset only the preferences for ${titles[id]}. Keep the switch setting${kept}.`);
    const title = draft ? t("还原闪念草稿？", "Revert the Quick notes draft?") : t("恢复此页默认设置？", "Reset this page to defaults?");
    sy.confirm(title, note, () => {
      if (!root.isConnected || locked || page !== id || !stored?.[tools[id]]) return;
      if (draft) form?.reset();
      else save({ page: id, reset: true });
    });
  };

  function previewNight(level = current.night.level) {
    const follow = sample === "auto";
    const invert = (follow ? current.night.mode : sample) === "invert";
    get(".tt-after svg").style.filter = invert ? "invert(1)" : `brightness(${level}%)`;
    get(".tt-after figcaption").textContent = (follow ? samples.auto : t("单图指定", "This image")) +
      " · " + (invert ? t("反色", "Invert") : t(`亮度 ${level}%`, `Brightness ${level}%`));
    press(get('[data-key="sample"]'), sample);
  }
  function previewMove(move: Options["move"]) {
    const tint = Math.round(move.alpha * 255 / 100).toString(16).padStart(2, "0");
    get(".tt-example div").style.boxShadow = move.mark ?
      `-3px 0 ${move.color}, inset 0 0 0 100vmax ${move.color}${tint}` : "none";
  }
  function pick(value: string) {
    sample = value;
    previewNight();
  }
  get(".tt-after").oncontextmenu = event => {
    event.preventDefault();
    const menu = new sy.Menu();
    for (const [value, label] of Object.entries(samples)) {
      menu.addItem({ label, checked: sample === value, click: () => pick(value) });
    }
    menu.open({ x: event.clientX, y: event.clientY });
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>(".tt-segment button")) {
    const value = button.dataset.value!;
    button.onclick = () => {
      if (button.parentElement!.dataset.key === "sample") pick(value);
      else if (current.night.mode !== value) save({ page: "night", key: "mode", value });
    };
  }
  const controls = (id: Tool) => panel(id).querySelectorAll<HTMLInputElement | HTMLSelectElement>("input[data-key],select[data-key]");
  for (const id of pages) {
    const toggle = get<HTMLInputElement>(`[name="${tools[id]}"]`);
    toggle.onchange = () => save({ page: id, checked: toggle.checked });
    for (const control of controls(id)) {
      const key = control.dataset.key!;
      control.oninput = () => {
        showValue(control);
        if (key === "level") previewNight(Number(control.value));
        if (id === "move") previewMove({ ...current.move, [key]: controlValue(control) });
      };
      control.onchange = () => save({ page: id, key, value: controlValue(control) });
    }
  }

  function render(data: Choices | undefined, options: Options, disabled: boolean, status: string) {
    stored = data;
    current = options;
    locked = disabled;
    let count = 0;
    for (const id of pages) {
      const enabled = !!data?.[tools[id]];
      const state = !data ? t("未知", "Unknown") : enabled ? t("已开启", "On") : t("已关闭", "Off");
      if (enabled) count++;
      const toggle = get<HTMLInputElement>(`[name="${tools[id]}"]`);
      toggle.disabled = disabled;
      toggle.indeterminate = !data;
      toggle.checked = enabled;
      toggle.previousElementSibling!.textContent = state;
      nav(id).querySelector("small")!.textContent = enabled ? "" : state;
      get(`.tt-grid [data-page="${id}"] span`).textContent = state + "  ›";
      const off = panel(id).querySelector<HTMLElement>(".tt-off")!;
      off.hidden = enabled;
      off.textContent = !data ? status : t(`${titles[id]}已关闭，偏好已保留。打开右上角的开关可继续调整。`,
        `You’ve turned off ${titles[id]}. Your preferences are saved. Use the switch at the top right to edit them.`) +
        (id === "move" ? t("关闭时会清除源标记并停止验证。", " Turning it off clears the source marker and stops verification.") : "");
      panel(id).querySelector<HTMLElement>(".tt-fields")!.hidden = !enabled;
      const values: Record<string, Value> = options[id];
      for (const control of controls(id)) {
        const value = values[control.dataset.key!]!;
        control.disabled = disabled || !enabled;
        if (control instanceof HTMLInputElement && typeof value === "boolean") control.checked = value;
        else control.value = String(value);
        showValue(control);
      }
    }
    get(".tt-pane h2 small").textContent = data ?
      t(`已开启 ${count} / ${pages.length}`, `${count} / ${pages.length} enabled`) : t("未知", "Unknown");
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-key="mode"] button')) b.disabled = disabled || !data?.[tools.night];
    press(get('[data-key="mode"]'), options.night.mode);
    previewNight();
    previewMove(options.move);
    get(".tt-tree").textContent = options.tags.code ?
      t("C - 计算机\n　├─ C1 - 编程语言\n　│　└─ C11 - Python\n　└─ C2 - 操作系统",
        "C - Computers\n  ├─ C1 - Programming languages\n  │  └─ C11 - Python\n  └─ C2 - Operating systems") :
      t("C - 计算机\nC1 - 编程语言\nC11 - Python\nC2 - 操作系统",
        "C - Computers\nC1 - Programming languages\nC11 - Python\nC2 - Operating systems");
    footer(status);
  }
  return { root, render, go };
}
