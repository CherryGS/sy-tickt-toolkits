import { fetchSyncPost, getModelByDockType, Plugin, showMessage } from "siyuan";
import { connectAutomaticAvif } from "./integration/automatic-avif";
import { connectCodedTags } from "./integration/coded-tag-display";
import { connectNightImages } from "./integration/night-image-dimming";

export default class TickTToolkits extends Plugin {
  private disconnectNightImages?: () => void;
  private disconnectAutomaticAvif?: () => void;
  private disconnectCodedTags?: () => void;

  onload() {
    this.disconnectNightImages = connectNightImages(this, { fetchSyncPost, showMessage });
    this.disconnectAutomaticAvif = connectAutomaticAvif(this);
  }

  onLayoutReady() {
    this.disconnectCodedTags?.();
    this.disconnectCodedTags = connectCodedTags(getModelByDockType);
  }

  onDataChanged() {
    // SiYuan would otherwise reload every active tool on cross-window
    // writes. This window picks up saved preferences on its next load.
  }

  onunload() {
    this.disconnectCodedTags?.();
    this.disconnectAutomaticAvif?.();
    this.disconnectNightImages?.();
  }
}
