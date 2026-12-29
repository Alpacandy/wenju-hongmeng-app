import type { Message, MessagePart } from '../model/Types.ts';

function textOf(message: Message): string {
  if (typeof message.content === 'string') { return message.content; }
  return message.content.map((part: MessagePart) => part.text || '').join(' ');
}
interface ToolSummary { detail?: string; proof?: string; status?: string; }
function summary(message: Message): string {
  let text=textOf(message);
  if (message.role === 'tool') {
    try {
      const value=JSON.parse(text) as ToolSummary;
      text=value?.detail || value?.proof || value?.status || text;
    } catch { /* Older conversations may contain plain-text tool output. */ }
  }
  return String(text).replace(/\s+/g,' ').slice(0,120);
}

export interface CompactOptions { budgetTokens?: number; keepRecentTurns?: number; algebraicState?: string; }

function safeHeadTail(text: string, head: number, tail: number): string {
  if (text.length <= head + tail + 24) { return text; }
  let left = head;
  if (left > 0 && text.charCodeAt(left - 1) >= 0xD800 && text.charCodeAt(left - 1) <= 0xDBFF) { left--; }
  let right = text.length - tail;
  if (right > 0 && text.charCodeAt(right) >= 0xDC00 && text.charCodeAt(right) <= 0xDFFF) { right++; }
  return text.slice(0, left) + '\n...[已按预算裁剪 ' + (text.length - left - (text.length - right)) + ' 字符]...\n' + text.slice(right);
}

export class ConversationCompactor {
  prunedToolCount: number = 0;
  checkpointCount: number = 0;
  private consecutiveZeroShrinks: number = 0;

  compact(messages: Message[], options: CompactOptions = {}): Message[] {
    let working = messages.slice();
    const keepTurns = Math.max(2, options.keepRecentTurns ?? 6);
    const budget = options.budgetTokens ?? 0;
    const starts: number[] = [];
    working.forEach((m: Message, i: number) => { if (m.role === 'user') { starts.push(i); } });

    const beforeTokens = this.estimateTokens(working);
    const overBudget = budget > 0 && beforeTokens > budget && this.consecutiveZeroShrinks < 3;
    if (starts.length <= keepTurns && !overBudget) {
      return working;
    }

    if (overBudget) {
      const recentStart = starts.length >= 2 ? starts[starts.length - 2] : 0;
      working = working.map((m: Message, idx: number): Message => {
        if (m.role === 'tool' && idx < recentStart && typeof m.content === 'string' && m.content.length > 720) {
          this.prunedToolCount++;
          return {role: m.role, name: m.name, tool_call_id: m.tool_call_id, content: safeHeadTail(m.content, 360, 180)};
        }
        return m;
      });
    }

    let cutIdx = starts.length > keepTurns ? starts[starts.length - keepTurns] : 0;
    if (budget > 0 && starts.length > 1) {
      let trialKeep = cutIdx > 0 ? keepTurns : starts.length;
      while (trialKeep > 1 && this.estimateTokens(cutIdx > 0 ? working.slice(cutIdx) : working) > budget) {
        trialKeep--;
        cutIdx = starts[starts.length - trialKeep];
      }
      if (cutIdx === 0 && this.estimateTokens(working) > budget && starts.length > 1) {
        cutIdx = starts[starts.length - 1];
      }
    }
    if (cutIdx <= 0) {
      return working;
    }

    const system = working.slice(0, cutIdx).filter((m: Message) => m.role === 'system' && m.name !== 'dsh_context_checkpoint');
    const lines: string[] = [];
    if (options.algebraicState) {
      lines.push('[当前代数状态锚点] ' + options.algebraicState);
    }
    for (const m of working.slice(0, cutIdx)) {
      if (m.name === 'dsh_context_checkpoint') { lines.push(textOf(m)); }
      if (m.role === 'user' || m.role === 'tool') { lines.push((m.name || m.role) + ' · ' + summary(m)); }
      if (m.role === 'tool') { this.prunedToolCount++; }
    }
    this.checkpointCount++;
    system.push({role: 'system', name: 'dsh_context_checkpoint', content: '历史探究检查点\n' + lines.join('\n').slice(-2600)});
    const compacted = system.concat(working.slice(cutIdx));
    const afterTokens = this.estimateTokens(compacted);
    if (budget > 0 && afterTokens >= beforeTokens) {
      this.consecutiveZeroShrinks++;
    } else {
      this.consecutiveZeroShrinks = 0;
    }
    return compacted;
  }
  estimateTokens(messages: Message[]): number { return Math.ceil(JSON.stringify(messages).length / 2.5); }
}
