# Prints SQL that fills the local database with five differently shaped students for tools/monkey.js.
#   python3 tools/monkey-seed.py | psql postgres://localhost/afterclass
import json, random
random.seed(7)
def row(owner,id,data): return "('%s','%s','%s')" % (owner,id,json.dumps(data,ensure_ascii=False).replace("'","''"))
H=[chr(0x4e00+i*37) + chr(0x5000+i*11) for i in range(400)]
rows=[row('tutor','settings',{"id":"settings","kind":"settings","noSample":True,"brand":"Mandarin with Test","signoff":"下次见"})]
links=[]
def student(sid,name,**kw):
    d={"id":sid,"kind":"student","name":name,"level":"hsk1","lang":"English","memory":[],"script":"simplified","pinyin":"all"}; d.update(kw); rows.append(row('tutor',sid,d)); links.append(sid)
student('ma','Empty')
student('mb','One'); rows.append(row('tutor','lb1',{"id":"lb1","kind":"lesson","studentId":"mb","date":"2026-12-01","shared":True,"review":{"title":"","vocab":[{"hanzi":"外"}]}}))
student('mc','Three',script="traditional",pinyin="none",slots=[{"id":"k1","day":3,"time":"10:00","mins":50,"since":"2026-01-01"}],extras=[{"id":"k2","date":"2026-12-20","time":"09:30","mins":30}],skips=["2026-12-09"])
rows.append(row('tutor','lc1',{"id":"lc1","kind":"lesson","studentId":"mc","date":"2026-11-30","shared":True,"review":{"title":"Tue, Nov 30: Three","homework":"x","vocab":[{"hanzi":"蘋果","pinyin":"píngguǒ","meaning":"apple"},{"hanzi":"錢","pinyin":"qián","meaning":"money"},{"hanzi":"貴","pinyin":"guì","meaning":"expensive"}],"sentences":[{"hanzi":"這個蘋果很貴。","pinyin":"x","meaning":"This apple is expensive."}]}}))
student('md','Rich',replies={"n1":{"text":"Sure!","seen":True,"at":1900000000000},"n2":{"seen":True,"at":5}})
for k in range(4):
    v=[{"hanzi":H[k*12+i],"pinyin":"pin%d"%i,"meaning":"meaning %d-%d"%(k,i),"note":"n"} for i in range(12)]
    rows.append(row('tutor','ld%d'%k,{"id":"ld%d"%k,"kind":"lesson","studentId":"md","date":"2026-11-%02d"%(10+k),"shared":k!=3,"extra":k==2,"rawNotes":"notes","review":{"title":"Sheet %d"%k,"note":"note https://example.com/x","homework":"hw" if k<2 else "","vocab":v,"sentences":[{"hanzi":v[0]["hanzi"]+v[1]["hanzi"]+"很好","pinyin":"p","meaning":"s %d"%k},{"hanzi":"我想要"+v[2]["hanzi"]+"和"+v[3]["hanzi"],"pinyin":"p","meaning":"t %d"%k}],"grammar":[{"pattern":"A 比 B","explanation":"e","examples":[{"hanzi":v[4]["hanzi"]+"比"+v[5]["hanzi"]+"大","pinyin":"p","meaning":"g"}]}],"practice":[{"prompt":"q","answer":"a"}]}}))
rows.append(row('s:md','cards',{"items":[{"id":"c%d"%i,"h":H[100+i],"p":"p%d"%i if i%3 else "","m":"own %d"%i if i%4 else ""} for i in range(300)]}))
rows.append(row('s:md','progress',{"box":{("w:"+H[i]):{"b":random.randint(0,5),"due":random.choice([1,1,1,9999999999999])} for i in range(0,60,2)},"days":{"2026-11-28":5,"2026-11-30":9,"2026-12-01":3}}))
rows.append(row('s:md','notes',{"items":[{"id":"n1","date":"2026-12-01","kind":"q","sheet":"","title":"","text":"A question?"},{"id":"n2","date":"2026-11-30","kind":"hw","sheet":"ld0","title":"Sheet 0","text":"My answer"},{"id":"n3","date":"2026-12-02","kind":"q","sheet":"","title":"","text":"Unanswered"}]}))
rows.append(row('s:md','duo',{"entries":[{"id":"d1","date":"2026-12-01","streak":12,"xp":340,"img":""},{"id":"d2","date":"2026-11-20","streak":2,"xp":0,"img":""}]}))
rows.append(row('s:md','duolink',{"user":"someone","name":"S","streak":14,"xp":5000,"zh":1200,"courses":[{"t":"Chinese","lang":"zh","xp":1200}],"at":1900000000000,"tried":0,"days":{"2026-11-25":4700,"2026-12-01":5000}}))
rows.append(row('s:md','prefs',{"order":["duo","word","due"],"hidden":["week"],"replySeen":0}))
student('me','Odd 😀 ‮name with a very very very very very very very very very long tail',pinyin="words")
odd=[{"hanzi":"外","pinyin":"wài","meaning":"outside"},{"hanzi":"外","pinyin":"dup","meaning":"duplicate"},{"hanzi":"","pinyin":"x","meaning":"no characters"},{"hanzi":"这是一个非常非常非常非常非常非常非常非常非常非常长的词","pinyin":"p"*120,"meaning":"m"*300},{"hanzi":"😀","pinyin":"","meaning":"emoji"},{"hanzi":"abc","pinyin":"abc","meaning":"latin only"},{"hanzi":"好 的","pinyin":"hǎo de","meaning":"ok"},{"hanzi":"了","meaning":"(particle)"},{"pinyin":"only"},{"hanzi":"謝謝","pinyin":"xièxie","meaning":"thanks"},{"hanzi":"A/B","pinyin":"shéi / shuí","meaning":"who"}]
rows.append(row('tutor','le1',{"id":"le1","kind":"lesson","studentId":"me","date":"not-a-date","shared":True,"review":{"title":"T"*200,"note":None,"homework":"   ","vocab":odd,"sentences":[{"hanzi":"外","meaning":"one char"},{"hanzi":"好"*40,"meaning":"long"},{"meaning":"none"},{"hanzi":"我 想 买 外 面 的 苹果 。 ！ ？","meaning":"spaces and punctuation"}],"grammar":[{"pattern":"p","explanation":"e","examples":"外面很冷 / It is cold outside"},{"pattern":"","explanation":""}],"practice":[{"prompt":""},{"prompt":"x"}]}}))
rows.append(row('tutor','le2',{"id":"le2","kind":"lesson","studentId":"me","date":"2026-12-01","shared":True,"review":{}}))
rows.append(row('tutor','lp1',{"id":"lp1","kind":"lesson","prep":True,"studentId":"mc","date":"2026-12-02","rawNotes":"topic","review":{"title":"Plan"},"plan":{"goal":"g","warmup":[],"words":[{"hanzi":"外","pinyin":"wài","meaning":"outside"}],"patterns":[],"steps":[{"minutes":10,"do":"x","say":"y"}],"watch":[],"homework":""}}))
print("delete from docs; delete from student_links; delete from login_fails;")
print("insert into docs(owner,id,data) values "+",\n".join(rows)+";")
print("insert into student_links(student_id, token, code, slug) values "+",".join("('%s','monkeytoken_%s_abcdefghijklmnop','MONK%s2','%s')"%(s,s,(s.upper()+"XXX")[:3],"monkey-"+s) for s in links)+";")
