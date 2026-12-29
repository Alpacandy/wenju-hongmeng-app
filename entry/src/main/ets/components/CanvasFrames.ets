import { displaySync } from '@kit.ArkGraphics2D';

export class CanvasFrames {
  private clock?: displaySync.DisplaySync;
  start(tick: (seconds:number) => void): void {
    this.stop();
    const clock=displaySync.create();
    this.clock=clock;
    let previous=0;
    clock.setExpectedFrameRateRange({min:60,max:60,expected:60});
    clock.on('frame',(frame:displaySync.IntervalInfo) => {
      const dt=previous ? (frame.timestamp-previous)/1e9 : 1/60;
      previous=frame.timestamp;
      tick(Math.max(0,Math.min(dt,.1)));
    });
    clock.start();
  }
  stop(): void {
    if (this.clock) {
      this.clock.stop();
      this.clock.off('frame');
      this.clock=undefined;
    }
  }
}
