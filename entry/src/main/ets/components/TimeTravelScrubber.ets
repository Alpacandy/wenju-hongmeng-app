import {AppState,appState} from '../store/AppState';
import {analyze,compact} from '../model/Matrix';
import {Theme} from './Theme';
@ComponentV2
export struct TimeTravelScrubber {
  @Local app:AppState=appState();
  @Local playing:boolean=false;
  private timer:number=-1;
  stop():void{clearInterval(this.timer);this.playing=false;}
  @Monitor('app.activeSessionId') changedExperiment():void {this.stop();}
  aboutToDisappear():void{this.stop();}
  play():void{
    if(this.playing){this.stop();return;}
    if(this.app.count<2){return;}
    if(!this.app.canRedo){this.app.scrub(0);}
    this.playing=true;
    this.timer=setInterval(()=>{if(this.app.canRedo){this.app.redo();}if(!this.app.canRedo){this.stop();}},820);
  }
  build(){
    Column({space:3}){
      Row({space:8}){
        Text('实验回放').fontColor('#c4d4e6').fontSize(12)
        Text((this.app.index+1)+' / '+this.app.count).id('trajectory-count').fontColor(Theme.ice).fontSize(12)
        Blank()
        Text('['+this.app.matrix.slice(0,2).map(compact).join('  ')+' ; '+this.app.matrix.slice(2).map(compact).join('  ')+']    det = '+compact(analyze(this.app.matrix).det))
          .fontFamily('monospace').fontColor('#b7c8da').fontSize(12)
      }.width('100%')
      Row({space:8}){
        Button(this.playing ? '暂停' : '播放').id('timeline-play').height(25).fontSize(11).padding({left:7,right:7}).backgroundColor('#213349')
          .enabled(this.app.count>1).onClick(()=>this.play())
        Button('◀').id('scrub-prev').height(25).padding({left:8,right:8}).fontSize(11).backgroundColor('#213349')
          .keyboardShortcut(FunctionKey.DPAD_LEFT,[ModifierKey.ALT],()=>this.app.undo())
          .fontColor(this.app.canUndo ? '#d8e6f5' : '#64748b').enabled(this.app.canUndo).onClick(()=>this.app.undo())
        Slider({value:this.app.index,min:0,max:Math.max(1,this.app.count-1),step:1}).layoutWeight(1).blockSize({width:13,height:13})
          .trackThickness(3).enabled(this.app.count>1).onChange((v:number)=>{if(Math.round(v)!==this.app.index){this.app.scrub(Math.round(v));}})
        Button('▶').id('scrub-next').height(25).padding({left:8,right:8}).fontSize(11).backgroundColor('#213349')
          .keyboardShortcut(FunctionKey.DPAD_RIGHT,[ModifierKey.ALT],()=>this.app.redo())
          .fontColor(this.app.canRedo ? '#d8e6f5' : '#64748b').enabled(this.app.canRedo).onClick(()=>this.app.redo())
        Button('回到最新现场 ⚡').id('resume-live').height(25).padding({left:8,right:8}).fontSize(11).backgroundColor('#213349')
          .fontColor(this.app.canRedo ? '#38bdf8' : '#64748b').enabled(this.app.canRedo).onClick(()=>this.app.scrub(this.app.count-1))
      }.height(26)
    }.padding({left:17,right:17,top:7,bottom:8}).backgroundColor('#101f31').width('100%')
  }
}
