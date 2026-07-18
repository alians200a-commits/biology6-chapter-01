import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd(), port=3000;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8'};
http.createServer((req,res)=>{
  const clean=decodeURIComponent((req.url||'/').split('?')[0]);
  let file=path.join(root,clean==='/'?'index.html':clean.replace(/^\/+/,''));
  if (!file.startsWith(root)) {res.writeHead(403);return res.end('Forbidden');}
  fs.stat(file,(err,stat)=>{
    if (err||!stat.isFile()) file=path.join(root,'index.html');
    fs.readFile(file,(e,data)=>{if(e){res.writeHead(404);return res.end('Not found');}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);});
  });
}).listen(port,'127.0.0.1',()=>console.log(`http://127.0.0.1:${port}`));
