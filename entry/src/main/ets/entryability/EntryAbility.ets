import { UIAbility } from '@kit.AbilityKit';
import { window, KeyboardAvoidMode } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { Archive } from '../model/Archive';
import { AppState } from '../store/AppState';

export default class EntryAbility extends UIAbility {
  private state?: AppState;
  private main?: window.Window;
  async onWindowStageCreate(stage: window.WindowStage): Promise<void> {
    const archive = await Archive.open(this.context);
    archive.restore([], false);
    this.state = AppState.launch(archive);
    stage.loadContent('pages/Index', async (error) => {
      if (error.code) {
        hilog.error(0, 'WenjuHarmony', 'loadContent failed: %{public}d', error.code);
        return;
      }
      const main = stage.getMainWindowSync();
      this.main = main;
      const ui = main.getUIContext();
      ui.setKeyboardAvoidMode(KeyboardAvoidMode.RESIZE);
      const resize = (size: window.Size): void => {
        const width = ui.px2vp(size.width);
        const height = ui.px2vp(size.height);
        AppStorage.setOrCreate('windowWidth', width);
        AppStorage.setOrCreate('windowHeight', height);
        if (this.state) { this.state.width = width; this.state.height = height; }
      };
      main.on('windowSizeChange', resize);
      resize(main.getWindowProperties().windowRect);
      try { await main.maximize(window.MaximizePresentation.EXIT_IMMERSIVE); }
      catch (err) {
        hilog.warn(0, 'WenjuHarmony', 'maximize unavailable, resizing window');
        try { await main.resize(ui.vp2px(1440), ui.vp2px(920)); }
        catch (resizeError) { hilog.warn(0, 'WenjuHarmony', 'window manager declined resize'); }
      }
    });
  }
  onBackground(): void { this.state?.saveNow(); }
  onWindowStageDestroy(): void { this.main?.off('windowSizeChange'); this.main = undefined; }
  onDestroy(): void { this.state?.close(); }
}
