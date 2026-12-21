
b=open('canvas-latest-1357.tsx',encoding='utf-8').read()
v=open('/workspace/bondgard-game/src/skordegarden.v3.body.tsx',encoding='utf-8').read()
m='/* ===================== SKÖRDEGÅRDEN – pussel + bondgård ===================== */\n'
end='function MenuArtSkord() {'
assert b.count(m)==1 and b.count('\n'+end)==1
assert v.startswith(m)
i=b.index(m); j=b.index(end)
sep=b[i:j]; trailing=sep[len(sep.rstrip('\n')):]
out=b[:i]+v.rstrip('\n')+trailing+b[j:]
assert '__G' not in out
assert out[:i]==b[:i] and out.endswith(b[j:])
open('canvas-combined-v6.tsx','w',encoding='utf-8').write(out)
print('ok', len(b), len(out), 'sep', repr(trailing))
ly='/* ===================== LYKTDALEN – 3D-äventyr ===================== */'
ma='function MenuArtFjader() {'
print('lyktdalen byte-identical:', out[out.index(ly):out.index(ma)]==b[b.index(ly):b.index(ma)], 'Bankhus', out.count('Bankhus'))
for w in ['Bonden','Arbetare','Trä','Sten']: print(w, out.count(w))
