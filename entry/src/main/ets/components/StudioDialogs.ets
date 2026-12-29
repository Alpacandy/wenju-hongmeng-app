import {CopyAction} from './CopyAction';
import {common} from '@kit.AbilityKit';
import {AppState,appState} from '../store/AppState';
import {FileEntry} from '../service/WorkspaceFiles';
import {StudioFiles} from '../model/StudioFiles';
import {Action,Theme} from './Theme';
import {StageImage} from './StageImage';
@ComponentV2
export struct StudioDialogs {
  private app:AppState=appState();
  files():StudioFiles{return new StudioFiles(this.app,this.getUIContext().getHostContext() as common.UIAbilityContext);}
  @Local name:string='';
  @Local content:string='';
  @Local entries:FileEntry[]=[];
  @Local selected:string='';
  @Local composing:boolean=false;
  @Local editingExisting:boolean=false;
  @Local editContent:string='';
  @Local searchText:string='';
  private newController:TextAreaController=new TextAreaController();
  private editController:TextAreaController=new TextAreaController();
  handleTab(ctrl:TextAreaController,e:KeyEvent):boolean{
    if(e.type===KeyType.Down && e.keyCode===2049){
      ctrl.addText('    ');
      return true;
    }
    return false;
  }
  matchingLines(text:string):string{
    const q=this.searchText.trim().toLowerCase();
    if(!q){return text;}
    const lines=text.split(/\r?\n/), matched:string[]=[];
    lines.forEach((line:string,idx:number)=>{
      if(line.toLowerCase().includes(q)){matched.push((idx+1)+': '+line);}
    });
    return matched.length ? matched.join('\n') : '未匹配到「'+this.searchText+'」';
  }
  aboutToAppear():void{
    this.entries=this.app.backend.context.files.list();
    if(this.entries.length){this.selected=this.entries[0].path;}else{this.composing=true;}
  }
  createFile():void{
    const path=this.name.trim();
    try{
      if(this.entries.some((f:FileEntry)=>f.path===path)){throw new Error('文件名已存在。');}
      this.app.backend.context.files.write(path,this.content);
      this.entries=this.app.backend.context.files.list();this.selected=path;this.composing=false;this.editingExisting=false;this.name='';this.content='';this.app.notice='工作区文件已创建。';
    }catch(err){this.app.notice=(err as Error).message;}
  }
  saveEdit():void{
    if(!this.selected){return;}
    try{
      this.app.backend.context.files.write(this.selected,this.editContent);
      this.entries=this.app.backend.context.files.list();this.editingExisting=false;this.app.notice='工作区文件已保存。';
    }catch(err){this.app.notice=(err as Error).message;}
  }
  deleteSelected():void{
    const target=this.selected;
    if(!target){return;}
    this.getUIContext().showAlertDialog({
      title:'删除文件 '+target+'？',
      message:'删除后将从工作区存储中永久移除该文件。',
      primaryButton:{value:'取消',action:()=>{}},
      secondaryButton:{value:'确认删除',fontColor:'#b91c1c',action:()=>{
        try{
          this.app.backend.context.files.delete(target);
          this.entries=this.app.backend.context.files.list();
          this.editingExisting=false;
          this.selected=this.entries.length ? this.entries[0].path : '';
          this.app.notice='已从工作区移除文件。';
        }catch(err){this.app.notice=(err as Error).message;}
      }}
    });
  }
  close():void{this.app.workspaceOpen=false;this.app.previewImageUrl='';}
  build(){
    Stack(){
      Column().width('100%').height('100%').backgroundColor('#770d1726').onClick(()=>this.close())
      Column({space:12}){
        Row({space:8}){
          Text(this.app.workspaceOpen ? '工作区文件' : '图片预览').fontSize(18).fontWeight(FontWeight.Bold);Blank()
          if(!this.app.workspaceOpen){Action({label:'保存图片',run:()=>{this.files().action('image','实验图像',this.app.previewImageUrl);}})}
          if(this.app.workspaceOpen){Action({label:this.composing ? '返回文件' : '新建文件',actionId:'workspace-new',run:()=>{this.composing=!this.composing;this.editingExisting=false;}})}
          Button('关闭').id('workspace-close').height(33).keyboardShortcut(FunctionKey.ESC,[],()=>this.close()).onClick(()=>this.close())
        }.width('100%')
        if(this.app.workspaceOpen){
          if(this.composing){
            TextInput({text:this.name,placeholder:'文件名（例如 experiment.py）'}).id('workspace-name').enableAutoFill(false).onChange((s:string)=>{this.name=s;})
            TextArea({controller:this.newController,text:this.content,placeholder:'输入新文件的内容（支持 Tab 缩进）'}).id('workspace-source').enableAutoFill(false).layoutWeight(1).fontFamily('monospace')
              .onKeyPreIme((e:KeyEvent)=>this.handleTab(this.newController,e))
              .onChange((s:string)=>{this.content=s;})
            Action({label:'创建文件',actionId:'workspace-create',fill:Theme.blue,ink:'#ffffff',run:()=>this.createFile()})
          }else{
            Scroll(){
              Row({space:6}){
                ForEach(this.entries,(f:FileEntry)=>{
                  Action({label:f.path,fill:this.selected===f.path ? '#def2fc' : Theme.paper,run:()=>{this.selected=f.path;this.editingExisting=false;}})
                },(f:FileEntry)=>f.path)
              }
            }.scrollable(ScrollDirection.Horizontal).width('100%').align(Alignment.Start)
            if(this.selected){
              Row({space:8}){
                Text(this.selected).fontSize(15).fontColor(Theme.ink).layoutWeight(1)
                if(!this.editingExisting && /\.(js|html|svg|py)$/i.test(this.selected)){
                  Action({label:'▶ 运行预览',actionId:'workspace-run',fill:Theme.blue,ink:'#ffffff',run:()=>this.app.runner(this.app.backend.context.files.read(this.selected),this.selected.split('.').pop()?.toLowerCase() ?? 'js')})
                }
                if(this.editingExisting){
                  Action({label:'保存修改',actionId:'workspace-save-edit',fill:Theme.blue,ink:'#ffffff',run:()=>this.saveEdit()})
                  Action({label:'取消',run:()=>{this.editingExisting=false;}})
                }else{
                  Action({label:'编辑',actionId:'workspace-edit',run:()=>{this.editContent=this.app.backend.context.files.read(this.selected);this.editingExisting=true;}})
                  CopyAction({value:this.app.backend.context.files.read(this.selected),actionId:'workspace-copy'})
                  Action({label:'导出',actionId:'workspace-export',run:()=>{this.files().action('text',this.selected,this.app.backend.context.files.read(this.selected));}})
                  Action({label:'删除',actionId:'workspace-delete',ink:'#b91c1c',run:()=>this.deleteSelected()})
                }
              }.width('100%')
              if(this.editingExisting){
                TextArea({controller:this.editController,text:this.editContent,placeholder:'编辑工作区文件内容（支持 Tab 缩进）'}).id('workspace-edit-source').enableAutoFill(false)
                  .layoutWeight(1).fontFamily('monospace').fontSize(14)
                  .onKeyPreIme((e:KeyEvent)=>this.handleTab(this.editController,e))
                  .onChange((s:string)=>{this.editContent=s;})
              }else{
                TextInput({text:this.searchText,placeholder:'在文件中搜索关键字（显示行号匹配）…'}).height(32).fontSize(12)
                  .onChange((s:string)=>{this.searchText=s;})
                Scroll(){Text(this.matchingLines(this.app.backend.context.files.read(this.selected))).width('100%').fontFamily('monospace').fontSize(14).lineHeight(22)
                  .fontColor('#d9e9f6').copyOption(CopyOptions.LocalDevice).padding(16)}
                  .align(Alignment.TopStart).backgroundColor(Theme.canvas).borderRadius(12).width('100%').layoutWeight(1)
              }
            }else{Text('工作区中尚无文件。').fontColor(Theme.muted)}
          }
        }else{Stack(){StageImage({url:this.app.previewImageUrl})}.layoutWeight(1).width('100%').borderRadius(12).clip(true)}
      }.width('80%').constraintSize({maxWidth:780}).height('74%').padding(18).backgroundColor(Color.White).borderRadius(18)
    }.width('100%').height('100%')
  }
}
