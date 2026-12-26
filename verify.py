import sqlite3,base64
import tempfile,subprocess,os,json,time
cmd=json.loads(open('mia-closet/docker-compose.yml').read().split('command: ')[1])
with tempfile.TemporaryDirectory() as d:
 db=sqlite3.connect(d+"/mia.db");db.executescript("""CREATE TABLE growth(day TEXT PRIMARY KEY,cm REAL); INSERT INTO growth VALUES ("2026-01-01",102);CREATE TABLE items(id TEXT PRIMARY KEY,rev INTEGER,body TEXT,photo TEXT,tag TEXT);""");db.execute("insert into items values(?,?,?,?,?)",("abc",1,json.dumps(dict(title="Свитер",size="104",status="Впритык")), "data:image/png;base64,"+base64.b64encode(open("mia-closet/src/icon.png","rb").read()).decode(),""));db.commit();db.close()
 p=subprocess.Popen(cmd,env=dict(os.environ,DATA=d,SETUP='test'))
 try:
  time.sleep(.45)
  subprocess.run(['node','../test.mjs'],cwd='mia-closet/src',env=dict(os.environ,DATA=d),check=True)
 finally:
  p.terminate();p.wait()

 p=subprocess.Popen(cmd,env=dict(os.environ,DATA=d))
 try:
  time.sleep(.45)
  from urllib.request import Request,urlopen
  cookie=open(d+'/test-cookie').read()
  with urlopen(Request('http://127.0.0.1:8791/auth-state',data=b'{}',headers={'X-Mia':'1','Cookie':cookie})) as response:
   assert json.load(response)=={'configured':True,'authenticated':True}
  print('OK: remembered session survives server restart')
 finally:
  p.terminate();p.wait()
