
import difflib, json
b=open('canvas-latest-1318.tsx',encoding='utf-8').read()
o=open('canvas-combined-v5.tsx',encoding='utf-8').read()
m='/* ===================== SKÖRDEGÅRDEN – pussel + bondgård ===================== */\n'
end='function MenuArtSkord() {'
old=b[b.index(m):b.index(end)]
new=o[o.index(m):o.index(end)]
ol=old.split('\n'); nl=new.split('\n')
sm=difflib.SequenceMatcher(None, ol, nl, autojunk=False)
edits=[]
for tag,i1,i2,j1,j2 in sm.get_opcodes():
    if tag=='equal': continue
    # expand context until unique in b
    c=1
    while True:
        a1=max(0,i1-c); a2=min(len(ol),i2+c)
        os_='\n'.join(ol[a1:a2])
        if b.count(os_)==1: break
        c+=1
        if c>50: raise SystemExit('not unique')
    ns='\n'.join(nl[max(0,j1-(i1-a1)):j2+(a2-i2)])
    edits.append({'old_string':os_,'new_string':ns})
s=old
for e in edits:
    assert s.count(e['old_string'])==1
    s=s.replace(e['old_string'],e['new_string'])
print('replay ok', s==new, 'edits', len(edits), 'chars', sum(len(e['old_string'])+len(e['new_string']) for e in edits))
json.dump(edits, open('v5-edits.json','w',encoding='utf-8'), ensure_ascii=False)
