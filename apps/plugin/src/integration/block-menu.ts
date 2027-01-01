import type * as SiYuan from "siyuan";

type Detail = SiYuan.IEventBusMap["click-blockicon"];
type Item = Parameters<Detail["menu"]["addItem"]>[0];
export type Contribute = (context: Pick<Detail, "blockElements" | "protyle">, add: (item: Item) => void) => void;

const order = ["bookmarks", "columns", "move"] as const;
export type BlockMenu = (tool: typeof order[number], contribute?: Contribute) => void;

export function blockMenu(plugin: SiYuan.Plugin): BlockMenu {
  const active = new Map<typeof order[number], Contribute>();
  function open({ detail }: CustomEvent<Detail>) {
    const submenu: Item[] = [];
    for (const tool of order) {
      try {
        active.get(tool)?.(detail, item => submenu.push(item));
      } catch (error) {
        console.error(plugin.name, tool, error);
      }
    }
    if (submenu.length) detail.menu.addItem({ type: "submenu", label: "TickT Toolkits", icon: "iconLayoutGrid", submenu });
  }

  return (tool, contribute) => {
    const listening = active.size > 0;
    if (contribute) active.set(tool, contribute);
    else active.delete(tool);
    if (!listening && active.size) plugin.eventBus.on("click-blockicon", open);
    if (listening && !active.size) plugin.eventBus.off("click-blockicon", open);
  };
}
