"""Numerical checks against NumPy, including square zero, real and complex Jordan blocks."""
from pathlib import Path
from itertools import permutations
import json
import subprocess
import numpy as np

def run():
    rng = np.random.default_rng(73564)
    records = []
    def add(a, kind='general', expected=None, roots=None):
        records.append((a.astype(float), kind, expected, roots))
    for n in range(2, 7):
        eye=np.eye(n)
        add(np.zeros((n,n)),'zero',True)
        add(eye,'identity',True)
        add(-eye,'negative',True)
        add(np.diag(np.arange(n-1,-1,-1)),'diagonal',True)
        nil=np.diag([1.]*(n-1),1)
        add(nil+eye,'jordan',False)
        add(nil.T,'nilpotent',False)
        add(eye*1e-25,'tiny',True)
        add(np.ones((n,n)),'rank-one',True)
        add(np.diag([1e-10]+[1.]*(n-1)),'positive',True)
        shift=np.roll(eye,1,axis=1)
        add(shift,'cycle',True)
        if n>=4:
            jordan=eye.copy()
            jordan[:4,:4]=np.array([[0,-1,1,0],[1,0,0,1],[0,0,0,-1],[0,0,1,0]])
            add(jordan,'complex-jordan',False)
        for _ in range(35):
            a=rng.normal(size=(n,n))
            add(a)
            add(a.T@a,'symmetric',True)
            add(a+a.T,'symmetric',True)
            add(a*1e-14,'tiny-general')
            add(np.triu(a),'triangular',True)
            add(rng.integers(-5,6,(n,n)),'integer')
        # Non-triangular examples with a known similar Jordan form.
        for _ in range(6):
            u=eye.copy()
            for k in range(n+1):
                i,j=rng.choice(n,2,replace=False)
                u[i]+=rng.choice([-1.,1.])*u[j]
            ui=np.rint(np.linalg.inv(u))
            assert np.array_equal(u@ui,eye)
            add(u@(eye+nil)@ui,'similar-jordan',False,np.ones(n))
            add(u@np.diag([1]*(n-1)+[2])@ui,'repeated-real',True,np.array([1]*(n-1)+[2]))
    add(np.array([[0.,-1.],[1.,0.]]),'rotation',True)
    add(np.array([[4.,1.],[1.,.25]]),'semidefinite',True)
    add(np.array([[1.,-1.],[1.,-1.]]),'deficient',False,np.array([0.,0.]))
    add(np.array([[1.,2.],[2.,4.]]),'rank-one',True)
    program="""
import {readFileSync} from 'node:fs';
import {eigenSystem} from './entry/src/main/ets/model/Spectral.ts';
import {decompose} from './entry/src/main/ets/model/Decomposition.ts';
const inputs=JSON.parse(readFileSync(0,'utf8')),start=performance.now();
const result=inputs.map(a=>{
  try{return [decompose(a),eigenSystem(a)]}catch(err){return [err.stack]}
});
console.log(JSON.stringify([performance.now()-start,result]));
"""
    out = subprocess.run(['node','--input-type=module','-e',program],input=json.dumps([a.tolist() for a,_,_,_ in records]),
            capture_output=True,encoding='utf8',timeout=180,cwd=Path(__file__).resolve().parents[1])
    if out.returncode:raise RuntimeError(out.stderr)
    elapsed,results=json.loads(out.stdout)
    assert len(records)==len(results)
    errors=[]
    maxima=dict(eigen=0.,pair=0.,plu=0.,symmetric=0.,cholesky=0.,trace=0.)
    def check(key,x,tol):
        if not np.isfinite(x) or x>tol:raise AssertionError((key,float(x),tol))
        maxima[key]=max(maxima[key],float(x))
    def number(z):
        return complex(z['re'],z['im']) if isinstance(z,dict) else complex(z)
    for index,((a,kind,diag,roots),res) in enumerate(zip(records,results)):
        try:
            if len(res)!=2:raise ValueError(res[0])
            data,sp=res
            n=len(a)
            norm=np.max(np.abs(a)) or 1.
            plu=data['plu']
            p,l,u=(np.array(plu[t]) for t in ('P','L','U'))
            check('plu',np.linalg.norm(p@a-l@u,np.inf)/norm,1e-11)
            assert np.array_equal(p@p.T,np.eye(n))
            assert np.allclose(l,np.tril(l)) and np.allclose(u,np.triu(u))
            assert np.allclose(np.diag(l),1)
            assert np.isclose(plu['det']/norm**n,np.linalg.det(a/norm),atol=2e-11,rtol=1e-9)
            q=data['quadraticForm']
            s=(a+a.T)/2
            eigen=np.linalg.eigvalsh(s)
            check('symmetric',np.max(np.abs(np.sort(q['eigenvalues'])-eigen))/norm,1e-10)
            bound=8*np.finfo(float).eps*n*max(np.max(abs(eigen)),1e-100)
            counts=[int(sum(eigen>bound)),int(sum(eigen< -bound)),int(sum(abs(eigen)<=bound))]
            assert list(q['inertia'].values())==counts,(q['inertia'],counts,eigen)
            for k,minor in enumerate(q['leadingPrincipalMinors'],1):
                assert np.isclose(minor/norm**k,np.linalg.det(s[:k,:k]/norm),rtol=1e-9,atol=1e-10)
            if counts[0]==n:
                lc=np.array(q['choleskyL'])
                assert np.allclose(lc,np.tril(lc)) and np.min(np.diag(lc))>0
                check('cholesky',np.linalg.norm(lc@lc.T-s,np.inf)/norm,1e-11)
            else:assert q['choleskyL'] is None
            if roots is None:roots=np.linalg.eigvals(a)
            actual=np.array([number(x) for x in sp['eigenvalues']])
            assert len(actual)==n
            match=np.abs(actual[:,None]-roots[None,:])/norm
            distance=min(max(match[i,j] for i,j in enumerate(perm)) for perm in permutations(range(n)))
            check('eigen',distance,1e-8)
            check('trace',abs(actual.sum()-np.trace(a))/norm,1e-9)
            for pair in sp['eigenpairs']:
                v=np.array([number(z) for z in pair['vector']])
                value=number(pair['value'])
                assert np.isclose(np.linalg.norm(v),1,rtol=1e-11)
                check('pair',np.linalg.norm(a@v-v*value)/norm,1e-8)
            if diag is not None:
                assert sp['complexDiagonalizable']==diag,('diagonalizable',diag,sp['eigenvalues'],len(sp['eigenpairs']))
                assert sp['diagonalizable']==(diag and not sp['hasComplex'])
        except (AssertionError, ValueError, TypeError, KeyError, IndexError) as e:
            errors.append([index,kind,str(e)[:460],a.tolist()])
    print('total',len(records),'elapsed_TS_ms',round(elapsed,2),'max scaled errors',maxima,'errors',len(errors))
    if errors:
        for e in errors[:7]:print(e)
        raise AssertionError('Decomposition verification failed')
if __name__=='__main__':run()
