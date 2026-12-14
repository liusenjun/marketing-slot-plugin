import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const route='/audit/'+randomUUID();
writeFileSync('tmp/native-audit-endpoint.txt','http://127.0.0.1:20685'+route);
const server=http.createServer(async(req,res)=>{
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Private-Network':'true'});res.end(JSON.stringify(data));};
 if(req.url!==route)return reply(404,{});if(req.method==='OPTIONS')return reply(204,{});if(req.method!=='POST')return reply(405,{});
 try {const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>5*1024*1024)throw Error('too large');chunks.push(c);}
 const data=JSON.parse(Buffer.concat(chunks));writeFileSync('tmp/native-nine-r30-report.json',JSON.stringify(data,null,2));reply(200,{ok:true});console.log(JSON.stringify(data));server.close();
 }catch(e){reply(400,{error:String(e)});}
}).listen(20685,'127.0.0.1',()=>console.log('Native audit receiver ready.'));
