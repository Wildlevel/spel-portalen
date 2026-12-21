
a=open('canvas-snapshot-v4.tsx',encoding='utf-8').read().split('\n')
b=open('canvas-latest-1318.tsx',encoding='utf-8').read().split('\n')
while a and a[0]=='': a=a[1:]
while b and b[0]=='': b=b[1:]
ly='/* ===================== LYKTDALEN – 3D-äventyr ===================== */'
m='/* ===================== SKÖRDEGÅRDEN – pussel + bondgård ===================== */'
ma='function MenuArtFjader() {'
app='export default function App() {'
ia, ib = a.index(ly), b.index(ly)
print('before lykt identical:', a[:ia]==b[:ib])
ja, jb = a.index(ma), b.index(ma)
print('lykt differs:', a[ia:ja]!=b[ib:jb], 'menu block identical:', a[ja:a.index(m)]==b[jb:b.index(m)])
print('skord identical:', a[a.index(m):a.index(app)]==b[b.index(m):b.index(app)], 'app identical:', a[a.index(app):]==b[b.index(app):])
# names added in lyktdalen
import re
na=set(re.findall(r'^(?:function|const|type) (\w+)', '\n'.join(a[ia:ja]), re.M))
nb=set(re.findall(r'^(?:function|const|type) (\w+)', '\n'.join(b[ib:jb]), re.M))
print('new in lykt:', sorted(nb-na)[:40]); print('removed:', sorted(na-nb)[:20])
