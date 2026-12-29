"""Cross-check production TS algorithms with NumPy and independent rank examples."""
from pathlib import Path
import json
import subprocess
import numpy as np

def run():
    rng=np.random.default_rng(27861)
    rows=[]
    for m in range(1,7):
        for n in range(1,7):
            def send(a):
                rows.append([a.tolist(),rng.normal(size=m).tolist()])
            send(np.zeros((m,n)))
            send(np.eye(m,n))
            for rank in range(1,min(m,n)+1):
                for trial in range(7):
                    a=rng.integers(-4,5,(m,rank))@rng.integers(-4,5,(rank,n))
                    send(a.astype(float))
            for trial in range(8):
                send(rng.normal(size=(m,n)))
    for a in [[[1,0],[0,1e-10]],[[1,1],[1,1+1e-9]],[[1e-12,0],[0,1e-12]],[[0,1],[0,0]]]:
        rows.append([a,[1.,3.]])
    program="""import {smallSVD,projectLeastSquares,reduceTable} from './entry/src/main/ets/model/SmallMatrix.ts';
import {readFileSync} from 'node:fs';
let source=JSON.parse(readFileSync(0,'utf8'));console.log(JSON.stringify(source.map(([a,b])=>[smallSVD(a),projectLeastSquares(a,b),reduceTable(a)])));"""
    data=subprocess.run(['node','--input-type=module','-e',program],cwd=Path(__file__).resolve().parents[1],
                        capture_output=True,text=True,encoding='utf8',input=json.dumps(rows),timeout=60)
    if data.returncode:raise AssertionError(data.stderr[:1500])
    outputs=json.loads(data.stdout)
    assert len(outputs)==len(rows)
    max_svd=max_u=max_v=max_s=max_y=max_normal=0.
    for i,((av,bv),(svd,fit,rref)) in enumerate(zip(rows,outputs)):
        a=np.asarray(av);b=np.asarray(bv);m,n=a.shape;k=min(m,n)
        u=np.asarray(svd['U']);s=np.asarray(svd['S']);vt=np.asarray(svd['Vt']);x=np.asarray(fit['xHat'])
        assert u.shape==(m,k) and vt.shape==(k,n)
        reference=np.linalg.svd(a,compute_uv=False)
        expected=np.linalg.lstsq(a,b,rcond=4*np.finfo(float).eps*max(m,n))[0]
        norm=max(np.linalg.norm(a),1e-300)
        max_svd=max(max_svd,float(np.linalg.norm(a-(u*s)@vt)/norm))
        max_u=max(max_u,float(np.linalg.norm(u.T@u-np.eye(k))))
        max_v=max(max_v,float(np.linalg.norm(vt@vt.T-np.eye(k))))
        max_s=max(max_s,float(np.max(np.abs(s-reference))/norm))
        projection=np.asarray(fit['projection'])
        max_y=max(max_y,float(np.linalg.norm(x-expected)/max(1,np.linalg.norm(expected))))
        max_normal=max(max_normal,float(np.linalg.norm(a.T@(b-projection))/norm))
        assert np.allclose(a@x,projection,rtol=1e-5,atol=2e-5),(i,a,x,projection)
        assert svd['rank']==np.linalg.matrix_rank(a),(i,a,svd['rank'])
        assert rref['rank']==svd['rank'],(i,a,rref['rank'],svd['rank'])
        R=np.asarray(rref['rref']);p=rref['pivotColumns']
        assert np.allclose(R[:,p],np.eye(m)[:,:len(p)])
        assert np.allclose(R[len(p):,:],0,atol=1e-10)
        if p: assert np.allclose(a[:,p]@R[:len(p)],a,atol=1e-8)
    print('Compared',len(rows),'matrices and least squares systems, dimensions 1..6, max relative SVD reconstruction',max_svd,
          'U/V defects',max_u,max_v,'singular values error / matrix norm',max_s,'scaled normal residual',max_normal,
          'normalized solution difference',max_y)
    assert max(max_svd,max_u,max_v,max_s,max_normal)<1e-10
    assert max_y<2e-5
if __name__=='__main__':run()
