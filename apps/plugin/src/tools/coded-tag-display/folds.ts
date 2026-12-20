interface Folds {
  collapsed: Set<string>;
  filterCollapsed: Set<string>;
}

// SiYuan writes arrow clicks and bulk changes directly into these sets.
// Take back only the labels owned by the previous coded presentation before
// a new native branch can inherit them.
export class PanelFolds {
  private shown = new Set<string>();
  private browsing = new Set<string>();
  private temporary = new Set<string>();
  private previous?: Folds;

  withdraw() {
    if (!this.previous) return;
    const { collapsed, filterCollapsed } = this.previous;
    this.browsing.clear();
    this.temporary.clear();
    for (const label of this.shown) {
      if (collapsed.delete(label)) this.browsing.add(label);
      if (filterCollapsed.delete(label)) this.temporary.add(label);
    }
    this.shown.clear();
    delete this.previous;
  }

  suspend() {
    this.withdraw();
    this.temporary.clear();
  }

  retain(parents: Set<string>) {
    for (const label of this.browsing) {
      if (!parents.has(label)) this.browsing.delete(label);
    }
  }

  present({ collapsed, filterCollapsed }: Folds, parents: Set<string>) {
    this.previous = { collapsed, filterCollapsed };
    this.shown = parents;
    for (const label of parents) {
      if (this.browsing.has(label)) collapsed.add(label);
      else collapsed.delete(label);
      if (this.temporary.has(label)) filterCollapsed.add(label);
      else filterCollapsed.delete(label);
    }
  }

  pruneFiltered(isBranch: (label: string) => boolean) {
    for (const label of this.temporary) {
      if (this.shown.has(label) && !isBranch(label)) this.previous?.filterCollapsed.delete(label);
    }
  }
}
