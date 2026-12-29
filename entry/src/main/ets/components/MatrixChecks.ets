import { AppState, appState } from '../store/AppState';
import { boardInput, checkBoard, checkChoices, checkQuestion, exactRows, CheckChoice, CheckInput, CheckLine, CheckResult } from '../model/BoardCheck';

@ComponentV2
export struct MatrixChecks {
  @Local app:AppState=appState();
  @Local name:string='A';
  @Local method:string='rank';
  @Local data?:CheckInput;
  @Local result?:CheckResult;
  @Local failure:string='';
  private scroller:Scroller=new Scroller();

  aboutToAppear():void {
    const id=this.app.labBook.open?this.app.experiment.id:'';
    this.method=id==='svd'?'svd':id==='eigen'?'eigen':id==='fit'||id==='projection'?'fit':'rank';
    this.select('A',this.method,false);
  }
  select(name:string,method:string,scroll:boolean=true):void {
    this.name=name;this.method=method;
    try{
      const lab=this.app.labBook.open?this.app.experiment:undefined;
      const m=this.app.dimensionMode==='3D'?this.app.spatialMatrix():this.app.matrix;
      this.data=boardInput(m,lab,name);
      this.result=checkBoard(this.data,method);
      this.failure='';
    }catch(err){
      this.data=undefined;this.result=undefined;this.failure=(err as Error).message;
    }
    if(scroll){
      this.scroller.scrollTo({xOffset:0,yOffset:0});
    }
  }
  @Computed get methods():CheckChoice[]{return this.data?checkChoices(this.data):[];}
  @Computed get matrix():string[][]{return this.data?exactRows(this.data.matrix):[];}
  @Computed get title():string{return this.data?this.data.title+'  ·  '+this.matrix.length+' × '+this.matrix[0].length:'';}
  quote():void {
    if(!this.data||!this.result||this.result.error){return;}
    const question=checkQuestion(this.data,this.result);
    if(this.app.labBook.open){this.app.citeExperiment(question);}
    else{
      if(!this.app.draft.trimEnd().endsWith(question)){this.app.citeToDraft(question);}
      if(this.app.saveNow()){this.app.notice='已将验算结果放入提问框。';}
    }
    this.app.checkingMatrix=false;
  }
  @Builder
  table(rows:string[][],key:string){
    Scroll(){
      Column({space:6}){
        ForEach(rows,(row:string[],i:number)=>{
          Row({space:7}){
            ForEach(row,(v:string,j:number)=>{
              Text(v).id(key+'-'+i+'-'+j).fontFamily('monospace').fontSize(15)
                .fontColor(v==='0'?'#91acc1':'#effaff').textAlign(TextAlign.Center)
                .width(this.cellWidth(rows,j)).copyOption(CopyOptions.LocalDevice)
            },(v:string,j:number)=>this.name+this.method+'-'+i+'-'+j+'-'+v)
          }
        },(r:string[],i:number)=>this.name+this.method+'-'+i+'-'+r.join(','))
      }.padding({left:11,right:11,top:6,bottom:6})
        .border({width:{left:2,right:2},color:'#52cfc5',radius:3})
    }.scrollable(ScrollDirection.Horizontal).align(Alignment.Start).width('100%').scrollBar(BarState.Auto)
  }
  cellWidth(rows:string[][],column:number):number {
    let w=48;
    for(const r of rows){w=Math.max(w,r[column].length*10+12);}
    return w;
  }
  @Builder
  line(info:CheckLine,index:number){
    Column({space:9}){
      Text(info.label).fontSize(13).fontColor('#a4cde2').id('check-label-'+index).lineHeight(19)
      if(info.text){
        Text(info.text).fontColor('#e3f3fc').fontSize(16).lineHeight(24).copyOption(CopyOptions.LocalDevice)
          .id('check-text-'+index)
      }else{
        this.table(info.rows,'check-result-'+index)
      }
    }.alignItems(HorizontalAlign.Start).width('100%').padding(16).backgroundColor('#122c43').borderRadius(13)
  }
  @Computed get shortPanel():boolean {return this.app.height<580;}
  @Computed get orderLab():boolean {return this.app.labBook.open && this.app.experiment.id==='order';}
  @Builder
  chooseFactor(){
    Row({space:6}){
      if(!this.shortPanel){Text('选择矩阵').fontColor('#aac7df').fontSize(13)}
      ForEach(['A','B','AB','BA'],(v:string)=>{
        Button(v).id('check-order-'+v).height(29).fontSize(13).borderRadius(8).padding({left:this.shortPanel?11:16,right:this.shortPanel?11:16})
          .fontColor(this.name===v?'#112a3d':'#d2e9fc').backgroundColor(this.name===v?'#96e0ff':'#173950')
          .onClick(()=>this.select(v,this.method))
      })
    }
  }
  @Builder
  summary(){
    if(this.result){
      Column({space:7}){
        Text(this.result.headline).id('check-answer').fontSize(20).fontColor(this.result.error?'#ffb898':'#83eed4')
          .fontWeight(FontWeight.Bold).lineHeight(28)
        Text(this.result.detail).id('check-detail').fontSize(14).fontColor('#d6edf5').lineHeight(22)
      }.padding(this.shortPanel?10:17).alignItems(HorizontalAlign.Start).width('100%').borderRadius(13)
        .linearGradient({angle:100,colors:[['#0d3a45',0],['#16364c',1]]})
    }
  }
  @Builder
  inputTable(){
    if(this.data){
      Row({space:this.shortPanel?6:13}){
        Text(this.data.name+' =').fontSize(this.shortPanel?14:17).fontWeight(FontWeight.Medium).fontColor('#b3daf5')
        Column(){this.table(this.matrix,'check-matrix')}.layoutWeight(1)
      }.padding(this.shortPanel?8:14).width('100%').backgroundColor('#11263c').borderRadius(13)
    }
  }
  build(){
    Column({space:this.shortPanel?6:13}){
      Row({space:12}){
        Button('‹ 返回').id('checks-close').height(30).padding({left:12,right:12}).fontSize(13).borderRadius(9)
          .backgroundColor('#1c3b54').fontColor('#e6f4ff').onClick(()=>{this.app.checkingMatrix=false;})
        Text('矩阵验算').fontSize(19).fontWeight(FontWeight.Bold).fontColor('#f1fbff')
        Blank()
        if(this.shortPanel && this.orderLab){this.chooseFactor()}else{
          Text(this.title).id('check-source').fontSize(12).fontColor('#9bc7db').flexShrink(1)
        }
      }.width('100%')
      if(this.data && this.result){
        if(!this.shortPanel && this.orderLab){
          Row(){this.chooseFactor()}.width('100%')
        }
        Scroll(){
          Row({space:6}){
            ForEach(this.methods,(option:CheckChoice)=>{
              Button(option.title).id('check-'+option.id).height(this.shortPanel?29:33).padding({left:this.shortPanel?8:12,right:this.shortPanel?8:12}).fontSize(this.shortPanel?12:13).borderRadius(9)
                .fontColor(this.method===option.id?'#052e34':'#cfe8fb').backgroundColor(this.method===option.id?'#7de6d0':'#193751')
                .onClick(()=>this.select(this.name,option.id))
            },(option:CheckChoice)=>option.id)
          }
        }.scrollable(ScrollDirection.Horizontal).height(this.shortPanel?31:37).align(Alignment.Start).width('100%').scrollBar(BarState.Auto)
        Scroll(this.scroller){
          Column({space:this.shortPanel?7:12}){
            if(this.shortPanel){
              Row({space:8}){
                Column(){this.inputTable()}.layoutWeight(1)
                Column(){this.summary()}.layoutWeight(1.4)
              }.width('100%').alignItems(VerticalAlign.Top)
            }else{
              this.inputTable()
              this.summary()
            }
            ForEach(this.result.lines,(info:CheckLine,i:number)=>{
              this.line(info,i)
            },(info:CheckLine,i:number)=>this.method+this.name+'-'+i+'-'+info.label)
          }.width('100%').padding({bottom:14})
        }.width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Auto)
        Row({space:10}){
          Text('在本机计算，保留画板当前参数。').fontColor('#abc5d9').fontSize(12).layoutWeight(1)
          Button('引用验算到提问').id('check-cite').height(35).borderRadius(9).fontSize(13)
            .fontColor('#082835').fontWeight(FontWeight.Bold).backgroundColor('#83e6d4').enabled(!this.result.error)
            .onClick(()=>this.quote())
        }.width('100%')
      }else{
        Text(this.failure).fontSize(15).fontColor('#ffbf9e')
      }
    }.alignItems(HorizontalAlign.Start).padding({top:this.shortPanel?10:14,left:18,right:18,bottom:this.shortPanel?9:15}).width('100%').height('100%')
      .backgroundColor('#091b2f').borderRadius(25).clip(true)
  }
}
