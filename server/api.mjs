import express from 'express';
import {randomUUID} from 'node:crypto';
import {z,ZodError} from 'zod';
import {auth} from './auth.mjs';
import {Problem,today,validDate,checkTerm,allow,access,find,audit,unit,lease,ensureVacant,schedule,distance,processData} from './rules.mjs';

const uuid=z.string().uuid();
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform(validDate);
const term=z.object({start:day,end:day});
const note=z.string().trim().min(5).max(500);
const shopper=['prospect','tenant'];
const managers=['owner','broker','admin'];
const reply=(res,data,status=200)=>res.status(status).json({data});

export function apiFor(db,options){
  const api=express();
  api.disable('x-powered-by');
  api.use((req,res,next)=>{
    req.requestId=randomUUID();
    res.set({'X-Request-Id':req.requestId,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    if(process.env.REQUEST_LOGS==='1')res.on('finish',()=>console.log(JSON.stringify({id:req.requestId,method:req.method,route:req.route?.path,status:res.statusCode})));
    if(!['GET','HEAD'].includes(req.method)&&req.headers.origin){
      try{if(new URL(req.headers.origin).host!==req.headers.host)throw new Error();}
      catch{return next(new Problem(403,'Cross-origin request rejected.'));}
    }
    next();
  });
  api.use(express.json({limit:'24kb'}));
  api.get('/ready',async(req,res)=>{await db.query('SELECT 1');reply(res,{status:'ready'});});
  api.get('/listings',async(req,res)=>{
    const input=z.object({q:z.string().trim().max(80).default(''),max:z.coerce.number().int().positive().max(100000000).default(100000000),beds:z.coerce.number().int().min(0).max(12).default(0),
      page:z.coerce.number().int().min(1).max(100).default(1),lat:z.coerce.number().min(-90).max(90).optional(),lon:z.coerce.number().min(-180).max(180).optional(),radius:z.coerce.number().positive().max(250).default(25)}).parse(req.query);
    if((input.lat===undefined)!==(input.lon===undefined))throw new Problem(400,'Provide both coordinates.');
    const {rows}=await db.query(`SELECT l.id,l.description,l.image,u.id AS unit,u.label,u.beds,u.rent,p.name,p.area,p.lat,p.lon
      FROM listings l JOIN units u ON u.id=l.unit JOIN properties p ON p.id=u.property
      WHERE l.active AND u.beds >= $1 AND u.rent <= $2 AND strpos(lower(p.name||' '||p.area),lower($3))>0
      AND NOT EXISTS(SELECT 1 FROM leases x WHERE x.unit=u.id AND x.start_on<=current_date AND x.end_on>current_date)
      ORDER BY u.rent,u.id LIMIT 100`,[input.beds,input.max,input.q]);
    let results=rows;
    if(input.lat!==undefined)results=(await processData('/search',{items:rows,lat:input.lat,lon:input.lon,radius:input.radius},()=>({items:rows.map(item=>({...item,distance:distance(item.lat,item.lon,input.lat,input.lon)})).filter(item=>item.distance<=input.radius).sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id))}))).items;
    reply(res,{items:results.slice((input.page-1)*12,input.page*12),total:results.length,page:input.page});
  });
  auth(api,db,options);
  api.get('/inventory',async(req,res)=>{
    allow(req.user,managers);
    const {rows}=await db.query(`SELECT p.name,p.area,u.id AS unit,u.label,u.beds,u.rent,l.id AS listing,l.active FROM properties p JOIN units u ON u.property=p.id
      LEFT JOIN listings l ON l.unit=u.id WHERE p.owner=$1 OR p.broker=$1 OR $2='admin' ORDER BY p.name,u.label`,[req.user.id,req.user.role]);
    reply(res,rows);
  });
  api.patch('/listings/:id',async(req,res)=>{
    allow(req.user,managers);
    const {active}=z.object({active:z.boolean()}).parse(req.body);
    const item=await find(db,'listings',req.params.id);
    access(req.user,await unit(db,item.unit),['owner','broker']);
    await db.transaction(async tx=>{
      await tx.query('UPDATE listings SET active=$2 WHERE id=$1',[item.id,active]);
      await audit(tx,req.user.id,item.id,active?'listing.published':'listing.paused');
    });
    reply(res,{id:item.id,active});
  });
  api.get('/inquiries',async(req,res)=>{
    const {rows}=await db.query(`SELECT i.*,i.visit_on::text,p.name,u.label FROM inquiries i JOIN units u ON u.id=i.unit JOIN properties p ON p.id=u.property
      WHERE i.applicant=$1 OR p.owner=$1 OR p.broker=$1 OR $2='admin' ORDER BY i.status,i.id LIMIT 100`,[req.user.id,req.user.role]);
    reply(res,rows);
  });
  api.post('/inquiries',async(req,res)=>{
    allow(req.user,shopper);
    const input=z.object({unit:z.string().max(40),message:note,visit:day.optional()}).parse(req.body);
    if(input.visit&&input.visit<today())throw new Problem(422,'The requested visit cannot be in the past.');
    const item=await find(db,'listings',input.unit,'unit');
    if(!item.active)throw new Problem(404,'Listing not available.');
    const id=randomUUID();
    await db.transaction(async tx=>{
      await tx.query('INSERT INTO inquiries (id,unit,applicant,message,visit_on) VALUES ($1,$2,$3,$4,$5)',[id,input.unit,req.user.id,input.message,input.visit||null]);
      await audit(tx,req.user.id,id,'inquiry.created');
    });
    reply(res,{id},201);
  });
  api.post('/inquiries/:id/visit',async(req,res)=>{
    allow(req.user,managers);
    const id=uuid.parse(req.params.id);
    const {day:date}=z.object({day}).parse(req.body);
    if(date<today())throw new Problem(422,'The visit cannot be in the past.');
    await db.transaction(async tx=>{
      const item=await find(tx,'inquiries',id);
      access(req.user,await unit(tx,item.unit),['owner','broker']);
      await tx.query("UPDATE inquiries SET status='scheduled',visit_on=$2 WHERE id=$1",[id,date]);
      await audit(tx,req.user.id,id,'visit.scheduled');
    });
    reply(res,{id,status:'scheduled'});
  });
  api.get('/applications',async(req,res)=>{
    const {rows}=await db.query(`SELECT a.*,a.start_on::text,a.end_on::text,p.name,u.label,u.rent FROM applications a JOIN units u ON u.id=a.unit JOIN properties p ON p.id=u.property
      WHERE a.applicant=$1 OR p.owner=$1 OR p.broker=$1 OR $2='admin' ORDER BY a.start_on DESC LIMIT 100`,[req.user.id,req.user.role]);
    reply(res,rows);
  });
  api.post('/applications',async(req,res)=>{
    allow(req.user,shopper);
    const input=term.extend({unit:z.string().max(50)}).parse(req.body);
    checkTerm(input.start,input.end);
    const id=randomUUID();
    await db.transaction(async tx=>{
      await unit(tx,input.unit,true);
      if(!(await find(tx,'listings',input.unit,'unit')).active)throw new Problem(404,'Listing not available.');
      await ensureVacant(tx,input.unit,input.start,input.end);
      await tx.query("INSERT INTO applications VALUES ($1,$2,$3,$4,$5,'pending')",[id,input.unit,req.user.id,input.start,input.end]);
      await audit(tx,req.user.id,id,'application.created');
    });
    reply(res,{id,state:'pending'},201);
  });
  api.post('/applications/:id/actions',async(req,res)=>{
    const id=uuid.parse(req.params.id);
    const {action}=z.object({action:z.enum(['approve','reject','accept','activate'])}).parse(req.body);
    allow(req.user,action==='accept'?shopper:action==='activate'?['owner','admin']:managers);
    const result=await db.transaction(async tx=>{
      const raw=await find(tx,'applications',id);
      const home=await unit(tx,raw.unit,true);
      if(action!=='accept')access(req.user,home,action==='activate'?['owner']:['owner','broker']);
      const row=(await tx.query('SELECT *,start_on::text,end_on::text FROM applications WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(action==='accept'){
        access(req.user,row,['applicant'],false);
        if(row.state!=='approved')throw new Problem(409,'Only approved applications can accept the sample terms.');
        if(!row.contract_accepted){
          await tx.query('UPDATE applications SET contract_accepted=true WHERE id=$1',[id]);
          await audit(tx,req.user.id,id,'contract.sample_terms_accepted');
        }
        return {id,state:row.state,contract_accepted:true};
      }
      if(action==='activate'){
        if(row.state==='leased')return (await tx.query('SELECT id FROM leases WHERE application=$1',[id])).rows[0];
        if(row.state!=='approved')throw new Problem(409,'Approve the application before activating a lease.');
        if(!row.contract_accepted)throw new Problem(409,'The applicant must accept the sample terms before activation.');
        checkTerm(row.start_on,row.end_on);
        await ensureVacant(tx,row.unit,row.start_on,row.end_on);
        const leaseId=randomUUID();
        await tx.query('INSERT INTO leases VALUES ($1,$2,$3,$4,$5,$6,$7)',[leaseId,id,row.unit,row.applicant,row.start_on,row.end_on,home.rent]);
        await schedule(tx,leaseId,row.start_on,row.end_on,home.rent,true);
        await tx.query('INSERT INTO documents(id,lease) VALUES ($1,$2)',[randomUUID(),leaseId]);
        await tx.query("UPDATE applications SET state='leased' WHERE id=$1",[id]);
        await audit(tx,req.user.id,leaseId,'lease.activated');
        return {id:leaseId};
      }
      if(row.state!=='pending')throw new Problem(409,'This application already has a decision.');
      const state=action==='approve'?'approved':'rejected';
      await tx.query('UPDATE applications SET state=$2 WHERE id=$1',[id,state]);
      await audit(tx,req.user.id,id,'application.'+state);
      return {id,state};
    });
    reply(res,result);
  });
  api.get('/leases',async(req,res)=>{
    const {rows}=await db.query(`SELECT l.*,l.start_on::text,l.end_on::text,p.name,u.label,d.id AS document
      FROM leases l JOIN units u ON u.id=l.unit JOIN properties p ON p.id=u.property LEFT JOIN documents d ON d.lease=l.id
      WHERE l.tenant=$1 OR p.owner=$1 OR $2='admin' ORDER BY l.start_on DESC LIMIT 100`,[req.user.id,req.user.role]);
    reply(res,rows);
  });
  api.post('/leases/:id/renew',async(req,res)=>{
    allow(req.user,['owner','admin']);
    const id=uuid.parse(req.params.id);
    const {end}=z.object({end:day}).parse(req.body);
    await db.transaction(async tx=>{
      const current=await lease(tx,id);
      await unit(tx,current.unit,true);
      const record=await lease(tx,id,true);
      access(req.user,record,['owner']);
      checkTerm(record.end_on,end);
      await ensureVacant(tx,record.unit,record.end_on,end,id);
      await tx.query('UPDATE leases SET end_on=$2 WHERE id=$1',[id,end]);
      await schedule(tx,id,record.end_on,end,record.rent,false);
      await audit(tx,req.user.id,id,'lease.renewed');
    });
    reply(res,{id,end});
  });
  api.get('/documents/:id',async(req,res)=>{
    const doc=await find(db,'documents',uuid.parse(req.params.id));
    const record=await lease(db,doc.lease);
    access(req.user,record,['tenant','owner']);
    const text=['PROPERTYSPHERE SAMPLE LEASE','DEMONSTRATION ONLY. No legal signature or tenancy is created.',record.name+' / '+record.label,'Effective dates: '+record.start_on+' to '+record.end_on,'Monthly rent (paise): '+record.rent,'Reference: '+record.id].join('\n');
    res.attachment('sample-lease.txt').type('text/plain').send(text);
  });
  api.get('/charges',async(req,res)=>{
    const {rows}=await db.query(`SELECT c.*,c.due::text,p.name,pm.reference,CASE WHEN pm.charge IS NOT NULL THEN 'paid'
      WHEN c.due<current_date THEN 'overdue' ELSE 'due' END AS state FROM charges c JOIN leases l ON l.id=c.lease
      JOIN units u ON u.id=l.unit JOIN properties p ON p.id=u.property LEFT JOIN payments pm ON pm.charge=c.id
      WHERE l.tenant=$1 OR p.owner=$1 OR $2='admin' ORDER BY c.due,c.kind LIMIT 100`,[req.user.id,req.user.role]);
    reply(res,rows);
  });
  api.post('/charges/:id/pay',async(req,res)=>{
    const id=uuid.parse(req.params.id);
    const {reference}=z.object({reference:uuid}).parse(req.body);
    const result=await db.transaction(async tx=>{
      const charge=(await tx.query('SELECT * FROM charges WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!charge)throw new Problem(404,'Charge not found.');
      access(req.user,await lease(tx,charge.lease),['tenant'],false);
      const existing=(await tx.query('SELECT * FROM payments WHERE charge=$1',[id])).rows[0];
      if(existing){
        if(existing.reference!==reference)throw new Problem(409,'This charge is already paid.');
        return existing;
      }
      const {rows}=await tx.query('INSERT INTO payments (charge,reference,amount) VALUES ($1,$2,$3) RETURNING *',[id,reference,charge.amount]);
      await audit(tx,req.user.id,id,'charge.paid');
      return rows[0];
    });
    reply(res,result);
  });
  api.get('/maintenance',async(req,res)=>{
    const {rows}=await db.query(`SELECT m.*,p.name,u.label FROM maintenance m JOIN leases l ON l.id=m.lease JOIN units u ON u.id=l.unit
      JOIN properties p ON p.id=u.property WHERE l.tenant=$1 OR p.owner=$1 OR p.facility=$1 OR $2='admin' ORDER BY m.state,m.id LIMIT 100`,[req.user.id,req.user.role]);
    reply(res,rows);
  });
  api.post('/maintenance',async(req,res)=>{
    const input=z.object({lease:uuid,title:z.string().trim().min(4).max(100),detail:note}).parse(req.body);
    const record=await lease(db,input.lease);
    access(req.user,record,['tenant'],false);
    if(record.start_on>today()||record.end_on<=today())throw new Problem(422,'Maintenance requires an active lease.');
    const id=randomUUID();
    await db.transaction(async tx=>{
      await tx.query("INSERT INTO maintenance (id,lease,title,detail,state) VALUES ($1,$2,$3,$4,'open')",[id,input.lease,input.title,input.detail]);
      await audit(tx,req.user.id,id,'maintenance.opened');
    });
    reply(res,{id,state:'open'},201);
  });
  api.post('/maintenance/:id/actions',async(req,res)=>{
    allow(req.user,['facility','admin']);
    const id=uuid.parse(req.params.id);
    const {action,cost}=z.object({action:z.enum(['assign','resolve']),cost:z.number().int().min(0).max(50000000).default(0)}).parse(req.body);
    const state=action==='assign'?'assigned':'resolved';
    await db.transaction(async tx=>{
      const item=(await tx.query('SELECT * FROM maintenance WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!item)throw new Problem(404,'Request not found.');
      access(req.user,await lease(tx,item.lease),['facility']);
      if((action==='assign'&&item.state!=='open')||(action==='resolve'&&item.state!=='assigned'))throw new Problem(409,'This action is unavailable for the request.');
      await tx.query('UPDATE maintenance SET state=$2,assigned=$3,cost=$4 WHERE id=$1',[id,state,req.user.id,cost]);
      await audit(tx,req.user.id,id,'maintenance.'+state);
    });
    reply(res,{id,state});
  });
  api.get('/analytics',async(req,res)=>{
    allow(req.user,['owner','admin']);
    const {rows}=await db.query(`SELECT p.id,p.name,p.area,count(*)::int AS units,
      count(*) FILTER (WHERE EXISTS(SELECT 1 FROM leases l WHERE l.unit=u.id AND l.start_on<=current_date AND l.end_on>current_date))::int AS occupied,
      sum(u.rent)::float8 AS monthly,
      coalesce((SELECT sum(c.amount) FROM charges c JOIN leases l ON l.id=c.lease JOIN units x ON x.id=l.unit LEFT JOIN payments m ON m.charge=c.id
        WHERE x.property=p.id AND c.kind='rent' AND c.due<current_date AND m.charge IS NULL),0)::float8 AS arrears,
      coalesce((SELECT sum(m.cost) FROM maintenance m JOIN leases l ON l.id=m.lease JOIN units x ON x.id=l.unit WHERE x.property=p.id),0)::float8 AS maintenance
      FROM properties p JOIN units u ON u.property=p.id WHERE p.owner=$1 OR $2='admin' GROUP BY p.id ORDER BY p.name`,[req.user.id,req.user.role]);
    const result=await processData('/analytics',{items:rows},()=>({items:rows.map(p=>({...p,occupancy:Math.round(p.occupied*10000/p.units)/100,estimated_value:p.monthly*12/.06,yield_percent:6}))}));
    reply(res,result.items);
  });
  api.use((req,res,next)=>next(new Problem(404,'Endpoint not found.')));
  api.use((error,req,res,next)=>{
    const code=error instanceof Problem?error.status:error instanceof ZodError?400:error.code==='23505'?409:error.type==='entity.too.large'?413:error.type==='entity.parse.failed'?400:500;
    if(code===500)console.error(JSON.stringify({id:req.requestId,error:error.code||error.name}));
    res.status(code).json({error:{message:error instanceof Problem?error.message:code===409?'This record already exists.':code===400?'Check the request fields.':code===413?'The request is too large.':'The request could not be completed.',requestId:req.requestId}});
  });
  return api;
}
