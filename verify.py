import tempfile,subprocess,os,json,time
cmd=json.loads(open('mia-closet/docker-compose.yml').read().split('command: ')[1])
with tempfile.TemporaryDirectory() as d:
 p=subprocess.Popen(cmd,env=dict(os.environ,DATA=d,SETUP='test'))
 try:
  time.sleep(.45)
  subprocess.run(['node','../test.mjs'],cwd='mia-closet/src',check=True)
 finally:
  p.terminate();p.wait()
