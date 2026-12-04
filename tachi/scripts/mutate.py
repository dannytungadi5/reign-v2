# Own line-level mutation tester for the Tachi variant. usage: mutate.py FILE LO HI   (e.g. contracts/ReignGuardT.sol 0 30)
# Operators: comparison/logic flips, '+' to '-', and "if (cond) revert" with the condition forced to false (check removed).
# Each mutant runs the whole hardhat suite; a mutant is killed when the suite fails. Results go to /tmp/tmut-<basename>-<LO>.json
import re,subprocess,json,sys,os
F=sys.argv[1]; lo=int(sys.argv[2]); hi=int(sys.argv[3]); src=open(F).read(); lines=src.split('\n')
ops=[('==','!='),('!=','=='),('>=','>'),('<=','<'),(' > ',' < '),(' < ',' > '),('&&','||'),('||','&&')]
def muts():
    out=[]
    for i,l in enumerate(lines):
        t=l.strip()
        if t.startswith(('//','*','/*','pragma','import','event ','error ')) or 'emit ' in t and 'if' not in t: continue
        for a,b in ops:
            if a in l and ('if (' in l or 'require' in l or 'return' in t or '=' in t): out.append((i,a,b))
        if ' + ' in l and 'abi.' not in l: out.append((i,' + ',' - '))
        if re.search(r'if \(.*\) revert',t): out.append((i,'IFFALSE',None))
    return out
M=muts(); print('total mutants',len(M)); M=M[lo:hi]
def run(): return subprocess.run(['npx','hardhat','test']+([os.environ['TESTF']] if 'TESTF' in os.environ else []),capture_output=True,text=True,env={**os.environ,'VIAIR':'1'})
assert run().returncode==0,'baseline must be green'
res=[]
try:
  for i,a,b in M:
    l=lines[i]
    if a=='IFFALSE': nl=re.sub(r'if \((.*)\) revert',r'if (false) revert',l,count=1)
    else: nl=l.replace(a,b,1)
    if nl==l: continue
    m=lines[:]; m[i]=nl; open(F,'w').write('\n'.join(m))
    r=run(); txt=r.stdout+r.stderr
    if 'Error HH600' in txt or 'CompilerError' in txt or 'Compilation failed' in txt: res.append((i+1,nl.strip(),'compile')); continue
    res.append((i+1,nl.strip(),'killed' if r.returncode else 'SURVIVED'))
finally: open(F,'w').write(src)
valid=[x for x in res if x[2]!='compile']; k=sum(1 for x in valid if x[2]=='killed')
out={'file':F,'slice':[lo,hi],'mutants':len(valid),'killed':k,'survivors':[x for x in valid if x[2]=='SURVIVED']}
json.dump(out,open('/tmp/tmut-%s-%d.json'%(os.path.basename(F),lo),'w'),indent=1); print(json.dumps(out,indent=1))
