import { AppState, appState } from '../store/AppState';
import { SessionEntry } from '../store/SessionRepository';
import { Theme } from './Theme';

@ComponentV2
export struct SessionManager {
  @Local app: AppState = appState();
  @Local query: string = '';
  @Local editing: string = '';
  @Local name: string = '';

  matches(): SessionEntry[] {
    const term = this.query.trim().toLowerCase();
    return this.app.sessions.filter((entry: SessionEntry) => entry.title.toLowerCase().includes(term))
      .sort((a: SessionEntry, b: SessionEntry) => b.updatedAt - a.updatedAt);
  }

  confirmRemove(entry: SessionEntry): void {
    this.getUIContext().showAlertDialog({
      title: '删除这个实验？',
      message: '“' + entry.title + '”的对话、画布、作品和回放将一并删除。此操作无法撤销。',
      primaryButton: { value: '取消', action: () => {} },
      secondaryButton: { value: '确认删除', fontColor: '#b91c1c', action: () => {
        if (this.app.deleteSession(entry.id)) { this.editing = ''; }
      } }
    });
  }

  @Builder
  item(entry: SessionEntry) {
    Row({ space: 8 }) {
      if (entry.id === this.editing) {
        TextInput({ text: this.name, placeholder: '填写实验名' }).id('session-title-field')
          .layoutWeight(1).height(38).maxLength(64).onChange((value: string) => { this.name = value; })
          .onSubmit(() => { if (this.app.renameSession(entry.id, this.name)) { this.editing = ''; } })
        Button('保存').id('session-rename-confirm').height(32).fontSize(13).enabled(!!this.name.trim())
          .onClick(() => { if (this.app.renameSession(entry.id, this.name)) { this.editing = ''; } })
        Button('取消').height(32).fontSize(13).fontColor(Theme.muted).backgroundColor(Theme.paper)
          .onClick(() => { this.editing = ''; })
      } else {
        Column({ space: 4 }) {
          Text(entry.title).fontSize(15).fontWeight(FontWeight.Medium).fontColor(Theme.ink)
            .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
          Text((entry.id === this.app.activeSessionId ? '当前实验   ·   ' : '') + entry.turnCount + ' 条消息   ·   ' +
            new Date(entry.updatedAt).toLocaleString('zh-CN')).fontSize(12)
            .fontColor(entry.id === this.app.activeSessionId ? Theme.blue : Theme.muted)
        }.layoutWeight(1).alignItems(HorizontalAlign.Start).id('session-open-' + entry.id)
          .onClick(() => { if (this.app.switchSession(entry.id)) { this.app.sessionManagerOpen = false; } })
        Button('改名').height(32).fontSize(13).id('session-rename-' + entry.id)
          .backgroundColor('#e0f2fe').fontColor('#0369a1').onClick(() => { this.editing = entry.id; this.name = entry.title; })
        Button('删除').height(32).fontSize(13).id('session-remove-' + entry.id)
          .backgroundColor('#fff1f2').fontColor('#be123c').enabled(this.app.sessions.length > 1)
          .onClick(() => this.confirmRemove(entry))
      }
    }.width('100%').padding(12).borderRadius(12)
      .backgroundColor(entry.id === this.app.activeSessionId ? '#f0f9ff' : '#ffffff')
  }

  build() {
    Stack() {
      Column().width('100%').height('100%').backgroundColor('#75081728').onClick(() => { this.app.sessionManagerOpen = false; })
      Column({ space: 14 }) {
        Row() {
          Text('我的实验').fontSize(22).fontColor(Theme.ink).fontWeight(FontWeight.Bold)
          Text('  ' + this.app.sessions.length).fontSize(15).fontColor(Theme.muted)
          Blank()
          Button('新建实验').height(34).fontSize(13).id('session-add').backgroundColor(Theme.blue)
            .onClick(() => { if (this.app.newSession()) { this.app.sessionManagerOpen = false; } })
          Button('关闭').height(34).fontSize(13).id('session-close').fontColor(Theme.muted).backgroundColor(Theme.paper)
            .margin({left: 8}).onClick(() => { this.app.sessionManagerOpen = false; })
        }.width('100%')
        TextInput({ text: this.query, placeholder: '按实验名搜索' }).id('session-search').height(40)
          .onChange((value: string) => { this.query = value; })
        if (!this.matches().length) {
          Text('没有匹配的实验，换个名字试试。').layoutWeight(1).fontSize(14).fontColor(Theme.muted)
        } else {
          List({ space: 4 }) {
            ForEach(this.matches(), (entry: SessionEntry) => {
              ListItem() { this.item(entry) }
            }, (entry: SessionEntry) => entry.id + '/' + entry.title + '/' + entry.updatedAt)
          }.width('100%').layoutWeight(1).scrollBar(BarState.Auto)
        }
      }.backgroundColor('#ffffff').padding(22).borderRadius(20).width('90%').height('82%')
        .constraintSize({maxWidth: 650, maxHeight: 680}).onClick(() => {})
    }.width('100%').height('100%').hitTestBehavior(HitTestMode.Default)
  }
}
