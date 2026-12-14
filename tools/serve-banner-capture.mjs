import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const route='/capture/'+randomUUID();
writeFileSync('tmp/banner-capture-endpoint.txt','http://127.0.0.1:20684'+route);
const server=http.createServer(async(req,res)=>{
 const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Private-Network':'true'});res.end(JSON.stringify(data));};
 if(req.url!==route)return reply(404,{});
 if(req.method==='OPTIONS')return reply(204,{});
 if(req.method!=='POST')return reply(405,{});
 try {const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>40*1024*1024)throw Error('too large');chunks.push(chunk);}
 const data=JSON.parse(Buffer.concat(chunks));if(data.schemaVersion!==1||Object.keys(data.layouts||{}).length!==8)throw Error('invalid bundle');
 writeFileSync('tmp/banner-capture-r30.json',JSON.stringify(data,null,2));reply(200,{ok:true});console.log('Eight native banner layouts captured.');server.close();
 }catch(error){reply(400,{error:String(error)});}
}).listen(20684,'127.0.0.1',()=>console.log('Banner capture receiver ready.'));
