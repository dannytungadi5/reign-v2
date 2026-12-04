import re,subprocess,json,shutil,sys
F='contracts/ReignGuardV4.sol'; src=open(F).read()
lines=src.split('\n')
ops=[('==','!='),('!=','=='),('>=','>'),('<=','<'),(' > ',' < '),(' < ',' > '),('&&','||'),('+','-')]
muts=[]
for i,l in enumerate(lines):
    t=l.strip()
    if t.startswith(('//','*','/*','pragma','import')) or 'require' not in t and 'if' not in t and '=' not in t: continue
    if 'event ' in t or 'emit ' in t: continue
    if not re.search(r'analyst|\be1\b|\be2\b|\beff\b|diff|riskThreshold|Approval|ap\.', l, re.I): continue  # V4 scope: only the lines the quorum change touches
    for a,b in ops:
        if a in l and a!='+' or (a=='+' and ' + ' in l):
            muts.append((i,a,b))
        # one per op per line
    if re.search(r'require\(',t): muts.append((i,'REQ','require(true'))
lo,hi=int(sys.argv[1]),int(sys.argv[2]); muts=muts[lo:hi]; print('total slice',len(muts)); assert subprocess.run(['npx','hardhat','test','test/ReignGuardV4.test.ts'],capture_output=True).returncode==0,'baseline must be green'
res=[];k=0
try:
  for i,a,b in muts:
    l=lines[i]
    if a=='REQ': nl=re.sub(r'require\([^,;]*?(?=,\s*")','require(true',l,count=1)
    elif a=='+': nl=l.replace(' + ',' - ',1)
    else: nl=l.replace(a,b,1)
    if nl==l: continue
    m=lines[:]; m[i]=nl; open(F,'w').write('\n'.join(m))
    r=subprocess.run(['npx','hardhat','test','test/ReignGuardV4.test.ts'],capture_output=True,text=True)
    if 'Error HH600' in r.stdout+r.stderr or 'Compilation' in r.stderr: res.append((i+1,l.strip(),'compile')); continue
    killed=r.returncode!=0; res.append((i+1,nl.strip(),'killed' if killed else 'SURVIVED'))
finally: open(F,'w').write(src)
valid=[x for x in res if x[2]!='compile']; kd=sum(1 for x in valid if x[2]=='killed')
out={'tool':'scripts/mutate.py (own, line operator mutations + require removal)','mutants':len(valid),'killed':kd,'score':round(100*kd/max(1,len(valid)),1),'survivors':[x for x in valid if x[2]=='SURVIVED']}
json.dump(out,open('/tmp/mut-%d.json'%lo,'w'),indent=1); print(json.dumps(out,indent=1))
