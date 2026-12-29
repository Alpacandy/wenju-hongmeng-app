import { webview } from '@kit.ArkWeb';
import { Theme } from './Theme';

@ComponentV2
export struct FormulaWeb {
  @Param latex: string = '';
  @Param bgHex: string = '#ffffff';
  @Param textHex: string = Theme.blue;
  @Param fontSizePx: number = 16;
  @Param displayMode: boolean = true;
  @Param mixed: boolean = false;
  @Param cardHeight: number = 68;
  @Param autoHeight: boolean = false;
  @Local measuredHeight: number = 0;
  @Local failed: boolean = false;
  private controller: webview.WebviewController = new webview.WebviewController();
  private ready: boolean = false;
  private settleTimer: number = -1;
  aboutToDisappear(): void { clearTimeout(this.settleTimer); }
  applyHeight(raw: string): void {
    if (!this.autoHeight) { return; }
    const px = Number(raw);
    if (Number.isFinite(px) && px >= 24) {
      this.measuredHeight = Math.min(3600, Math.ceil(px) + 6);
    }
  }
  @Monitor('latex','bgHex','textHex','fontSizePx','displayMode','mixed')
  update(): void {
    if (!this.ready) { return; }
    clearTimeout(this.settleTimer);
    this.failed = false;
    const script = 'renderCard(' + JSON.stringify(this.latex) + ',' + JSON.stringify(this.bgHex) + ',' +
      JSON.stringify(this.textHex) + ',' + this.fontSizePx + ',' + this.displayMode + ',' + this.mixed + ')';
    this.controller.runJavaScript(script).then((raw: string) => {
      this.applyHeight(raw);
      if (this.autoHeight) {
        this.settleTimer = setTimeout(() => {
          if (!this.ready) { return; }
          this.controller.runJavaScript('measureCardHeight()').then((later: string) => {
            this.applyHeight(later);
          }).catch(() => {});
        }, 160);
      }
    }).catch(() => { this.failed = true; });
  }
  build() {
    if (this.autoHeight && this.measuredHeight > 680) {
      Scroll() {
        Stack() {
          Web({src:'resource://rawfile/site/harmony/math_card.html',controller:this.controller})
            .width('100%').height('100%').backgroundColor(this.bgHex).javaScriptAccess(true).focusable(false)
            .fileAccess(false).blockNetwork(true).domStorageAccess(false).zoomAccess(false)
            .onPageEnd(() => { this.ready = true; this.update(); })
          if (this.failed) { Text('公式排版失败').fontSize(13).fontColor('#b91c1c') }
        }.height(this.measuredHeight).width('100%').backgroundColor(this.bgHex)
      }.height(680).width('100%').borderRadius(8).clip(true).backgroundColor(this.bgHex)
    } else {
      Stack() {
        Web({src:'resource://rawfile/site/harmony/math_card.html',controller:this.controller})
          .width('100%').height('100%').backgroundColor(this.bgHex).javaScriptAccess(true).focusable(false)
          .fileAccess(false).blockNetwork(true).domStorageAccess(false).zoomAccess(false)
          .onPageEnd(() => { this.ready = true; this.update(); })
        if (this.failed) { Text('公式排版失败').fontSize(13).fontColor('#b91c1c') }
      }.height(this.autoHeight && this.measuredHeight > 0 ? this.measuredHeight : this.cardHeight).width('100%').clip(true).borderRadius(8).backgroundColor(this.bgHex)
    }
  }
}
