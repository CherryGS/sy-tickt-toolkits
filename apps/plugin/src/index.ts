import { fetchSyncPost, getBackend, getFrontend, getModelByDockType, hideMessage, Plugin, Setting, showMessage } from "siyuan";
import * as siyuan from "siyuan";
import { connectAutomaticAvif } from "./integration/automatic-avif";
import { connectCodedTags } from "./integration/coded-tag-display";
import { connectLinkHoverCard } from "./integration/link-hover-card";
import { connectNightImages } from "./integration/night-image-dimming";
import { connectShorthandSettings } from "./integration/shorthand-settings";
import { connectBlockMove } from "./integration/marked-block";

export default class TickTToolkits extends Plugin {
  private disconnectNightImages?: () => void;
  private disconnectAutomaticAvif?: () => void;
  private disconnectCodedTags?: () => void;
  private disconnectLinkHoverCard?: () => void;
  private applyShorthand: ReturnType<typeof connectShorthandSettings>;
  private disconnectMoves: ReturnType<typeof connectBlockMove>;

  onload() {
    this.disconnectNightImages = connectNightImages(this, { fetchSyncPost, showMessage });
    this.disconnectAutomaticAvif = connectAutomaticAvif(this, { fetchSyncPost, showMessage, hideMessage });
    this.disconnectLinkHoverCard = connectLinkHoverCard(this, fetchSyncPost);
    this.applyShorthand = connectShorthandSettings(this, { Setting, fetchSyncPost, getBackend, getFrontend, showMessage });
    this.disconnectMoves = connectBlockMove(this, siyuan);
  }

  onLayoutReady() {
    this.disconnectCodedTags?.();
    this.disconnectCodedTags = connectCodedTags(getModelByDockType);
    return this.applyShorthand?.();
  }

  onDataChanged() {
    return this.applyShorthand?.();
  }

  onunload() {
    this.disconnectMoves?.();
    this.applyShorthand = undefined;
    this.disconnectLinkHoverCard?.();
    this.disconnectCodedTags?.();
    this.disconnectAutomaticAvif?.();
    this.disconnectNightImages?.();
  }
}
