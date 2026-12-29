import { LengthMetrics } from '@kit.ArkUI';
import { Theme, PageHeading, Action, Tag } from '../components/Theme';
import { MatrixPreview } from '../components/MatrixPreview';
import { FormulaWeb } from '../components/FormulaWeb';
import { analyze, compact, mathNumber, sameMatrix, experimentFromFields, Counterexample, properties } from '../model/Matrix';
import { cards, TrapCard } from '../model/LearningContent';
import { AppState, appState } from '../store/AppState';

const presets: number[][] = [[2,1,4,2],[1,2,0,1],[3,0,0,3],[1,2,3,4],[0,-1,1,0],[.5,.5,.5,.5],[1,1,0,0],[0,1,0,0],[2,1,0,2],[0,1,1,0],[0,0,0,0]];
const presetNames: string[] = ['奇异降维','非对称剪切','代数中心阵','可逆全秩阵','旋转 90°','正交投影','斜投影','二阶幂零','约旦块','镜面反射','零矩阵'];
const labProperties: string[] = properties.concat(['SPECTRUM']);
const actions: string[] = ['生成非零反例 B (AB = O)','检验非对易律 [A, B] ≠ O','证伪行列式加法分配律','检验逆矩阵穿脱袜顺序','验证西尔维斯特秩不等式','计算特征值与特征方向'];
const filters: string[] = ['全部','空间核与降维','变换复合非对易','行列式仿射测度','逆矩阵','特征系统'];
const categories: string[] = ['all','kernel','commute','det','inverse','spectrum'];
const evidenceNodes: string[] = ['nullspace','composition','det','composition','colspace','eigen'];
const basis: string[] = ['Col(B) ⊆ Null(A)','AB 与 BA 对应两种变换复合次序。','行列式对每一列分别线性。','复合变换的逆按相反次序复合。','像空间的维数受两个因子的秩约束。','特征向量是在矩阵作用下方向保持共线的非零方向。'];

@ComponentV2
struct Trap {
  @Param card: TrapCard = cards[0];
  @Event load: () => void = () => {};
  @Event open: () => void = () => {};
  @Builder
  prose(text:string, bg:string, ink:string, h:number) {
    Text(text).fontSize(14).lineHeight(22).fontColor(ink).width('100%')
      .constraintSize({minHeight:h}).backgroundColor(bg).padding(10).borderRadius(8)
  }
  build() {
    Column({space:12}) {
      Tag({label:this.card.tag,ink:Theme.muted,fill:'#f1f5f9'})
      Text(this.card.title).fontSize(19).fontWeight(FontWeight.Bold).fontColor(Theme.ink)
      this.prose('待检验命题　'+this.card.formula,'#fff1f4','#a32551',60)
      this.prose(this.card.explanation,'#ffffff',Theme.muted,102)
      this.prose(this.card.theorem,'#f1f7ff','#275888',65)
      Row({space:8}) {
        Action({label:'载入推演台计算',small:true,run:this.load})
        Action({label:'调入画板验证 →',fill:Theme.blue,ink:'#ffffff',small:true,run:this.open})
      }
    }.width('100%').alignItems(HorizontalAlign.Start).padding(20).borderRadius(18).backgroundColor('#ffffff')
      .border({width:1,color:this.card===cards[0] ? '#a5d8ff' : Theme.line})
  }
}

@ComponentV2
export struct LibraryView {
  private app: AppState = appState();
  private scroll: Scroller = new Scroller();
  @Local inputs: string[] = ['2.0','1.0','4.0','2.0'];
  @Local result: Counterexample | null = null;
  @Local mode: number = 0;
  @Local elapsed: number = 0;
  @Local error: string = '';
  @Local filter: number = 0;
  aboutToAppear(): void { this.compute(0,false); }
  setMatrix(matrix:number[]): void {
    this.inputs=matrix.map((n:number) => Number.isInteger(n) ? n.toFixed(1) : String(n));
    this.compute(this.mode,false);
  }
  compute(mode:number, record:boolean = true): void {
    this.error='';
    const start=Date.now();
    let r:Counterexample;
    try{r=experimentFromFields(this.inputs,labProperties[mode]);}
    catch {if(record){this.error='请先补全矩阵中的四个数值。';}return;}
    this.mode=mode;
    this.elapsed=Date.now()-start;
    this.result=r;
    if (record && !r.code && (r.matrixB.length===4 || labProperties[mode]==='SPECTRUM')) {
      this.app.backend.context.tracker.recordPhysicalEvent('workbench_action',
        {nodeId:evidenceNodes[mode] ?? 'eigen',detail:JSON.stringify({property:labProperties[mode],matrixA:r.matrixA,matrixB:r.matrixB} as WorkbenchEvidence)});
    }
  }
  private preciseCell(v: number): string { return mathNumber(v); }
  private preciseMatrixLatex(m: number[]): string {
    return '\\begin{pmatrix} ' + this.preciseCell(m[0]) + ' & ' + this.preciseCell(m[1]) + ' \\\\ ' + this.preciseCell(m[2]) + ' & ' + this.preciseCell(m[3]) + ' \\end{pmatrix}';
  }
  proof(r:Counterexample): string {
    if(labProperties[this.mode]==='SPECTRUM'){return r.latex ?? '';}
    if (this.mode===0 && r.product) {
      return 'AB='+analyze(r.matrixA).latex.matrix+this.preciseMatrixLatex(r.matrixB)+'='+analyze(r.product).latex.matrix;
    }
    return '\\begin{gathered} B='+this.preciseMatrixLatex(r.matrixB)+'\\\\[3pt]'+(r.latex ?? '')+'\\end{gathered}';
  }
  send(question:boolean): void {
    const r=this.result;
    if (r) {
      this.app.showSpectrum=labProperties[this.mode]==='SPECTRUM';
      this.app.openStudio(r.matrixA,question ? '请根据这组矩阵解释「'+actions[this.mode]+'」的几何依据。' : '',r.matrixB);
    }
  }
  @Builder
  input(i:number) {
    TextInput({text:this.inputs[i]}).id('library-matrix-'+i).enterKeyType(EnterKeyType.Next)
      .onSubmit(()=>this.getUIContext().getFocusController().requestFocus('library-matrix-'+((i+1)%4))).width(77).height(38).fontSize(16).fontFamily('monospace').fontColor('#0369a1')
      .accessibilityText('矩阵元素 '+['a','b','c','d'][i]).textAlign(TextAlign.Center).borderRadius(8)
      .backgroundColor('#ffffff').border({width:1,color:'#c4d3e5'}).onChange((value:string) => {
        if (value===this.inputs[i]) { return; }
        const next=this.inputs.slice(); next[i]=value; this.inputs=next; this.error='';
        if(next.every((v:string)=>/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))){this.compute(this.mode,false);}
      })
  }
  @Builder
  editor() {
    Column({space:12}) {
      Text('待测矩阵 A 的参数').fontSize(14).fontColor(Theme.muted)
      Row({space:6}) {
        Text('(').fontSize(48).fontColor('#94a3b8')
        Column({space:6}) {
          Row({space:7}) { this.input(0); this.input(1) }
          Row({space:7}) { this.input(2); this.input(3) }
        }
        Text(')').fontSize(48).fontColor('#94a3b8')
      }
      Flex({wrap:FlexWrap.Wrap,alignItems:ItemAlign.Center,space:{main:LengthMetrics.vp(6),cross:LengthMetrics.vp(6)}}) {
        Text('快速预设').fontSize(12).fontColor(Theme.muted)
        ForEach(presetNames,(name:string,i:number) => {
          Action({label:name,small:true,fill:sameMatrix(presets[i],this.inputs.map(Number)) ? '#d9f2ff' : Theme.paper,run:() => this.setMatrix(presets[i])})
        })
      }
      Flex({wrap:FlexWrap.Wrap,space:{main:LengthMetrics.vp(7),cross:LengthMetrics.vp(8)}}) {
        ForEach(actions,(label:string,i:number) => {
          Action({label:label,fill:this.mode===i ? Theme.blue : Theme.paper,
            ink:this.mode===i ? '#ffffff' : Theme.ink,run:() => this.compute(i)})
        })
      }
    }.alignItems(HorizontalAlign.Start).width(this.app.width<880 ? '100%' : '49%')
  }
  @Builder
  output() {
    Column({space:12}) {
      Text('代数证伪与定理证明输出台').fontWeight(FontWeight.Medium).fontSize(13).fontColor(Theme.muted)
      if(this.result){MatrixPreview({matrix:this.result.matrixA,reference:this.result.matrixB})}
      if (this.error || this.result?.code) {
        Text(this.error || (this.result?.detail ?? '')).fontSize(14).fontColor('#b45309')
        if(this.result){Row({space:8}){Action({label:'调入画板',run:()=>this.send(false)});Action({label:'向助教提问',run:()=>this.send(true)})}}
        if (this.result?.suggestedSingular) {
          FormulaWeb({latex:'A_{*}='+analyze(this.result!.suggestedSingular!).latex.matrix})
          Action({label:'应用最近奇异矩阵并验证',run:() => {
            this.setMatrix(this.result!.suggestedSingular!); this.compute(0);
          }})
        }
      } else if (this.result) {
        Row() {
          Text(labProperties[this.mode]==='SPECTRUM' ? '特征多项式与特征方向' : '✓ 代数反例与充要条件推导成功').fontSize(14).fontWeight(FontWeight.Bold).fontColor(Theme.blue)
          Blank()
          Tag({label:this.elapsed===0 ? '耗时 < 1 ms' : '耗时 '+this.elapsed+' ms',ink:'#15803d',fill:'#ecfdf5'})
        }.width('100%')
        FormulaWeb({latex:this.proof(this.result),cardHeight:this.mode===0 ? 78 : 100})
        if (this.mode===0) {
          Text('矩阵元素按需保留有效数字。乘积残差 ‖AB‖F = '+compact(this.result.residual ?? 0))
            .fontSize(12).fontColor(Theme.muted)
        }
        Text(labProperties[this.mode]==='SPECTRUM' ? this.result.detail : '几何定理依据　'+basis[this.mode]).fontSize(14).fontColor(Theme.muted)
        Flex({wrap:FlexWrap.Wrap,space:{main:LengthMetrics.vp(8),cross:LengthMetrics.vp(6)}}) {
          Action({label:'向助教发起反例推演辩论 →',fill:'#5145ce',ink:'#ffffff',run:() => this.send(true)})
          Action({label:'调入画板观察几何状态',run:() => this.send(false)})
        }
      } else {
        Text('选择推演动作，查看当前矩阵的计算结果。').fontSize(15).fontColor(Theme.muted)
      }
    }.width(this.app.width<880 ? '100%' : '49%').alignItems(HorizontalAlign.Start)
      .padding(18).borderRadius(12).backgroundColor(Theme.paper).border({width:1,color:Theme.line})
  }
  build() {
    Scroll(this.scroll) {
      Column({space:22}) {
        PageHeading({title:'概念误解与反例推演实验室',subtitle:'改变矩阵参数，观察单位圆的像，用反例检验代数命题。',badge:''})
        Column({space:14}) {
          Row({space:8}) {
            Tag({label:'✦ 严谨代数证伪实验室'})
            Tag({label:'二阶矩阵 · 实时计算',ink:'#147364',fill:'#eff9f5'})
          }
          Text('输入任意二阶矩阵 A，由代数引擎严格生成反例、李括号与充要条件推导')
            .fontSize(18).fontWeight(FontWeight.Bold).fontColor(Theme.ink)
          Flex({direction:this.app.width<880 ? FlexDirection.Column : FlexDirection.Row,
            justifyContent:FlexAlign.SpaceBetween,space:{main:LengthMetrics.vp(12)}}) { this.editor(); this.output() }
        }.width('100%').alignItems(HorizontalAlign.Start).padding(this.app.width<760 ? 16 : 26).shadow({radius:18,color:'#110e2337',offsetY:5})
          .borderRadius(18).backgroundColor('#ffffff').border({width:1,color:Theme.line})
        Flex({wrap:FlexWrap.Wrap,space:{main:LengthMetrics.vp(8),cross:LengthMetrics.vp(6)}}) {
          ForEach(filters,(name:string,i:number) => {
            Button(name+' ('+cards.filter((c:TrapCard)=>i===0 || c.category===categories[i]).length+')').fontSize(13).height(32).fontColor(this.filter===i ? Theme.blue : Theme.muted)
              .backgroundColor(this.filter===i ? '#e0f2fe' : Theme.paper)
              .border({width:1,color:this.filter===i ? Theme.ice : Theme.line}).hoverEffect(HoverEffect.Highlight).onClick(() => { this.filter=i; })
          })
        }
        GridRow({columns:this.app.width>=1120 ? 3 : this.app.width>=760 ? 2 : 1,gutter:16}) {
          ForEach(cards.filter((card:TrapCard) => this.filter===0 || card.category===categories[this.filter]),(card:TrapCard) => {
            GridCol() {
              Trap({card:card,load:() => {
                this.inputs=card.matrix.map(compact);this.compute(labProperties.indexOf(card.property));this.scroll.scrollEdge(Edge.Top);
              },open:() => {this.app.showSpectrum=card.property==='SPECTRUM';this.app.openStudio(card.matrix);}})
            }
          },(card:TrapCard) => card.title)
        }
      }.width('94%').constraintSize({maxWidth:1280}).alignItems(HorizontalAlign.Start).padding({top:16,bottom:32})
    }.width('100%').height('100%').align(Alignment.Top)
  }
}
interface WorkbenchEvidence { property:string; matrixA:number[]; matrixB:number[]; }
