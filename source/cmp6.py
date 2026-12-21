
import re
cur=open('canvas-latest-1357.tsx',encoding='utf-8').read()
cur=re.sub(r'^Canvas[^\n]*\n\n?','',cur).lstrip('\n')
open('canvas-latest-1357.tsx','w',encoding='utf-8').write(cur)
prev=open('canvas-snapshot-v5.tsx',encoding='utf-8').read().lstrip('\n')
try:
    alt=open('/workspace/aventyr-game/v3/canvas-v4c.tsx',encoding='utf-8').read()
    alt=re.sub(r'^Canvas[^\n]*\n\n?','',alt).lstrip('\n')
    print('v4c == live:', alt.strip()==cur.strip(), len(alt), len(cur))
except Exception as e: print(e)
ly='/* ===================== LYKTDALEN – 3D-äventyr ===================== */'
m='/* ===================== SKÖRDEGÅRDEN – pussel + bondgård ===================== */'
ma='function MenuArtFjader() {'
app='export default function App() {'
end='function MenuArtSkord() {'
for n in [ly,m,ma,app,end]: print(n[:30], cur.count(n), prev.count(n))
print('before lykt identical:', cur[:cur.index(ly)]==prev[:prev.index(ly)])
print('lykt differs from v5-canvas:', cur[cur.index(ly):cur.index(ma)]!=prev[prev.index(ly):prev.index(ma)])
print('menu block identical:', cur[cur.index(ma):cur.index(m)]==prev[prev.index(ma):prev.index(m)])
print('skord identical to v5:', cur[cur.index(m):cur.index(end)]==prev[prev.index(m):prev.index(end)])
print('menuart+app identical:', cur[cur.index(end):]==prev[prev.index(end):])
for w in ['Bankhus','boss','Boss']: print(w, cur[cur.index(ly):cur.index(ma)].count(w))
print('__G in live', '__G' in cur)
v=open('/workspace/bondgard-game/src/skordegarden.v3.body.tsx',encoding='utf-8').read()
for w in ['Bonden','Arbetare','Trä','Sten','MenuArtSkord','export default']: print('body', w, v.count(w))
