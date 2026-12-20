import { fetchSyncPost, Plugin, showMessage } from "siyuan";
import { connectAutomaticAvif } from "./integration/automatic-avif";
import { connectNightImages } from "./integration/night-image-dimming";

export default class TickTToolkits extends Plugin {
  private disconnectNightImages?: () => void;
  private disconnectAutomaticAvif?: () => void;

  onload() {
    this.disconnectNightImages = connectNightImages(this, { fetchSyncPost, showMessage });
    this.disconnectAutomaticAvif = connectAutomaticAvif(this);
  }

  onDataChanged() {
    // SiYuan would otherwise reload every active tool on cross-window
    // writes. This window picks up saved preferences on its next load.
  }

  onunload() {
    this.disconnectAutomaticAvif?.();
    this.disconnectNightImages?.();
  }
}
