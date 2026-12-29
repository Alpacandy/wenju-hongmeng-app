// Deterministic source and Jacobi SVD adapted from TeachAgent VisualLabs.mountain.
// Only the factors are packaged. No image, HTML, script or network dependency at runtime.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
function decompose(values,m,n){
  // Diagonalize A Aᵀ by cyclic Jacobi rotations. Each u (uᵀ A) is one rank-one layer.
  if(!Number.isInteger(m)||!Number.isInteger(n)||m<=0||m>n||values.length!==m*n)throw Error('INVALID_IMAGE_SHAPE');
  const G=new Float64Array(m*m),U=new Float64Array(m*m);
  for(let i=0;i<m;i++){
    U[i*m+i]=1;
    for(let j=0;j<=i;j++){
      let v=0;
      for(let k=0;k<n;k++)v+=values[i*n+k]*values[j*n+k];
      G[i*m+j]=G[j*m+i]=v;
    }
  }
  const energy=G.reduce((sum,x,i)=>i%(m+1)===0?sum+x:sum,0);
  const eps=Math.max(Number.MIN_VALUE,energy*1e-14);
  for(let sweep=0;sweep<48;sweep++){
    let changed=false;
    for(let p=0;p<m;p++)for(let q=p+1;q<m;q++){
      const a=G[p*m+p],b=G[q*m+q],g=G[p*m+q];
      if(Math.abs(g)<=eps)continue;
      changed=true;
      const tau=(b-a)/(2*g),t=(tau<0?-1:1)/(Math.abs(tau)+Math.sqrt(1+tau*tau));
      const c=1/Math.sqrt(1+t*t),s=t*c;
      G[p*m+p]=a-t*g;G[q*m+q]=b+t*g;G[p*m+q]=G[q*m+p]=0;
      for(let i=0;i<m;i++){
        if(i!==p&&i!==q){
          const x=G[i*m+p],y=G[i*m+q];
          G[i*m+p]=G[p*m+i]=c*x-s*y;
          G[i*m+q]=G[q*m+i]=s*x+c*y;
        }
        const x=U[i*m+p],y=U[i*m+q];
        U[i*m+p]=c*x-s*y;U[i*m+q]=s*x+c*y;
      }
    }
    if(!changed)break;
    if(sweep===47)throw Error('SVD_DID_NOT_CONVERGE');
  }
  const order=Array.from({length:m},(_,i)=>i).sort((a,b)=>G[b*m+b]-G[a*m+a]);
  const layers=order.map(j=>{
    const u=new Float64Array(m),row=new Float64Array(n);
    for(let i=0;i<m;i++){
      const x=u[i]=U[i*m+j];
      for(let k=0;k<n;k++)row[k]+=x*values[i*n+k];
    }
    return {u,row};
  });
  return layers;
}

export function landscape(){
  const m=128,n=240,A=new Float64Array(m*n);
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  let seed=745;
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
  const horizon=82,rx=166,ry=39;
  for(let y=0;y<horizon;y++)for(let x=0;x<n;x++){
    const distance=Math.hypot(x-rx,y-ry);
    let v=.13+.59*y/horizon+.21*Math.exp(-distance/32)+.045*Math.sin(y*.34+x*.023);
    if(distance<23)v=.99-.0013*(y-ry+23);
    if(y<36&&rnd()>.992)v=.92;
    if((y===33||y===35||y===44||y===45)&&x-rx>Math.sin(y*4)*19-8)v*=.88;
    const ridge=61+6*Math.sin(x*.08)+3*Math.sin(x*.23)-14*Math.cos(x*.033)+rnd()*1.9;
    if(y>ridge)v=.46+(y-ridge)*.005;
    const dx=x-85;
    const peak=21+.68*Math.abs(dx)+Math.cos(dx*.3)*1.2+Math.sin(dx*1.3)*.75+1.3*rnd();
    if(y>=peak){
      const ridge=Math.sin(51*dx/(y-16))*.07+Math.cos(100*dx/(y-16))*.035;
      v=.22+ridge+.12*(y-peak)/50+(dx>0?.12:0);
      const snow=33+Math.abs(dx)*.42+Math.sin(dx*.6)*3+Math.cos(dx*.97)*2+3*rnd();
      if(y<snow||y<snow+14&&ridge>.056)v=(dx>0?.92:.69)+ridge;
    }
    const hill=79-Math.max(0,52-x)*.56-Math.max(0,x-156)*.37+Math.sin(x*.13)*4+Math.sin(x*.36)*2+rnd()*1.9;
    if(y>hill)v=.16+(y-hill)*.0025;
    if(y>81-Math.abs(x-122)*.105+Math.sin(x*.14)*3+Math.sin(x*.32))v=.07;
    A[y*n+x]=clamp(v,0,1);
  }
  for(let y=horizon;y<m;y++)for(let x=0;x<n;x++){
    const t=y-horizon,drift=(rnd()-.5)*(2+t*.31)+Math.sin(y*4)*3;
    const sx=clamp(Math.round(x+drift),0,n-1),sy=clamp(Math.round(horizon-3-t*1.27+rnd()*4),0,horizon-1);
    let v=.12+.61*A[sy*n+sx]+.034*Math.sin(4*y+x*.11)+rnd()*.065;
    if(Math.abs(x-rx+drift)<(4+t*.35)*(.45+rnd()))v+=.22+rnd()*.32;
    A[y*n+x]=clamp(v,0,1);
  }
  const ink=(ps,v)=>{
    for(let y=0;y<m;y++)for(let x=0;x<n;x++){
      let inside=false;
      for(let j=0,k=ps.length-1;j<ps.length;k=j++){
        const [ax,ay]=ps[j],[bx,by]=ps[k];
        if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
      }
      if(inside)A[y*n+x]=v;
    }
  };
  ink([[125,97],[159,97],[152,101],[131,101]],.015);
  ink([[141,67],[142,67],[142,98],[141,98]],.02);
  ink([[140,69],[140,94],[124,94]],.95);
  ink([[143,74],[155,94],[143,94]],.72);
  ink([[141,66],[151,68],[141,70]],.075);
  ink([[0,105],[16,103],[36,111],[44,116],[69,121],[84,128],[0,128]],.03);
  for(const [x,y,size] of [[9,109,41],[21,112,34],[31,114,24],[42,120,21],[50,122,14],[61,126,16],[222,79,16],[231,81,27],[214,80,14]]){
    for(let j=0;j<size;j++){
      const width=Math.round(j*(.11+.09*(j%6)/6));
      for(let z=-width;z<=width;z++)A[(y-size+j)*n+x+z]=.025;
    }
  }
  return A;
}
export function pack(){
  const A=landscape(), m=128,n=240, layers=decompose(A,m,n);
  // Row 0 is the energy outside the first k components, normalised by total energy.
  const out=new Float64Array(m+1+m*(m+n));
  let offset=m+1, total=0;
  for (const {u,row} of layers){
    out.set(u,offset);out.set(row,offset+m);
    offset+=m+n;
  }
  for (let i=m-1;i>=0;i--){
    for(const a of layers[i].row) total+=a*a;
    out[i]=total;
  }
  assert.ok(Math.abs(total - A.reduce((v,a)=>v+a*a,0))<1e-7);
  for (let i=0;i<=m;i++) out[i]=Math.sqrt(out[i]/total)*100;
  const buf=Buffer.alloc(out.byteLength);
  out.forEach((v,i)=>buf.writeDoubleLE(v,i*8));
  return buf;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const file=new URL('../entry/src/main/resources/rawfile/labs/landscape.f64',import.meta.url);
  fs.mkdirSync(new URL('./',file),{recursive:true});
  fs.writeFileSync(file,pack());
  console.log('Wrote',fs.statSync(file).size,'bytes to',fileURLToPath(file));
}
