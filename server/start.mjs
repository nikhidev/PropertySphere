import express from 'express';
import next from 'next';
import {connect} from './database.mjs';
import {apiFor} from './api.mjs';

const port=Number(process.env.PORT||4428),host=process.env.HOST||'127.0.0.1',demo=process.env.DEMO_MODE==='1';
if(demo&&!['127.0.0.1','localhost','::1'].includes(host))throw new Error('Demo sign-in requires loopback.');
const db=await connect({url:process.env.DATABASE_URL,path:process.env.PROPERTYSPHERE_EPHEMERAL==='1'?undefined:'.data/propertysphere'});
const app=express();
app.disable('x-powered-by');
app.use('/api/v1',apiFor(db,{demo,registrationEnabled:!!process.env.DATABASE_URL||(['127.0.0.1','localhost','::1'].includes(host)&&process.env.PROPERTYSPHERE_EPHEMERAL!=='1'),secure:process.env.COOKIE_SECURE==='1',passwords:JSON.parse(process.env.ACCOUNT_PASSWORDS||'{}')}));
const ui=next({dev:!process.argv.includes('--production'),hostname:host,port,webpack:true});
await ui.prepare();
const handle=ui.getRequestHandler();
app.use((req,res)=>handle(req,res));
const server=app.listen(port,host,()=>console.log('PropertySphere listening at http://'+host+':'+port));
function stop(){
  server.close(async()=>{await db.close();process.exit(0);});
  setTimeout(()=>process.exit(1),10000).unref();
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
