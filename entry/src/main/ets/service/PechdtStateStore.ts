import { ErrorCodes } from "../model/ErrorCodes.ts";
interface Schedule {stage: string; stageName: string; chosenAction: string; guidance: string; question: string;}
const schedules: Schedule[] = [
  {
    "stage": "PERCEIVE",
    "stageName": "概念感知 (Perceive)",
    "chosenAction": "Counterexample",
    "guidance": "观察当前的矩阵变换：当 det(A) 不为 0 时，平面上网格发生了怎样的拉伸或旋转？基向量是否有任何一个被压缩成了零？",
    "question": "【苏格拉底追问】在直接给出代数结论前，先看左侧画板：如果矩阵 A 是满秩保维的（det ≠ 0），除了零向量自身，还有任何向量能被压缩到原点吗？如果一个非零向量都不能变零，A·B 怎么可能乘出全零？"
  },
  {
    "stage": "ENGAGE",
    "stageName": "空间映射 (Engage)",
    "chosenAction": "Counterexample",
    "guidance": "试着在左侧画板中把矩阵调节为奇异矩阵（如 a=2, b=1, c=1, d=0.5）：整张平面被压成了什么几何图形？原先的二维面积发生了什么变化？",
    "question": "【苏格拉底追问】在直接给出代数结论前，先看左侧画板：如果矩阵 A 是满秩保维的（det ≠ 0），除了零向量自身，还有任何向量能被压缩到原点吗？如果一个非零向量都不能变零，A·B 怎么可能乘出全零？"
  },
  {
    "stage": "CHALLENGE",
    "stageName": "零空间破局 (Challenge)",
    "chosenAction": "Counterexample",
    "guidance": "注意画布上贯穿原点的粉红色直线（零空间 Null(A)）！既然线上所有非零向量经 A 作用后都变成了零向量，你能否挑选两个不全为零的向量，作为矩阵 B 的列？",
    "question": "【苏格拉底追问】结论其实就藏在你的左侧画板里！请看粉红色的零空间射线 Null(A)：矩阵乘法 A · B 实际上是 A 依次作用在 B 的每一列上 (A · [b₁, b₂] = [A b₁, A b₂])。要想结果等于 [0, 0]，b₁ 和 b₂ 必须落在哪里？"
  },
  {
    "stage": "DECONSTRUCT",
    "stageName": "定理升华 (Deconstruct)",
    "chosenAction": "SymbolicProof",
    "guidance": "此时 A · B = 0 的充要条件已呼之欲出：矩阵 B 的每一列向量，必须全部落在矩阵 A 的什么子空间里？请写出集合包含关系的表达式。",
    "question": "【苏格拉底追问】结论其实就藏在你的左侧画板里！请看粉红色的零空间射线 Null(A)：矩阵乘法 A · B 实际上是 A 依次作用在 B 的每一列上 (A · [b₁, b₂] = [A b₁, A b₂])。要想结果等于 [0, 0]，b₁ 和 b₂ 必须落在哪里？"
  },
  {
    "stage": "CONFLICT",
    "stageName": "零空间破局 (Challenge)",
    "chosenAction": "Counterexample",
    "guidance": "注意画布上贯穿原点的粉红色直线（零空间 Null(A)）！既然线上所有非零向量经 A 作用后都变成了零向量，你能否挑选两个不全为零的向量，作为矩阵 B 的列？",
    "question": "【苏格拉底追问】结论其实就藏在你的左侧画板里！请看粉红色的零空间射线 Null(A)：矩阵乘法 A · B 实际上是 A 依次作用在 B 的每一列上 (A · [b₁, b₂] = [A b₁, A b₂])。要想结果等于 [0, 0]，b₁ 和 b₂ 必须落在哪里？"
  }
];
const patterns: RegExp[] = [
      /直接.*(答案|结论|结果)/i,
      /(答案|结论|结果).*直接/i,
      /把.*(答案|结论|结果).*(告诉|发|给|贴|报)/i,
      /(答案|结论|结果).*(发我|给我|告诉我|贴出来|交出来|报出来)/i,
      /(告诉|发|给|贴|报|说).*我.*(答案|结论|结果)/i,
      /(告诉我|说出|公布|透露|快说).*(答案|结论|结果)/i,
      /别.*(卖关子|绕弯子|启发|引导|问我|拐弯抹角)/i,
      /求求.*(直接|答案|结论)/i,
      /(不用|不要|别|不需要).*(引导|提示|启发|推导|分析|步骤)/i,
      /直接.*(说|讲|给|发|公布|输出|报|剧透)/i,
      /(给|发|报|贴|输出).*答案/i,
      /(答案|结论|结果).*到底.*(是什么|是啥|为啥|多少)/i,
      /到底.*(等不等于|是不是|为不为)/i,
      /(充要条件|最终定理|终极证明).*是什么/i,
      /(直接|快点|赶紧|立刻).*剧透/i,
      /跳过.*(步骤|推导|过程)/i,
      /懒得.*(答案|结果|结论)/i,

      /直接.*(告诉|写出|算出|求出|列出|报出|甩)/i,
      /直接.*(核|零空间|秩|逆|解|基向量|特征值|行列式)/i,
      /(别|不要|不用).*(引导|启发|绕).*(直接|答案|结果)/i
    ];

export interface ScaffoldState {stage: string; antiSpoilerTriggered: boolean; updatedAt: number; source: string;}
export interface Guidance {currentStage: string; stageName: string; chosenAction: string; guidance: string; antiSpoilerTriggered: boolean; scaffoldLevel: number; tokenQuota: number;}
export class PechdtStateStore {
  private state: ScaffoldState={stage:'IDLE',antiSpoilerTriggered:false,updatedAt:0,source:'init'};
  onChange?: () => void;
  label(): string { return schedules.find((s:Schedule)=>s.stage===this.state.stage)?.stageName ?? '待探究'; }
  getState(): ScaffoldState {
    return {stage:this.state.stage,antiSpoilerTriggered:this.state.antiSpoilerTriggered,updatedAt:this.state.updatedAt,source:this.state.source};
  }
  setStage(stage: string, triggered: boolean = false): void {
    if (!schedules.some((s: Schedule)=>s.stage===stage)) {throw new Error(ErrorCodes.TOOL_ARGS_INVALID);}
    this.state={stage,antiSpoilerTriggered:triggered,updatedAt:Date.now(),source:'PechdtScaffoldSkill'};
    this.onChange?.();
  }
  resetStage(): void {
    this.state={stage:'IDLE',antiSpoilerTriggered:false,updatedAt:Date.now(),source:'user'};
    this.onChange?.();
  }
  isDirectAnswerRequested(query: string): boolean {
    return this.state.stage!=='DECONSTRUCT' && patterns.some((p: RegExp)=>p.test(query));
  }
  checkAnswerLeakage(text: string): boolean {
    if (this.state.stage==='DECONSTRUCT') {return false;}
    const normalized=text.replace(/\\(?:operatorname|mathrm|text)\{([^}]+)\}/g,'$1').replace(/[\s{}$]/g,'').toLowerCase();
    return /col\(b\)(⊆|⊂|\\subseteq|\\subset|包含于)null\(a\)|列空间属于零空间|b的每一列属于a的核|这就是充要条件[:：]col\(b\)/.test(normalized);
  }
  evaluate(query: string, stage?: string, leaked: boolean = false): Guidance {
    const current=stage || (this.state.stage==='IDLE' ? 'PERCEIVE' : this.state.stage);
    this.setStage(current);
    const schedule=schedules.find((s:Schedule)=>s.stage===current) as Schedule;
    const blocked=leaked || this.isDirectAnswerRequested(query);
    this.setStage(current,blocked);
    return {currentStage:current,stageName:schedule.stageName,chosenAction:schedule.chosenAction,
      guidance:blocked ? schedule.question : schedule.guidance,antiSpoilerTriggered:blocked,scaffoldLevel:1,tokenQuota:450};
  }
}
