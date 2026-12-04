import ast,json
from pathlib import Path
from PIL import Image,ImageDraw,ImageOps
out=Path('note/outputs/handigo-bao-ve')
data=(out/'dung-slide.py').read_text(encoding='utf-8-sig').replace("new(f'Trình", "new('Trình")
before=json.loads((out/'chuoi.json').read_text(encoding='utf-8'))
after=(out/'english.txt').read_text(encoding='utf-8-sig').splitlines()
after.remove('React Web App')
assert len(before)==len(after),(len(before),len(after))
tr=dict(zip(before,after))
for i in [55,95,122,123,124,213,310,351]: print(i,before[i],after[i])
lines=data.splitlines(keepends=True); offsets=[0]
for line in lines: offsets.append(offsets[-1]+len(line))
def ix(line,col): return offsets[line-1]+len(lines[line-1].encode()[:col].decode())
edits=[]
for n in ast.walk(ast.parse(data)):
 if isinstance(n,ast.Constant) and isinstance(n.value,str):
  t='\n'.join(tr.get(x,x) for x in n.value.split('\n'))
  if t!=n.value: edits.append((ix(n.lineno,n.col_offset),ix(n.end_lineno,n.end_col_offset),repr(t)))
for a,b,t in sorted(edits,reverse=True): data=data[:a]+t+data[b:]
for a,b in [
 ('Handigo_Bao_ve_cap_khoa_SE39.pptx','Handigo_Faculty_Defense_SE39.pptx'),
 ('80,33%','80.33%'),('97,85%','97.85%'),
 ('03/08–13/09','Aug 3 – Sep 13'),('14/09–25/10','Sep 14 – Oct 25'),('26/10–06/12','Oct 26 – Dec 6'),
 ('Web React','React Web App'),
 ("('Payments and Finance','goc-7-2-0.png'),('Feedback and Communication','goc-7-3-0.png')","('Payments and Finance','goc-7-3-0.png'),('Feedback and Communication','goc-7-2-0.png')"),
 ('; picture(s,hero,0,0,5.85,2.23)','; picture(s,"agenda-hero.jpg",0,0,5.06,2.23)'),
 ('[(0,0),(3.88,0),(5.8,2.23),(0,2.23)],DARK','[(4.18,0),(5.24,0),(5.24,2.23)],DARK'),
 ('],.76,2.08,7,1.25)','],.76,2.02,6.62,1.31)'),
 ('txt(s,body,x+.2,y+1.03,w-.4,hs-1.18,17,INK)','sh=txt(s,body,x+.2,y+1.03,w-.4,hs-1.12,17,INK)\n  sh.text_frame.vertical_anchor=MSO_ANCHOR.TOP'),
 ('Screenshots: Report 6 · Software User Guides','Screenshots: Report 6 · Vietnamese interface, personal details masked')]:
 data=data.replace(a,b)
im=Image.open(out/'goc-1-0-0.png').convert('RGB')
ImageOps.fit(im,(1000,441),centering=(.82,.56)).save(out/'agenda-hero.jpg',quality=95)
masks={
 153:[(805,17,835,48,'F8F8FB'),(150,102,259,115,'F7F6FA'),(644,273,719,286,'F0F0FB'),(101,541,301,568,'F0EFFB'),(337,545,429,560,'F0EFFB'),(632,509,820,603,'F3F2FA'),(119,767,309,802,'FFFFFF'),(71,248,373,473,'E9F0EC')],
 154:[(69,857,465,888,'FFFFFF'),(137,804,368,827,'FFFFFF'),(20,276,365,650,'E9F0EC')],
 270:[(31,104,101,177,'F4F3F7'),(191,105,353,140,'FFFFFF'),(79,258,422,304,'FFFFFF'),(136,411,288,443,'FFFFFF'),(162,536,346,564,'FFFFFF'),(59,611,361,646,'FFFFFF')],
}
for i,rects in masks.items():
 image=Image.open(out/f'anh-6-{i}.jpg').convert('RGB')
 paint=ImageDraw.Draw(image)
 for x,y,u,v,c in rects: paint.rectangle((x,y,u,v),fill='#'+c)
 if i in (153,154):
  x,y,u,v,_=rects[-1]; w=u-x; h=v-y
  path=[(x+w*.27,y+h*.73),(x+w*.72,y+h*.62),(x+w*.66,y+h*.27),(x+w*.79,y+h*.22)]
  paint.line(path,fill='#4F5AD2',width=5)
  for a,b in (path[0],path[-1]): paint.ellipse((a-9,b-9,a+9,b+9),fill='#1D6A5C',outline='#FFFFFF',width=2)
 image.save(out/f'anh-6-{i}-masked.jpg',quality=94)
 data=data.replace(f'anh-6-{i}.jpg',f'anh-6-{i}-masked.jpg')
data=data.replace("txt(s,'QUESTIONS & ANSWERS',.76,2.56,6.1,1.05,51","txt(s,'QUESTIONS &\\nANSWERS',.76,2.16,6.1,1.64,43")
data=data.replace("txt(s,'CAPSTONE PROJECT  /  FACULTY DEFENSE'", "txt(s,'CAPSTONE PROJECT  /  FACULTY DEFENSE'")
target=out/'build-english.py'
target.write_text(data,encoding='utf-8')
exec(compile(data,str(target),'exec'))
