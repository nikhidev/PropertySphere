import {Queue,Worker} from 'bullmq';
import {connect} from './database.mjs';

const redis=new URL(process.env.REDIS_URL);
const connection={host:redis.hostname,port:Number(redis.port||6379),maxRetriesPerRequest:null};
const db=await connect({url:process.env.DATABASE_URL});
const queue=new Queue('property-notifications',{connection});
await db.query(`CREATE TABLE IF NOT EXISTS notification_records(
  event uuid PRIMARY KEY REFERENCES audit,kind text NOT NULL,recorded_at timestamptz NOT NULL DEFAULT now()
)`);
const worker=new Worker('property-notifications',async job=>{
  await db.query(`INSERT INTO notification_records(event,kind) SELECT id,event FROM audit
    WHERE id=$1 ON CONFLICT DO NOTHING`,[job.data.id]);
},{connection});
worker.on('failed',(job,error)=>console.error(JSON.stringify({job:job?.id,error:error.code||error.name})));
worker.on('error',error=>console.error(JSON.stringify({worker:error.code||error.name})));
let scanning=false;
async function scan(){
  if(scanning)return;
  scanning=true;
  try{
    const {rows}=await db.query(`SELECT a.id FROM audit a LEFT JOIN notification_records n ON n.event=a.id
      WHERE n.event IS NULL AND a.event IN ('lease.activated','lease.renewed','charge.paid','maintenance.resolved')
      ORDER BY a.created_at LIMIT 100`);
    for(const {id} of rows)await queue.add('record',{id},{jobId:id,attempts:5,backoff:{type:'exponential',delay:2000},removeOnComplete:500});
  }catch(error){console.error(JSON.stringify({scanner:error.code||error.name}));}
  finally{scanning=false;}
}
const timer=setInterval(scan,5000);
await scan();
async function stop(){
  clearInterval(timer);await worker.close();await queue.close();await db.close();
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
