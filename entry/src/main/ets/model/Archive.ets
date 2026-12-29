import { common } from '@kit.AbilityKit';
import { relationalStore } from '@kit.ArkData';

export interface ArchiveItem { key: string; value: string; }
const KEYS = ['wenju_trajectory_archive', 'wenju_trajectories', 'wenju_workspace_files', 'wenju_dialogue', 'wenju_space_matrix',
  'wenju_sessions_v1', 'wenju_canvas_ink_v1', 'wenju_session_index_v2',
  'wenju_cognitive_profile_v2', 'wenju_agent_config', 'wenju_model_client_config', 'wenju_discovered_models', 'prompt_dock_access_level'];

function validKey(key: string): boolean {
  return KEYS.includes(key) || /^wenju_session_v2_[a-zA-Z0-9._-]{1,120}$/.test(key);
}

export class Archive {
  private db: relationalStore.RdbStore;
  static async open(context: common.UIAbilityContext): Promise<Archive> {
    const db = await relationalStore.getRdbStore(context, { name: 'wenju.db', securityLevel: relationalStore.SecurityLevel.S2 });
    return new Archive(db);
  }
  private constructor(db: relationalStore.RdbStore) {
    this.db = db;
    this.db.executeSync('CREATE TABLE IF NOT EXISTS state (name TEXT PRIMARY KEY, content TEXT NOT NULL)');
    this.db.executeSync('CREATE TABLE IF NOT EXISTS state_parts (name TEXT NOT NULL, part INTEGER NOT NULL, content TEXT NOT NULL, PRIMARY KEY(name,part))');
  }

  private replaceParts(item: ArchiveItem): void {
    if (!validKey(item.key) || typeof item.value !== 'string') { throw new Error('实验存储项无效'); }
    JSON.parse(item.value);
    this.db.executeSync('DELETE FROM state_parts WHERE name=?', [item.key]);
    let start = 0, part = 0;
    while (start < item.value.length) {
      let end = Math.min(start + 32768, item.value.length);
      const last = item.value.charCodeAt(end-1);
      if (end < item.value.length && last >= 0xD800 && last <= 0xDBFF) { end--; }
      this.db.executeSync('INSERT INTO state_parts VALUES (?,?,?)', [item.key, part++, item.value.slice(start,end)]);
      start = end;
    }
  }

  getItem(key: string): string | null {
    if (!validKey(key)) { throw new Error('实验存储项无效'); }
    const rows = this.db.querySqlSync('SELECT content FROM state_parts WHERE name=? ORDER BY part', [key]);
    try {
      if (!rows.rowCount) { return null; }
      let content = '';
      while (rows.goToNextRow()) { content += rows.getString(0); }
      return content;
    } finally { rows.close(); }
  }

  setItem(key: string, value: string): void { this.write({key, value}); }

  write(item: ArchiveItem): void {
    this.writeBatch([item]);
  }

  writeBatch(items: ArchiveItem[], remove: string[] = []): void {
    this.db.beginTransaction();
    try {
      for (const item of items) { this.replaceParts(item); }
      for (const key of remove) {
        if (!validKey(key)) { throw new Error('实验存储项无效'); }
        this.db.executeSync('DELETE FROM state_parts WHERE name=?', [key]);
      }
      this.db.commit();
    } catch (err) {
      this.db.rollBack();
      throw err as Error;
    }
  }

  restore(legacy: ArchiveItem[], readAll: boolean = true): ArchiveItem[] {
    this.db.beginTransaction();
    try {
      const marker = this.db.querySqlSync("SELECT name FROM state WHERE name='web_migrated'");
      const migrated = marker.rowCount > 0;
      marker.close();
      if (!migrated) {
        legacy.forEach((item: ArchiveItem) => this.replaceParts(item));
        this.db.executeSync("INSERT INTO state VALUES ('web_migrated','1')");
      }
      // Convert archives written by an earlier desktop build without reading a large row into ArkTS.
      const old=this.db.querySqlSync("SELECT name, CAST(length(content) AS TEXT) FROM state WHERE name!='web_migrated'");
      try {
        while(old.goToNextRow()){
          const name=old.getString(0),length=Number(old.getString(1));
          for(let offset=0;offset<length;offset+=32768){
            this.db.executeSync('INSERT INTO state_parts SELECT name,?,substr(content,?,32768) FROM state WHERE name=?',
              [offset/32768,offset+1,name]);
          }
        }
      } finally {old.close();}
      this.db.executeSync("DELETE FROM state WHERE name!='web_migrated'");
      this.db.commit();
    } catch (err) {
      this.db.rollBack();
      throw err as Error;
    }
    if (!readAll) { return []; }
    const rows = this.db.querySqlSync('SELECT name,content FROM state_parts ORDER BY name,part');
    const items: ArchiveItem[] = [];
    try {
      while (rows.goToNextRow()) {
        const name = rows.getString(0), content = rows.getString(1);
        const previous = items[items.length-1];
        if (previous && previous.key === name) { previous.value += content; }
        else { items.push({ key: name, value: content }); }
      }
    } finally { rows.close(); }
    return items;
  }
}
