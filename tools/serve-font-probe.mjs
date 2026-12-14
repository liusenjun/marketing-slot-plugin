import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const route='/probe/'+randomUUID();writeFileSync('tmp/font-probe-endpoint.txt','http://127.0.0.1:20683'+route);
const server=http.createServer(async(req,res)=>{
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Private-Network':'true'});res.end(JSON.stringify(data));};
 if(req.url!==route)return reply(404,{});if(req.method==='OPTIONS')return reply(204,{});if(req.method!=='POST')return reply(405,{});
 try{let length=0;const chunks=[];for await(const chunk of req){length+=chunk.length;if(length>5*1024*1024)throw Error('Probe too large');chunks.push(chunk);}const report=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(report.version!=='font-probe-r28')throw Error('Invalid probe');writeFileSync('tmp/r28-font-probe.json',JSON.stringify(report,null,2));reply(200,{ok:true});console.log('Font probe received; receiver closed.');server.close();}catch(e){reply(400,{error:String(e)});}
}).listen(20683,'127.0.0.1',()=>console.log('Font probe receiver ready.'));
