import type { PersistencePort, TransportPort } from '../model/Types.ts';
import { UnifiedModelClient } from './UnifiedModelClient.ts';
import { CognitiveTracker } from './CognitiveTracker.ts';
import { ConversationCompactor } from './ConversationCompactor.ts';
import { MCPServer } from './MCPServer.ts';
import { PechdtStateStore } from './PechdtStateStore.ts';
import { registerSkills } from './Skills.ts';
import type { SkillContext } from './Skills.ts';
import { StudioFSM } from './StudioFSM.ts';
import { TeachAgentEngine } from './TeachAgentEngine.ts';
import { TrajectoryRecorder } from './TrajectoryRecorder.ts';
import { WorkspaceFiles } from './WorkspaceFiles.ts';

export { UnifiedModelClient, CognitiveTracker, ConversationCompactor, MCPServer, PechdtStateStore, StudioFSM,
  TeachAgentEngine, TrajectoryRecorder, WorkspaceFiles, registerSkills };
export { ToolRegistry } from './MCPServer.ts';
export { EventProjector } from './TrajectoryRecorder.ts';
export { ErrorCodes } from '../model/ErrorCodes.ts';
export { ModelCatalog } from '../model/ModelCatalog.ts';
export type { RemoteModelMeta, EffortMeta } from '../model/ModelCatalog.ts';
export * from './Skills.ts';

export class BackendRegistry {
  context: SkillContext;
  mcp: MCPServer=new MCPServer();
  compactor: ConversationCompactor=new ConversationCompactor();
  fsm: StudioFSM=new StudioFSM();
  trajectory: TrajectoryRecorder;
  engine: TeachAgentEngine;
  constructor(transport: TransportPort, storage?: PersistencePort, enableExtendedTools: boolean = false,
    sessionTrajectory: boolean = false) {
    this.context={client:new UnifiedModelClient(transport,undefined,undefined,undefined,storage),files:new WorkspaceFiles(storage),
      pechdt:new PechdtStateStore(),tracker:new CognitiveTracker(storage),images:[]};
    this.trajectory=new TrajectoryRecorder(sessionTrajectory ? undefined : storage);
    registerSkills(this.mcp,this.context,enableExtendedTools);
    this.engine=new TeachAgentEngine(this.context,this.mcp,this.compactor,storage);
  }
}
