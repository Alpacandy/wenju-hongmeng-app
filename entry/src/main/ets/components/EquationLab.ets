import { AppState,appState } from '../store/AppState';
import { LabEntry, LabSpec, specFor, newEntry } from '../model/Labs';
import { EquationReading, equationReading } from '../model/LabReadings';
import { LabFields } from './LabFields';
import { LabPainter } from './LabPainter';

@ComponentV2
export struct EquationLab {
  @Param shortPanel:boolean=false;
  @Local app:AppState=appState();
  @Local editing:boolean=false;
  @Local prediction:string='';
  @Local index:number=0;
  private ctx:CanvasRenderingContext2D=new CanvasRenderingContext2D(new RenderingContextSettings(true));
  @Param @Require e:LabEntry;
  @Computed get spec():LabSpec{return specFor(this.e.id);}
  @Computed get result():EquationReading{return equationReading(this.e);}
  @Computed get fitting():boolean{return ['projection','fit'].includes(this.e.id);}
  @Computed get spatial():boolean{return this.e.id.startsWith('exact');}
  @Computed get choices():string[]{return this.fitting?['exact','closest']:['unique','family','none'];}
  @Monitor('app.labBook','app.labFocus','app.activeSessionId') reset():void{
    this.prediction='';this.index=0;this.editing=false;
  }
  label(key:string):string {
    if(key==='unique'){return '唯一解';}
    if(key==='family'){return '无穷多解';}
    if(key==='none'){return '无解';}
    if(key==='exact'){return this.e.id==='fit'?'三点共线，可完全拟合':'可以精确求解';}
    return '有非零残差';
  }
  draw():void{
    if(this.ctx.width>0 && this.ctx.height>0 && this.prediction && !this.spatial){
      new LabPainter(this.ctx).equations(this.e.id,this.result);
    }
  }
  replaceExample(alternative:boolean):void{
    const e=newEntry(this.e.id);
    if(alternative){
      if(e.id==='fit'){e.values=['-1','0','0','1','1','2'];}
      else if(e.id==='projection'){e.values=['1','0','1','0','1','3'];}
      else if(e.id==='system'){e.values=['1','1','2','2','2','3'];}
      else if(e.id==='exact3'){e.values=['1','1','1','2','2','2','2','4','1','0','0','1'];}
      else if(e.id==='exact32'){e.values=['1','0','1','0','1','2','1','1','4'];}
      else if(e.id==='exact23'){e.values=['1','1','1','2','2','2','2','5'];}
    }
    this.app.editLab(e);
  }
  cite():void{
    const v=this.result;
    const question=this.e.id==='fit'?'每两项为一个点的 (x, y)。':('增广矩阵每行 '+(v.a[0].length+1)+' 项，最后一项为右端。');
    this.app.citeExperiment(question+(this.prediction?'我预测「'+this.label(this.prediction)+'」，验算显示「'+this.label(v.type)+'」。':'请先让我做出判断。'));
  }
  @Builder
  chip(label:string,id:string,run:()=>void){
    Button(label).id(id).fontSize(12).height(this.shortPanel?29:33).borderRadius(9)
      .padding({left:this.shortPanel?8:12,right:this.shortPanel?8:12})
      .backgroundColor('#1c3a52').fontColor('#e7f4ff').onClick(run)
  }
  @Builder
  matrix(rows:string[][],points:boolean){
    Scroll(){
      Column({space:this.shortPanel?3:7}){
        ForEach(rows,(r:string[],i:number)=>{
          Row({space:6}){
            if(points){Text('P'+(i+1)).fontSize(13).fontColor('#b8dae8').width(30)}
            ForEach(r,(q:string,j:number)=>{
              if(!points && j===r.length-1){Divider().vertical(true).height(22).color('#79a4b8')}
              Text(q).fontSize(this.shortPanel?14:16).fontColor(!points && j===r.length-1?'#91f1d7':'#f0f7ff')
                .fontWeight(FontWeight.Medium).constraintSize({minWidth:this.shortPanel?38:56}).textAlign(TextAlign.Center).padding(this.shortPanel?3:5)
            },(q:string,j:number)=>j+'-'+q)
          }
        },(r:string[],i:number)=>i+'-'+r.join(','))
      }.padding({left:12,right:12,top:this.shortPanel?6:10,bottom:this.shortPanel?6:10})
    }.width('100%').backgroundColor('#0e2941').borderRadius(12).scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Auto)
  }
  @Builder
  reveal(){
    Column({space:10}){
      Text((this.prediction===this.result.type?'预测一致  ·  ':'再看一次  ·  ')+this.label(this.result.type)).id('lab-verdict')
        .fontSize(14).fontWeight(FontWeight.Bold).fontColor(this.prediction===this.result.type?'#83f0d4':'#ffd5a6')
      Text(this.result.answer).id('equation-answer').fontColor('#f5fbff').fontSize(16).lineHeight(22).width('100%')
      Text(this.result.detail).id('equation-detail').fontColor('#bfdce9').fontSize(13).lineHeight(20).width('100%')
      if(this.result.second){Text(this.result.second).fontSize(13).fontColor('#a9d4e3').lineHeight(19).width('100%')}
      if(!this.spatial){
        Canvas(this.ctx).id('equation-map').height(195).width('100%').borderRadius(13).clip(true)
          .onReady(()=>this.draw()).onSizeChange(()=>this.draw())
      }
      if(!this.fitting){
        Row({space:8}){
          Text('消元过程  '+(this.index+1)+' / '+this.result.steps.length).fontSize(13).fontColor('#afcde0').layoutWeight(1)
          Button('上一步').id('eliminate-prev').height(30).fontSize(12).backgroundColor('#254961')
            .enabled(this.index>0).onClick(()=>{this.index--;})
          Button('下一步').id('eliminate-next').height(30).fontSize(12).backgroundColor('#254961')
            .enabled(this.index<this.result.steps.length-1).onClick(()=>{this.index++;})
        }.width('100%')
        Text(this.result.steps[this.index]?.label??'').fontSize(13).fontColor('#cde8ef').id('eliminate-label')
        this.matrix(this.result.steps[this.index]?.rows??this.result.steps[0].rows,false)
      }
    }.width('100%').alignItems(HorizontalAlign.Start)
  }
  @Builder
  problem(){
    Text(this.spec.question).fontSize(this.shortPanel?15:18).fontWeight(FontWeight.Bold).fontColor('#f1fbff')
    if(!this.shortPanel){
      Text(this.spec.hint).fontSize(13).fontColor('#c3d9e8').lineHeight(20)
    }
    if(this.e.id==='fit'){
      this.matrix([this.e.values.slice(0,2),this.e.values.slice(2,4),this.e.values.slice(4)],true)
    }else{this.matrix(this.result.steps[0].rows,false)}
  }
  @Builder
  editActions(){
    Row({space:this.shortPanel?4:7}){
      this.chip('编辑数据','lab-edit',()=>{this.editing=true;})
      this.chip('换个例子','lab-alternate',()=>this.replaceExample(true))
      this.chip('恢复示例','lab-reset',()=>this.replaceExample(false))
    }
  }
  @Builder
  predictions(){
    Text(this.prediction?'你的预测':'先选出你的预测，查看计算结果。').fontSize(13).fontColor('#9dbbce')
    Row({space:this.shortPanel?4:8}){
      ForEach(this.choices,(key:string)=>{
        Button(this.label(key)).id('lab-predict-'+key).fontSize(12).height(this.shortPanel?29:33).borderRadius(9)
          .padding({left:this.shortPanel?7:12,right:this.shortPanel?7:12})
          .backgroundColor(this.prediction===key?'#89efda':'#1c3a52').fontColor(this.prediction===key?'#092536':'#e7f4ff')
          .onClick(()=>{this.prediction=key;this.index=0;})
      })
    }
  }
  @Builder
  footer(){
    Row(){
      if(this.prediction){this.chip('重新预测','lab-retry',()=>{this.prediction='';this.index=0;})}
      Blank()
      Button('引用到提问').id('equation-cite').fontSize(13).height(this.shortPanel?30:34).borderRadius(9).fontWeight(FontWeight.Bold)
        .backgroundColor('#89efda').fontColor('#092536').onClick(()=>this.cite())
    }.width('100%')
  }
  @Builder
  landscape(){
    Row({space:14}){
      Column({space:7}){
        Scroll(){
          Column({space:7}){this.problem()}.alignItems(HorizontalAlign.Start).width('100%')
        }.layoutWeight(1).width('100%').align(Alignment.Top)
        Scroll(){this.editActions()}
          .width('100%').height(31).scrollable(ScrollDirection.Horizontal).align(Alignment.Start)
      }.height('100%').layoutWeight(1.04)
      Column({space:7}){
        Scroll(){
          Column({space:9}){
            if(this.prediction){this.reveal()}else{
              Text(this.spec.hint).fontSize(13).lineHeight(19).fontColor('#c3d9e8')
              this.predictions()
            }
          }.width('100%').alignItems(HorizontalAlign.Start)
        }.layoutWeight(1).width('100%').align(Alignment.Top)
        this.footer()
      }.height('100%').layoutWeight(1)
    }.width('100%').height('100%').padding({left:14,right:14,top:12,bottom:11}).backgroundColor('#0a1c2e')
  }
  @Builder
  content(){
    Column({space:12}){
      Scroll(){
        Column({space:13}){
          this.problem()
          this.editActions()
          this.predictions()
          if(this.prediction){this.reveal()}
        }.alignItems(HorizontalAlign.Start).width('100%').padding({bottom:10,right:4})
      }.layoutWeight(1).width('100%').align(Alignment.Top)
      this.footer()
    }.width('100%').height('100%').padding(18).backgroundColor('#0a1c2e')
  }
  build(){
    if(this.editing){LabFields({closed:()=>{this.editing=false;}})}
    else if(this.shortPanel){this.landscape()}
    else{this.content()}
  }
}
