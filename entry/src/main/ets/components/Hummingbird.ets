// Geometry shared with the Web experiment. All facets, including the eye, use the same affine map.
export function hummingbird(c:CanvasRenderingContext2D,w:number,h:number,k:number):void {
  const cx=w/2,cy=h*.52,u=Math.min((w-20)/548,h/348);
  const head=[40,-25],beak=[240,-91],wing=[-203,-161],tail=[-179,139];
  const outline=[beak,[107,-48],[91,-62],[70,-66],[51,-58],[42,-47],[-58,-112],[-114,-137],[-82,-101],[-139,-142],wing,[-172,-113],[-135,-69],[-107,-27],[-69,6],[-45,28],[-87,69],[-158,99],[-205,124],[-133,109],tail,[-92,123],[-48,104],[7,69],[48,48],[75,22],[88,-11],[106,-34],beak];
  const trace=(points:number[][],sx:number):void=>{
    c.beginPath();c.moveTo(cx+points[0][0]*sx*u,cy+points[0][1]*u);
    for(let i=1;i<points.length;i++){c.lineTo(cx+points[i][0]*sx*u,cy+points[i][1]*u);}
  };
  const wire=(points:number[][]):void=>{
    trace(points,k);c.lineWidth=.7;c.strokeStyle='rgba(230,250,255,0.48)';c.stroke();
  };
  const facet=(points:number[][],colors:string[]):void=>{
    const a=points[0], b=points[points.length-1];
    const g=c.createLinearGradient(cx+a[0]*k*u,cy+a[1]*u,cx+b[0]*k*u,cy+b[1]*u);
    colors.forEach((s:string,i:number)=>g.addColorStop(i/(colors.length-1),s));
    trace(points,k);c.closePath();c.fillStyle=g;c.strokeStyle=g;c.lineWidth=.65;c.fill();c.stroke();
  };
  c.save();
  c.setLineDash([5,4]);trace(outline,1);c.strokeStyle='rgba(216,233,255,0.63)';c.lineWidth=1.2;c.stroke();c.setLineDash([]);
  if(k===0){
    trace([wing,tail],0);c.strokeStyle='#fff3b4';c.lineWidth=3;c.stroke();c.restore();return;
  }
  facet([[-11,5],[-58,-112],[-114,-137],[34,-23]],['#31278b','#5678f2','#b7a7ff']);
  facet([[-114,-137],[42,-47],[54,-16]],['#80bcff','#7340b5']);
  facet([[-114,-137],[-58,-112],[42,-47]],['#cffaff','#6468f6']);
  facet([[-205,124],[-158,99],[-46,50],[-80,97]],['#bdfdff','#16b1b4','#18539f']);
  facet([tail,[-70,71],[-32,62],[-48,104],[-92,123]],['#7cfaff','#2853e1','#ab6df4']);
  facet([tail,[-92,123],[-48,104]],['#d3acff','#7953de']);
  facet([[-179,139],[-47,77],[5,64]],['#4d80fc','#3bc6ee']);
  facet([[-115,94],[-35,18],[26,42],[-48,104]],['#26dbcb','#176bac','#413ac4']);
  facet([[-132,109],[-57,54],[-14,50]],['#97fff3','#0a98b4']);
  facet([[-75,25],head,[75,22],[48,48],[-6,78],[-48,104]],['#2f98de','#352560','#964bca']);
  facet([[107,-48],beak,[106,-34],[62,-16]],['#ed8a41','#ffdd83','#fd5d46']);
  facet([[106,-34],beak,[82,-36]],['#ffc681','#904156']);
  facet([[3,9],[51,-58],[70,-66],[91,-62],[107,-48],[106,-34],[88,-11],[75,22],[46,16]],['#f8ac49','#fc5e56','#b42970']);
  facet([[56,-40],[70,-66],[91,-62],[107,-48],[80,-45]],['#ffe799','#ff8e56']);
  facet([[40,-19],[51,-58],[70,-66],[56,-40]],['#ff5b47','#ffc863']);
  facet([[39,-23],[57,-40],[88,-11],[75,22],[37,23]],['#fff8b0','#ffaf35','#fa5447']);
  facet([[40,-23],[75,22],[48,48],[7,69]],['#fff7bf','#ffb23e','#ed4782']);
  facet([[-48,104],[2,39],[75,22],[48,48],[7,69]],['#5530b0','#ee407f','#ff9457']);
  facet([[7,69],[48,48],[75,22]],['#ff8261','#ffdb82']);
  facet([[-55,74],[-3,5],[39,-23],[7,69]],['#1675b8','#44dbe6','#2b4fbc']);
  const root=[26,28];
  const tips:number[][]=[wing,[-163,-149],[-139,-142],[-99,-114],[-58,-81],[0,-50],[39,-23]];
  const edge:number[][]=[wing,[-172,-113],[-135,-69],[-107,-27],[-69,6],[-45,28],[-11,49]];
  const bases:number[][]=[[-87,-80],[-64,-52],[-46,-22],[-26,-2],[-13,20],[7,32]];
  const palette:string[][]=[['#dcfaff','#39dcff','#2859b8'],['#94fff7','#00afce','#3c49d0'],['#50e1ff','#008cb8','#3729ae'],['#4ea7f6','#4449c4','#7750dd'],['#8d91ff','#5434a8','#4251ba'],['#f2acff','#9450ca','#8542b5']];
  for(let i=5;i>=0;i--){
  facet([edge[i],edge[i+1],root,bases[i]],palette[i]);
  facet([edge[i],bases[i],root,tips[i+1],tips[i]],palette[i]);
  facet([edge[i],tips[i+1],bases[i]],[palette[i][0],palette[i][1]]);
  wire([edge[i],bases[i],root]);
  }
  facet([wing,[-139,-142],[39,-23],[-87,-80]],['#93fff4','#22b0c6','#0c6cca']);
  facet([wing,[-139,-142],[-87,-80]],['#e2ffff','#38dee9']);
  facet([[-87,-80],[39,-23],root],['#2aeed7','#0d9bb7','#2653a6']);
  facet([[39,-23],[56,-40],[27,28]],['#c3ffe4','#11cbbc']);
  c.translate(cx+81*k*u,cy-43*u);c.scale(k*u,u);
  c.beginPath();c.arc(0,0,7,0,2*Math.PI);c.fillStyle='#ffeabd';c.fill();
  c.beginPath();c.arc(0,0,5,0,2*Math.PI);c.fillStyle='#111329';c.fill();
  c.beginPath();c.arc(1.4,-2,1.8,0,2*Math.PI);c.fillStyle='#ffffff';c.fill();c.restore();
}
