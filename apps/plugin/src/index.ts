import { Plugin } from "siyuan";
import * as siyuan from "siyuan";
import { connectTools } from "./integration/tool-switches";

export default class TickTToolkits extends Plugin {
  private tools?: ReturnType<typeof connectTools>;

  onload() {
    this.tools = connectTools(this, siyuan);
    return this.tools.refresh();
  }

  onLayoutReady() {
    return this.tools?.layoutReady();
  }

  onDataChanged() {
    return this.tools?.refresh();
  }

  onunload() {
    this.tools?.close();
  }
}
