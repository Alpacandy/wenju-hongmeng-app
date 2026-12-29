import {AppState,appState} from '../store/AppState';
import {Theme,Tag,Action} from './Theme';
import {analyze,compact,displayNumber,sameMatrix,MatrixFacts} from '../model/Matrix';
import {Preset,presets,spacePresets,determinant3} from '../model/StudioGeometry';
@ComponentV2
export struct ToolboxDrawer {
  @Local app:AppState=appState();
  @Local fields:string[]=[];
  @Local spatialFields:string[]=[];
  private spatialEditing:number=-1;
  private spaceTimer:number=-1;
  private matrixTimer:number=-1;
  aboutToAppear():void{this.sync();this.syncSpace();}
  aboutToDisappear():void{clearTimeout(this.spaceTimer);clearTimeout(this.matrixTimer);}
  private commitSpaceNow(cells:string[]):void{
    if(cells.every((s:string)=>/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s.trim()))){
      this.app.setSpatialMatrix(cells.map(Number));
    }
  }
  private commitMatrixCell(idx:number,s:string):void{
    if(s.trim()!=='' && Number.isFinite(Number(s)) && this.app.matrix[idx]!==Number(s)){
      const m=this.app.matrix.slice();m[idx]=Number(s);
      try {this.app.applyMatrix(m);} catch(err) {this.app.notice=(err as Error).message;this.sync();}
    }
  }
  @Monitor('app.spaceMatrix') spaceMatrixChanged():void{
    if(this.spatialEditing<0){this.syncSpace();}
  }
  syncSpace():void{this.spatialFields=this.app.spatialMatrix().map((v:number)=>String(v));}
  @Builder
  spatialEditor(){
    Column({space:12}){
      Text('三维线性变换').fontSize(20).fontWeight(FontWeight.Bold).fontColor(Theme.ink)
      Text('每一列给出一个基向量变换后的坐标，支持 Enter 键顺次切换。').fontSize(13).fontColor(Theme.muted)
      ForEach([0,1,2],(r:number)=>{
        Row({space:8}){
          ForEach([0,1,2],(c:number)=>{
            TextInput({text:this.spatialFields[3*r+c]}).id('space-matrix-'+(3*r+c)).width(76).height(35)
              .fontFamily('monospace').textAlign(TextAlign.Center).backgroundColor('#eff6fa')
              .border({width:1,color:Theme.line,radius:6}).enterKeyType(EnterKeyType.Next)
              .onSubmit(()=>{
                clearTimeout(this.spaceTimer);
                this.commitSpaceNow(this.spatialFields);
                try{this.getUIContext().getFocusController().requestFocus('space-matrix-'+((3*r+c+1)%9));}
                catch{}
              })
              .onFocus(()=>{this.spatialEditing=3*r+c;})
              .onChange((value:string)=>{
                const idx=3*r+c;
                if(this.spatialEditing!==idx || value===this.spatialFields[idx]){return;}
                const cells=this.spatialFields.slice();cells[idx]=value;this.spatialFields=cells;
                clearTimeout(this.spaceTimer);
                this.spaceTimer=setTimeout(()=>{this.commitSpaceNow(this.spatialFields);},180);
              })
              .onBlur(()=>{clearTimeout(this.spaceTimer);this.commitSpaceNow(this.spatialFields);this.spatialEditing=-1;this.syncSpace();})
          })
        }
      })
      Text('det(A) = '+compact(determinant3(this.app.spatialMatrix()))).id('space-det')
        .fontColor(determinant3(this.app.spatialMatrix())<0 ? '#c2410c' : Theme.blue).fontWeight(FontWeight.Medium)
      Flex({wrap:FlexWrap.Wrap}){
        ForEach(spacePresets,(p:Preset)=>{
          Button(p.label).id('space-preset-'+p.id).margin(3).fontSize(13).height(32)
            .backgroundColor(sameMatrix(this.app.spatialMatrix(),p.values) ? Theme.blue : Theme.navy)
            .onClick(()=>{this.spatialEditing=-1;this.app.setSpatialMatrix(p.values);this.syncSpace();})
        })
      }
    }.width('100%').padding(16).alignItems(HorizontalAlign.Start)
  }
  private editing:number=-1;
  @Local guide:string='';
  @Monitor('app.matrix') matrixChanged():void{
    const m=this.app.matrix;
    if(this.fields.length!==4 || this.fields.some((v:string,i:number)=>!v.trim() || Number(v)!==m[i])){this.sync();}
  }
  sync():void {this.fields=this.app.matrix.map((v:number)=>String(v));}
  async preset(p:Preset,prompt:string=''):Promise<void>{
    this.guide='';
    try{
      await this.app.transform(p.values,300,'');
      this.getUIContext().animateTo({duration:180},()=>{this.guide=prompt;});
    }catch(err){if((err as Error).message!=='画布变换已中断'){this.app.notice=(err as Error).message;}}
  }
  @Builder
  field(i:number){
    Column({space:3}){
      Text(['A (E₁X)','B (E₂X)','C (E₁Y)','D (E₂Y)'][i]).fontColor(Theme.muted).fontSize(11)
      TextInput({text:this.fields[i]}).id('matrix-'+i).width(101).height(30).padding(3).fontSize(15).fontFamily('monospace')
        .backgroundColor(Color.White).textAlign(TextAlign.Center).border({width:1,color:Theme.line,radius:6})
        .enterKeyType(EnterKeyType.Next).onSubmit(()=>{
          clearTimeout(this.matrixTimer);
          this.commitMatrixCell(i,this.fields[i]);
          try{this.getUIContext().getFocusController().requestFocus('matrix-'+((i+1)%4));}
          catch(err){this.app.notice='无法切换矩阵元素 · '+(err as Error).message;}
        })
        .onFocus(()=>{this.editing=i;})
        .onChange((s:string)=>{
          if(this.editing!==i || s===this.fields[i]){return;}
          const f=this.fields.slice();f[i]=s;this.fields=f;
          clearTimeout(this.matrixTimer);
          this.matrixTimer=setTimeout(()=>{this.commitMatrixCell(i,s);},180);
        })
        .onBlur(()=>{clearTimeout(this.matrixTimer);this.commitMatrixCell(i,this.fields[i]);this.editing=-1;this.sync();})
    }
  }
  @Computed get facts():MatrixFacts{return analyze(this.app.matrix);}
  @Builder
  metric(name:string,index:number){
    Row(){Text(name).fontColor(Theme.muted).fontSize(13);Blank();Text(index===0 ? displayNumber(this.facts.det) : index===1 ? String(this.facts.rank) : String(this.facts.nullity)).id('matrix-metric-'+index).fontColor(Theme.blue).fontWeight(FontWeight.Bold)}
      .width('100%').height(32).padding({left:12,right:12}).borderRadius(7).backgroundColor(Theme.paper)
  }
  @Builder
  experiment(idx:number,text:string){
    Button('✦   '+text,{type:ButtonType.Normal}).width('100%').height(41).fontSize(13).fontColor(Theme.ink)
      .borderRadius(9).backgroundColor(Theme.paper).border({width:1,color:Theme.line}).onClick(()=>this.preset(presets[idx],text))
  }
  build(){
    Stack({alignContent:Alignment.End}){
      Column().width('100%').height('100%').backgroundColor('#550d1726').onClick(()=>{this.app.drawerOpen=false;})
      Column(){
        Row(){
          Text('矩阵算子与实验工具箱').fontSize(16).fontWeight(FontWeight.Bold).fontColor(Theme.ink);Blank()
          Button('×').id('close-toolbox').height(32).width(32).padding(0).backgroundColor(Theme.paper).fontColor(Theme.muted)
            .keyboardShortcut(FunctionKey.ESC,[],()=>{this.app.drawerOpen=false;}).onClick(()=>{this.app.drawerOpen=false;})
        }.width('100%').height(66).padding({left:24,right:24}).border({width:{bottom:1},color:Theme.line})
        Scroll(){
          Column({space:17}){
            if(this.app.dimensionMode==='3D'){this.spatialEditor()}else{
            Column({space:10}){
              Row(){
                Tag({label:'变换矩阵 · AFFINE MATRIX A'});Blank()
                Tag({label:['零空间坍缩','奇异降维','满秩同构'][analyze(this.app.matrix).rank]+' rank(A)='+analyze(this.app.matrix).rank,
                  fill:analyze(this.app.matrix).rank===2 ? '#ecfdf5' : '#fdf2f8',ink:analyze(this.app.matrix).rank===2 ? Theme.emerald : Theme.pink})
              }.width('100%')
              Row({space:7}){
                Text('(').fontSize(42).fontColor(Theme.muted)
                Column({space:5}){this.field(0);this.field(2)}
                Column({space:5}){this.field(1);this.field(3)}
                Text(')').fontSize(42).fontColor(Theme.muted)
              }.padding(8).borderRadius(12).backgroundColor(Theme.paper)
              this.metric('行列式 det(A)',0)
              this.metric('空间秩 rank(A)',1)
              this.metric('零化度 nullity(A)',2)
              Text('数值计算采用相对容差。若行列式的两项近乎抵消，判秩结果可能受舍入影响。')
                .fontSize(11).lineHeight(16).fontColor(Theme.muted).width('100%')
              Flex({wrap:FlexWrap.Wrap}){
                ForEach(presets,(p:Preset)=>{
                  Button(p.label,{type:ButtonType.Normal}).id('preset-'+p.id).fontSize(12).height(29).borderRadius(6).padding({left:9,right:9}).margin(2)
                    .fontColor(sameMatrix(this.app.matrix,p.values) ? '#ffffff' : Theme.ink)
                    .backgroundColor(sameMatrix(this.app.matrix,p.values) ? Theme.blue : Theme.paper).onClick(()=>this.preset(p))
                })
              }
              Text(this.oracle()).id('oracle').fontColor(analyze(this.app.matrix).rank===2 ? Theme.blue : Theme.pink)
                .fontSize(13).lineHeight(20).width('100%').padding(10).borderRadius(8).backgroundColor(Theme.paper)
              if(this.app.reference.length===4){Text('反例矩阵 B = ['+this.app.reference.map(compact).join(', ')+']').fontSize(13).fontColor(Theme.blue)}
            }.padding(16).width('100%').alignItems(HorizontalAlign.Start).borderRadius(16).border({width:1,color:Theme.line})
            Text('典型代数实验包').fontColor(Theme.muted).fontSize(13).margin({top:12})
            this.experiment(3,'构造奇异降维态 (Ker A ≠ {0})')
            this.experiment(1,'观察基底剪切与等积变形')
            this.experiment(5,'验证镜面反射与行列式负号')
            if(this.guide){Action({label:'请助教引导本实验 →',fill:Theme.blue,ink:'#ffffff',run:()=>{
              this.app.drawerOpen=false;this.app.submit('请引导我通过画板完成实验：'+this.guide,[]);
            }})}
            }
          }.alignItems(HorizontalAlign.Start).padding(22).width('100%').align(Alignment.TopStart)
        }.layoutWeight(1).width('100%').align(Alignment.TopStart)
      }.width(Math.min(440,this.app.width)).height('100%').backgroundColor(Color.White).transition(TransitionEffect.translate({x:440}))
    }.width('100%').height('100%')
  }
  oracle():string {
    const f=analyze(this.app.matrix);
    if(f.rank===2){return 'Null(A) = {0}。只有零向量映射到原点。';}
    if(!f.rank){return 'Null(A) = ℝ²。整个平面映射到原点。';}
    return '★ 一维零空间   Null(A) = Span{['+f.nullBasis[0].map(compact).join(', ')+']ᵀ}。这条直线上的向量均映射到原点。';
  }
}
