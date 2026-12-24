import { Card, type Anchor } from "./card";
import { Lookup, type Request } from "./lookup";
import { recognize } from "./sites";

export type Link = Anchor & {
  element: Element;
  suppressHint: () => () => void;
};

export type HoverOptions = {
  bili: boolean;
  git: boolean;
  trigger: "hover" | "ctrl" | "alt";
  delay: number;
  leave: number;
  cover: boolean;
  ttl: number;
};

const defaults: HoverOptions = {
  bili: true, git: true, trigger: "hover", delay: 350, leave: 220, cover: true, ttl: 10,
};

type Attempt = {
  link: Link;
  restore: () => void;
  controller: AbortController;
  dwell?: number;
  leave?: number;
  card?: Card;
};

export class Hover {
  private current: Attempt | undefined;
  private lookup: Lookup;
  private options: HoverOptions;

  constructor(request: Request, options = defaults) {
    this.options = { ...options };
    this.lookup = new Lookup(request, options.ttl);
  }

  refresh(options = defaults) {
    const keys = Object.keys(defaults) as (keyof HoverOptions)[];
    if (keys.every(key => options[key] === this.options[key])) return;
    this.dismiss();
    this.options = { ...options };
    this.lookup.setLifetime(options.ttl);
  }

  active(element: Element) {
    return this.current?.link.element === element;
  }

  inCard(node: EventTarget | null) {
    return node instanceof Node && this.current?.card?.element.contains(node);
  }

  inside(node: EventTarget | null) {
    return this.inCard(node) || (node instanceof Node && this.current?.link.element.contains(node));
  }

  release(key: string) {
    const { trigger } = this.options;
    if (!this.current?.card && ((trigger === "ctrl" && key === "Control") ||
        (trigger === "alt" && key === "Alt"))) this.dismiss();
  }

  enter(element: Element, link?: Link, event?: Pick<MouseEvent, "ctrlKey" | "altKey">) {
    if (this.inside(element)) {
      clearTimeout(this.current?.leave);
      return;
    }
    if (!link) return;
    this.dismiss();
    const { trigger, bili, git, delay, cover } = this.options;
    if ((trigger === "ctrl" && !event?.ctrlKey) || (trigger === "alt" && !event?.altKey)) return;
    const target = recognize(link.address);
    if (!target || (target.site === "github" ? !git : !bili)) return;
    const attempt: Attempt = { link, restore: link.suppressHint(), controller: new AbortController() };
    this.current = attempt;
    const signal = attempt.controller.signal;
    attempt.dwell = window.setTimeout(async () => {
      const card = new Card(target, link);
      attempt.card = card;
      const entry = this.lookup.cached(target) ?? await this.lookup.load(target, signal);
      if (signal.aborted) return;
      card.render(entry?.facts);
      if (!entry || !cover) return;
      const image = await this.lookup.cover(entry, signal);
      if (image && !signal.aborted) card.showCover(image);
    }, delay);
  }

  leave() {
    clearTimeout(this.current?.leave);
    if (!this.current?.card || !this.options.leave) this.dismiss();
    else this.current.leave = window.setTimeout(this.dismiss, this.options.leave);
  }

  dismiss = () => {
    const attempt = this.current;
    if (!attempt) return;
    this.current = undefined;
    clearTimeout(attempt.dwell);
    clearTimeout(attempt.leave);
    attempt.controller.abort();
    attempt.card?.element.remove();
    attempt.restore();
  };

  close = () => {
    this.dismiss();
    this.lookup.close();
  };
}
