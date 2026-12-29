export const studioStates = ['IDLE','COMPOSING','VALIDATING','DISPATCHING','STREAMING','SUCCESS','ERROR'];
export interface StudioInput {text?: string; attachments?: string[]; error?: string;}
export class StudioFSM {
  private state: string='IDLE';
  text: string='';
  attachments: string[]=[];
  error: string='';
  tokensReceived: number=0;

  getState(): string { return this.state; }

  transition(event: string, input: StudioInput = {}): boolean {
    const text=input.text ?? this.text;
    const attachments=input.attachments ?? this.attachments;
    const hasContent=text.trim().length>0 || attachments.length>0;
    if (event==='RESET') {
      this.text=input.text || ''; this.attachments=input.attachments?.slice() || [];
      this.error=''; this.tokensReceived=0;
      this.state=this.text.trim() || this.attachments.length ? 'COMPOSING' : 'IDLE';
      return true;
    }
    if (this.state==='DISPATCHING' || this.state==='STREAMING') {
      if (event==='STREAM_START' || event==='STREAM_CHUNK') { this.state='STREAMING'; this.tokensReceived++; }
      else if (event==='STREAM_COMPLETED') { this.state='SUCCESS'; }
      else if (event==='STREAM_ERROR') { this.error=input.error || '通信中断'; this.state='ERROR'; }
      else { return false; }
    } else if (this.state==='VALIDATING') {
      if (event==='VALIDATION_PASSED') { this.state='DISPATCHING'; this.tokensReceived=0; }
      else if (event==='VALIDATION_FAILED') { this.state='COMPOSING'; this.error=input.error || '校验未通过'; }
      else { return false; }
    } else if (event==='INPUT_CHANGED' || (event==='SUBMIT_TRIGGERED' && hasContent)) {
      this.text=text; this.attachments=attachments.slice(); this.error='';
      this.state=event==='SUBMIT_TRIGGERED' ? 'VALIDATING' : hasContent ? 'COMPOSING' : 'IDLE';
    } else if (this.state==='ERROR' && event==='RETRY_TRIGGERED') { this.state='VALIDATING'; }
    else { return false; }
    return true;
  }
}
