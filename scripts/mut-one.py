import sys,subprocess,re
# usage: mut-one.py LINE 'old' 'new'  (runs in cwd copy; prints killed/SURVIVED)
F='contracts/ReignGuardV3.sol'; src=open(F).read(); L=src.split('\n'); i=int(sys.argv[1])-1
assert sys.argv[2] in L[i]; L[i]=L[i].replace(sys.argv[2],sys.argv[3],1)
open(F,'w').write('\n'.join(L))
try:
  r=subprocess.run(['npx','hardhat','test'],capture_output=True,text=True)
  print(sys.argv[1],sys.argv[3],'killed' if r.returncode else 'SURVIVED')
finally: open(F,'w').write(src)
