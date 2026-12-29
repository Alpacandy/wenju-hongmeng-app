import { ErrorCodes } from '../model/ErrorCodes.ts';
import { failure, ServiceError } from '../model/Types.ts';
import type { ToolArgs, ToolOutcome } from '../model/Types.ts';
import type { JsonSchema, SkillSchema } from './SkillSchemas.ts';

export interface Skill {
  schema: SkillSchema;
  requiresCanvas: boolean;
  readOnly?: boolean;
  concurrentSafe?: boolean;
  writes(args: ToolArgs): boolean;
  execute(args: ToolArgs): Promise<ToolOutcome>;
}
export type Middleware = (skill: Skill, args: ToolArgs, next: () => Promise<ToolOutcome>) => Promise<ToolOutcome>;
export interface ToolMetrics {calls: number; errors: number; elapsedMs: number;}

function valid(value: Object | null, schema: JsonSchema): boolean {
  if(schema.anyOf && !schema.anyOf.some((choice:JsonSchema)=>valid(value,choice))){return false;}
  if(!schema.type){
    if(schema.required){
      if(!value || typeof value!=='object' || Array.isArray(value)){return false;}
      const keys=Object.keys(value);return schema.required.every((k:string)=>keys.includes(k));
    }
    return !!schema.anyOf;
  }
  switch (schema.type) {
    case 'string': return typeof value==='string' && (!schema.enum || schema.enum.includes(value)) &&
      value.length<=(schema.maxLength??Infinity) && (!schema.pattern || new RegExp(schema.pattern).test(value));
    case 'number': return typeof value==='number' && Number.isFinite(value);
    case 'integer': return typeof value==='number' && Number.isSafeInteger(value);
    case 'boolean': return typeof value==='boolean';
    case 'array': {
      if (!Array.isArray(value) || value.length<(schema.minItems ?? 0) || value.length>(schema.maxItems ?? Infinity)) {return false;}
      const items=schema.items;
      return !items || value.every((v:Object)=>valid(v,items));
    }
    case 'object': {
      if (!value || typeof value!=='object' || Array.isArray(value)) {return false;}
      const fields=new Map<string,Object>(Object.entries(value));
      if (!(schema.required || []).every((key:string)=>fields.has(key))) {return false;}
      for (const pair of Object.entries(schema.properties || {})) {
        if (fields.has(pair[0]) && !valid(fields.get(pair[0]) as Object,pair[1] as JsonSchema)) {return false;}
      }
      return true;
    }
    default: return false;
  }
}

export class ToolRegistry {
  private tools: Map<string,Skill>=new Map();
  private chain: Middleware[]=[];
  private counts: Map<string,ToolMetrics>=new Map();
  register(skill: Skill): void {
    if (this.tools.has(skill.schema.name)) {throw new ServiceError(ErrorCodes.SKILL_LOAD_FAILED,'工具名称重复');}
    this.tools.set(skill.schema.name,skill);
  }
  list(): Skill[] {return Array.from(this.tools.values());}
  get(name: string): Skill | undefined {return this.tools.get(name);}
  use(middleware: Middleware): void {this.chain.push(middleware);}
  _validateArgs(name: string, args: ToolArgs): boolean {
    const skill=this.get(name);
    return !!skill && valid(args,skill.schema.parameters);
  }
  metrics(name: string): ToolMetrics {
    const m=this.counts.get(name);
    return {calls:m?.calls || 0,errors:m?.errors || 0,elapsedMs:m?.elapsedMs || 0};
  }
  async call(name: string, args: ToolArgs): Promise<ToolOutcome> {
    const start=Date.now(), skill=this.get(name);
    let result: ToolOutcome;
    try {
      if (!skill || !this._validateArgs(name,args)) {result=failure(ErrorCodes.TOOL_ARGS_INVALID);}
      else {
        const invoke=(i:number):Promise<ToolOutcome>=> i===this.chain.length ? skill.execute(args) :
          this.chain[i](skill,args,()=>invoke(i+1));
        result=await invoke(0);
      }
    } catch (error) {
      const e=error as ServiceError;
      result=failure(e.code || ErrorCodes.EXECUTION_EXCEPTION,e.message);
    }
    const m=this.metrics(name);
    m.calls++; if (result.status==='error') {m.errors++;} m.elapsedMs+=Date.now()-start;
    this.counts.set(name,m);
    return result;
  }
}

export class MCPServer {
  registry: ToolRegistry=new ToolRegistry();
  listTools(): SkillSchema[] {return this.registry.list().map((skill:Skill)=>skill.schema);}
  callTool(name: string, args: ToolArgs): Promise<ToolOutcome> {return this.registry.call(name,args);}
}
