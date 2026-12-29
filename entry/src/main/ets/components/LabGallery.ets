import { AppState,appState } from '../store/AppState';
import { labSections, labs, LabSpec, newEntry } from '../model/Labs';
import { LabSurface } from './LabSurface';

@ComponentV2
export struct LabGallery {
  @Local app:AppState=appState();
  @Local section:number=0;
  @Local boardWidth:number=700;
  @Local shortPanel:boolean=false;
  private scroller:Scroller=new Scroller();
  aboutToAppear():void {
    if(this.app.labBook.open){
      this.section=Math.max(0,labSections.findIndex((s:string)=>s===labs.find((l:LabSpec)=>l.id===this.app.labBook.active)?.group));
    }
  }
  @Computed get items():LabSpec[]{return labs.filter((l:LabSpec)=>l.group===labSections[this.section]);}
  @Computed get rowNumbers():number[]{
    const rows:number[]=[];
    for(let i=0;i<this.items.length;i+=2){rows.push(i);}
    return rows;
  }
  @Builder
  tile(spec:LabSpec){
    Column(){
      if(this.section===0 && !this.shortPanel){
        Stack({alignContent:Alignment.TopStart}){
          LabSurface({entry:newEntry(spec.id),thumbnail:true})
          Text(spec.concept).fontColor(spec.color).fontSize(10).padding({left:7,right:7,top:4,bottom:4})
            .backgroundColor('#bc071528').borderRadius(6).margin(8)
        }.width('100%').height(this.app.width<1080?93:111).clip(true)
      }
      Row({space:9}){
        if((this.section!==0 || this.shortPanel) && this.boardWidth>=494){
          Stack(){
            LabSurface({entry:newEntry(spec.id),thumbnail:true})
          }.width(this.boardWidth>660?117:78).height(this.boardWidth>660?84:68).borderRadius(10).clip(true)
        }
        Column({space:4}){
          Text(spec.title).fontWeight(FontWeight.Bold).fontColor('#f0f7ff').fontSize(15)
          Text(spec.question).fontColor('#aec4d9').fontSize(12).lineHeight(17).maxLines(2)
            .textOverflow({overflow:TextOverflow.Ellipsis})
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        Text('↗').fontSize(17).fontColor(spec.color)
      }.padding({left:this.section===0?13:10,right:12,top:10,bottom:10})
        .height(this.shortPanel?91:this.section===0?75:this.boardWidth>660?105:93).width('100%')
    }.layoutWeight(1).borderRadius(14).clip(true).backgroundColor('#142e46')
      .border({width:1,color:this.app.labBook.open && this.app.labBook.active===spec.id?spec.color:'#284259'})
      .hoverEffect(HoverEffect.Highlight).id('lab-open-'+spec.id).focusable(true)
      .accessibilityText(spec.title+'，'+spec.question).onClick(()=>this.app.showLab(spec.id))
  }
  build(){
    Column({space:this.shortPanel?7:13}){
      Row({space:10}){
        Column({space:3}){
          Text('内置实验').fontSize(21).fontWeight(FontWeight.Bold).fontColor('#f4fcff')
          if(!this.shortPanel){Text('选择一个问题，从动手观察开始。').fontColor('#a9c2db').fontSize(12)}
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        Button(this.boardWidth<560?'从题图录入':'从题图录入并核对').id('lab-photo-intake').fontSize(12).height(32)
          .padding({left:12,right:12}).borderRadius(9).fontColor('#9ff3e4').backgroundColor('#16404c')
          .enabled(!this.app.busy && !this.app.labEditing && !this.app.saveError && !this.app.queuedTurns.length)
          .onClick(()=>{this.app.problemOpen=true;})
        Button(this.app.labBook.open?'继续实验':'返回画板').id('lab-gallery-close').height(32).fontSize(12)
          .fontColor('#d7edfb').backgroundColor('#1c3c55').onClick(()=>{this.app.labGallery=false;})
      }.width('100%')
      Row({space:6}){
        ForEach(labSections,(s:string,i:number)=>{
          Button(s).id('lab-section-'+i).height(33).fontSize(12).padding({left:9,right:9}).borderRadius(10)
            .fontWeight(this.section===i?FontWeight.Bold:FontWeight.Normal)
            .fontColor(this.section===i?'#062532':'#c1d3e6').backgroundColor(this.section===i?'#86f0db':'#172e45')
            .onClick(()=>{this.section=i;this.scroller.scrollTo({xOffset:0,yOffset:0});})
        })
        Blank()
        Text(this.items.length+' 项').fontSize(12).fontColor('#96b2c9')
      }.width('100%')
      Scroll(this.scroller){
        Column({space:10}){
          ForEach(this.rowNumbers,(i:number)=>{
            Row({space:10}){
              this.tile(this.items[i])
              if(i+1<this.items.length){this.tile(this.items[i+1])}else{Blank().layoutWeight(1)}
            }.width('100%')
          },(i:number)=>this.section+'-'+i)
        }.width('100%').padding({bottom:12})
      }.width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Auto)
    }.padding({top:this.shortPanel?10:18,left:17,right:17,bottom:6}).width('100%').height('100%').backgroundColor('#0a1b2f')
      .onSizeChange((old:SizeOptions,now:SizeOptions)=>{
        this.boardWidth=Number(now.width);this.shortPanel=Number(now.height)<410;
      })
  }
}
