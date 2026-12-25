import gzip,base64,json,pathlib
app=pathlib.Path('mia-closet')
files={p:base64.b64encode((app/'src'/p).read_bytes()).decode() for p in ['server.js','icon.png','index.html','manifest.webmanifest']}
data=base64.b64encode(gzip.compress(json.dumps(files).encode(),mtime=0)).decode()
js="""const fs=require('fs');process.chdir(fs.mkdtempSync('/tmp/mia-'));const files=JSON.parse(require('zlib').gunzipSync(Buffer.from('%s','base64')));for(const [k,v] of Object.entries(files))fs.writeFileSync(k,Buffer.from(v,'base64'));require(process.cwd()+'/server.js')"""%data
(app/'docker-compose.yml').write_text("""version: "3.7"
services:
  app_proxy:
    environment:
      APP_HOST: mia-closet_server_1
      APP_PORT: 8791
      PROXY_AUTH_ADD: "false"
  server:
    image: node:24-bookworm-slim
    restart: unless-stopped
    environment:
      SETUP: "${APP_PASSWORD}"
    volumes:
      - "${APP_DATA_DIR}/data:/data"
    command: """+json.dumps(['node','-e',js])+'\n')
