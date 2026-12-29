import type { PersistencePort } from "../model/Types.ts";

export interface Concept {id: string; label: string; tier: number; prereqs: string[];}
export const concepts: Concept[] = [
  {
    "id": "basis",
    "label": "基底向量与线性组合",
    "tier": 1,
    "prereqs": []
  },
  {
    "id": "linear_indep",
    "label": "线性相关性与空间维数",
    "tier": 2,
    "prereqs": [
      "basis"
    ]
  },
  {
    "id": "transform",
    "label": "空间仿射映射与矩阵表示",
    "tier": 2,
    "prereqs": [
      "basis"
    ]
  },
  {
    "id": "composition",
    "label": "矩阵复合与非对易李括号",
    "tier": 3,
    "prereqs": [
      "linear_indep",
      "transform"
    ]
  },
  {
    "id": "det",
    "label": "行列式与有向面积测度",
    "tier": 3,
    "prereqs": [
      "transform"
    ]
  },
  {
    "id": "nullspace",
    "label": "奇异降维与空间核 Null(A)",
    "tier": 4,
    "prereqs": [
      "composition",
      "det"
    ]
  },
  {
    "id": "colspace",
    "label": "列空间与秩-零度定理",
    "tier": 4,
    "prereqs": [
      "det",
      "nullspace"
    ]
  },
  {
    "id": "sys_linear_eq",
    "label": "线性方程组解集与仿射流形",
    "tier": 4,
    "prereqs": [
      "colspace"
    ]
  },
  {
    "id": "eigen",
    "label": "特征系统与不变方向流形",
    "tier": 5,
    "prereqs": [
      "nullspace",
      "colspace"
    ]
  },
  {
    "id": "diagonal",
    "label": "正交相似对角化",
    "tier": 5,
    "prereqs": [
      "eigen"
    ]
  },
  {
    "id": "ortho",
    "label": "正交投影与最小二乘",
    "tier": 5,
    "prereqs": [
      "basis"
    ]
  },
  {
    "id": "svd",
    "label": "奇异值分解 (SVD)",
    "tier": 6,
    "prereqs": [
      "diagonal",
      "ortho"
    ]
  }
];

export interface Evidence {timestamp: number; nodeId: string; type: string; detail: string;}
export interface Profile {version: number; lastUpdated: number; mastered: string[]; learning: string[]; evidenceChain: Evidence[];}
export interface PhysicalEvent {nodeId?: string; detail?: string; rank?: number; nullity?: number; x?: number; y?: number;}
export interface MasterySummary {masteredCount: number; totalNodes: number; stageLabel: string;}
function initialProfile(): Profile {
  return {version:2,lastUpdated:Date.now(),mastered:['basis','transform'],learning:['det','nullspace'],evidenceChain:[]};
}
function known(id: string): boolean { return concepts.some((n:Concept)=>n.id===id); }
function validIds(ids: string[]): boolean { return Array.isArray(ids) && ids.every(known); }

export class CognitiveTracker {
  onChange?: () => void;
  getMasterySummary(): MasterySummary {
    const count = this.current.mastered.length;
    return {masteredCount: count, totalNodes: concepts.length,
      stageLabel: count >= 10 ? '融会贯通' : count >= 7 ? '深层洞悉' : count >= 4 ? '系统进阶' : '初窥门径'};
  }
  private current: Profile=initialProfile();
  private storage?: PersistencePort;
  constructor(storage?: PersistencePort) {
    this.storage=storage;
    const raw=storage?.getItem('wenju_cognitive_profile_v2');
    if (raw) {
      const p=JSON.parse(raw) as Profile;
      if (!p || p.version!==2 || !validIds(p.mastered) || !validIds(p.learning) || !Array.isArray(p.evidenceChain) ||
          !p.evidenceChain.every((e:Evidence)=>e && known(e.nodeId) && typeof e.type==='string' && typeof e.detail==='string' && Number.isFinite(e.timestamp))) {
        throw new Error('认知档案格式无效');
      }
      p.evidenceChain=p.evidenceChain.slice(0,50);
      p.learning=p.learning.filter((id:string)=>!p.mastered.includes(id));
      this.current=p;
    }
  }
  get profile(): Profile { return JSON.parse(JSON.stringify(this.current)) as Profile; }
  getNodeStates(): Map<string,string> {
    const states=new Map<string,string>();
    for (const n of concepts) {
      const available=this.current.learning.includes(n.id) || n.prereqs.every((p:string)=>this.current.mastered.includes(p));
      states.set(n.id,this.current.mastered.includes(n.id) ? 'mastered' : available ? 'learning' : 'locked');
    }
    return states;
  }
  recordPhysicalEvent(type: string, event: PhysicalEvent = {}): boolean {
    let id=event.nodeId || '', learning='';
    switch (type) {
      case 'matrix_singular_detected': id='det'; learning='nullspace'; break;
      case 'basis_dragged': id='basis'; break;
      case 'probe_kernel_hit':
      case 'kernel_vector_verified': id='nullspace'; learning='colspace'; break;
      case 'counterexample_constructed': id='composition'; break;
      case 'rank_nullity_verified': id='colspace'; learning='sys_linear_eq'; break;
      case 'manual_node_mastered':
      case 'workbench_action':
      case 'agent_concept_explored': break;
      default: return false;
    }
    if (!known(id)) { return false; }
    const next=this.profile;
    if (type==='agent_concept_explored') { learning=id; }
    else if (!next.mastered.includes(id)) { next.mastered.push(id); }
    if (learning && !next.mastered.includes(learning) && !next.learning.includes(learning)) { next.learning.push(learning); }
    next.learning=next.learning.filter((p:string)=>!next.mastered.includes(p));
    next.lastUpdated=Date.now();
    next.evidenceChain.unshift({timestamp:next.lastUpdated,nodeId:id,type,detail:event.detail || JSON.stringify(event)});
    next.evidenceChain=next.evidenceChain.slice(0,50);
    this.save(next);
    return true;
  }
  revisit(id:string):void {
    if(!known(id)){throw new Error('未知概念');}
    const next=this.profile;
    next.mastered=next.mastered.filter((n:string)=>n!==id);
    if(!next.learning.includes(id)){next.learning.push(id);}
    next.lastUpdated=Date.now();
    next.evidenceChain.unshift({timestamp:next.lastUpdated,nodeId:id,type:'manual_review',detail:'学习者选择重新探究此概念。'});
    next.evidenceChain=next.evidenceChain.slice(0,50);
    this.save(next);
  }
  resetProfile(): void { this.save(initialProfile()); }
  private save(profile: Profile): void {
    this.storage?.setItem('wenju_cognitive_profile_v2',JSON.stringify(profile));
    this.current=profile;
    this.onChange?.();
  }
}
