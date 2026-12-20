import { Card, type Anchor } from "./card";
import { Lookup, type Request } from "./lookup";
import { recognize } from "./sites";

export type Link = Anchor & {
  element: Element;
  suppressHint: () => () => void;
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

  constructor(request: Request) {
    this.lookup = new Lookup(request);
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

  enter(element: Element, link?: Link) {
    if (this.inside(element)) {
      clearTimeout(this.current?.leave);
      return;
    }
    if (!link) return;
    this.dismiss();
    const target = recognize(link.address);
    if (!target) return;
    const attempt: Attempt = { link, restore: link.suppressHint(), controller: new AbortController() };
    this.current = attempt;
    const signal = attempt.controller.signal;
    attempt.dwell = window.setTimeout(async () => {
      const card = new Card(target, link);
      attempt.card = card;
      const entry = this.lookup.cached(target) ?? await this.lookup.load(target, signal);
      if (signal.aborted) return;
      card.render(entry?.facts);
      if (!entry) return;
      const image = await this.lookup.cover(entry, signal);
      if (image && !signal.aborted) card.showCover(image);
    }, 350);
  }

  leave() {
    clearTimeout(this.current?.leave);
    if (!this.current?.card) this.dismiss();
    else this.current.leave = window.setTimeout(this.dismiss, 220);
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
