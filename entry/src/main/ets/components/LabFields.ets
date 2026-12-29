import { AppState,appState } from '../store/AppState';
import { LabEntry, copyLab, newEntry } from '../model/Labs';
import { exactToken } from '../model/ExactLab';

@ComponentV2
export struct LabFields {
  @Local app:AppState=appState();
  @Local values:string[]=[];
  @Local error:string='';
  @Event closed:()=>void=()=>{};
  private owner:string='';
  private origin:LabEntry=newEntry('rank');
  aboutToDisappear():void {this.app.labEditing=false;}
  aboutToAppear():void{
    this.app.labEditing=true;
    this.owner=this.app.activeSessionId;this.origin=copyLab(this.app.experiment);
    this.values=this.origin.values.slice();
  }
  @Monitor('app.activeSessionId','app.labFocus') changed():void{this.closed();}
  rows():number[][]{
    const id=this.origin.id;
    if(id==='map'){return [[0,1],[2,3],[4,5],[6,7],[8],[9]];}
    if(id==='eigen'||id==='svd'){return [[0,1],[2,3]];}
    if(id==='order'){return [[0,1],[2,3],[4,5],[6,7],[8,9]];}
    if(id==='linear3d'){return [[0,1,2],[3,4,5],[6,7,8],[9,10,11]];}
    if(id==='linearity'){return [[0,1],[2,3],[4]];}
    if(id==='kernel-image'){return [[0,1]];}
    if(id==='fit'){return [[0,1],[2,3],[4,5]];}
    if(id==='exact3'){return [[0,1,2,3],[4,5,6,7],[8,9,10,11]];}
    if(id==='exact32'){return [[0,1,2],[3,4,5],[6,7,8]];}
    if(id==='exact23'){return [[0,1,2,3],[4,5,6,7]];}
    return [[0,1,2],[3,4,5]];
  }
  label(i:number):string {
    const id=this.origin.id;
    if(id==='map'){return ['A₁','A₂','v','u','α','β'][i];}
    if(id==='eigen'||id==='svd'){return ['A₁','A₂'][i];}
    if(id==='order'){return ['A₁','A₂','B₁','B₂','v'][i];}
    if(id==='linear3d'){return ['A₁','A₂','A₃','v'][i];}
    if(id==='linearity'){return ['u','v','β'][i];}
    if(id==='kernel-image'){return 'v';}
    return id==='fit'?'P'+(i+1):'式 '+(i+1);
  }
  augmented():boolean{return ['exact3','exact32','exact23','projection','system'].includes(this.origin.id);}
  commit():void{
    if(this.owner!==this.app.activeSessionId||this.origin.id!==this.app.experiment.id){this.error='实验已切换，请重新编辑。';return;}
    const value=copyLab(this.origin);
    for(let i=0;i<this.values.length;i++){
      try {value.values[i]=exactToken(this.values[i]).text();}
      catch(err){this.error='第 '+(i+1)+' 项：'+(err as Error).message;return;}
    }
    this.app.editLab(value);this.closed();
  }
  build(){
    Column({space:14}){
      Row(){
        Text(this.origin.id==='fit'?'编辑三个观测点':this.augmented()?'编辑增广矩阵':'编辑实验参数')
          .fontSize(18).fontWeight(FontWeight.Bold).fontColor('#f1f9ff')
        Blank()
        Button('取消').id('lab-fields-cancel').height(32).fontSize(12).backgroundColor('#1b3a54').onClick(this.closed)
      }.width('100%')
      Text((this.augmented()?'竖线右侧是方程右端。':this.origin.id==='fit'?'每行依次输入横坐标和纵坐标。':'每行依次输入各分量。')+
        '可填 −20 至 20 内的整数、小数或分数。').fontSize(13).lineHeight(20).fontColor('#b6cde0').width('100%')
      Scroll(){
        Column({space:10}){
          ForEach(this.rows(),(row:number[],i:number)=>{
            Row({space:8}){
              Text(this.label(i)).fontSize(13).fontColor('#c0dceb').width(34)
              ForEach(row,(index:number,j:number)=>{
                if(this.augmented() && j===row.length-1){Divider().vertical(true).height(30).color('#7fbfc5')}
                TextInput({text:this.values[index]}).id('lab-field-'+index).height(39).layoutWeight(1)
                  .fontSize(15).fontColor('#edf8ff').backgroundColor('#17354d').caretColor('#9cf6e8')
                  .borderRadius(9).textAlign(TextAlign.Center).maxLength(44).padding({left:5,right:5})
                  .onChange((s:string)=>{this.values[index]=s;this.error='';})
              },(index:number)=>String(index))
            }.width('100%')
          },(row:number[])=>row.join('-'))
        }.width('100%')
      }.layoutWeight(1).width('100%')
      if(this.error){Text(this.error).id('lab-field-error').width('100%').fontSize(13).fontColor('#ffc19e')}
      Row(){
        Button('恢复示例值').id('lab-fields-reset').height(34).fontSize(12).backgroundColor('#19374f')
          .onClick(()=>{this.values=newEntry(this.origin.id).values;this.error='';})
        Blank()
        Button('应用参数').id('lab-fields-apply').height(37).fontColor('#092635').backgroundColor('#84eed9').fontSize(14)
          .onClick(()=>this.commit())
      }.width('100%')
    }.width('100%').height('100%').padding(22).backgroundColor('#0a1b2e')
  }
}
