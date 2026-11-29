import {randomUUID} from 'node:crypto';
export class Problem extends Error{
  constructor(status,message){super(message);this.status=status;}
}
export const today=()=>new Date().toISOString().slice(0,10);
export function validDate(value){
  if(!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw new Problem(400,'Choose a valid calendar date.');
  return value;
}
export function checkTerm(start,end){
  if(start<today()||start>=end||Date.parse(end)-Date.parse(start)>366*86400000)throw new Problem(422,'Choose a future term of up to one year.');
}
export const has=(user,roles)=>roles.includes(user.role);
export function allow(user,roles){
  if(!has(user,roles))throw new Problem(403,'This action is unavailable for your role.');
}
export function access(user,record,people,admin=true){
  if(!(admin&&user.role==='admin')&&!people.some(key=>record[key]===user.id))throw new Problem(404,'Record not found.');
}
export async function find(db,table,id,column='id'){
  const {rows}=await db.query(`SELECT * FROM ${table} WHERE ${column}=$1`,[id]);
  if(!rows.length)throw new Problem(404,'Record not found.');
  return rows[0];
}
export async function audit(db,actor,resource,event){
  await db.query('INSERT INTO audit VALUES ($1,$2,$3,$4,now())',[randomUUID(),actor,resource,event]);
}
export async function unit(db,id,lock=false){
  const {rows}=await db.query(`SELECT u.*,p.owner,p.broker,p.facility,p.name FROM units u JOIN properties p ON p.id=u.property WHERE u.id=$1 ${lock?'FOR UPDATE OF u':''}`,[id]);
  if(!rows.length)throw new Problem(404,'Unit not found.');
  return rows[0];
}
export async function lease(db,id,lock=false){
  const {rows}=await db.query(`SELECT l.*,l.start_on::text,l.end_on::text,p.owner,p.broker,p.facility,p.name,u.label FROM leases l
    JOIN units u ON u.id=l.unit JOIN properties p ON p.id=u.property WHERE l.id=$1 ${lock?'FOR UPDATE OF l':''}`,[id]);
  if(!rows.length)throw new Problem(404,'Lease not found.');
  return rows[0];
}
export async function ensureVacant(tx,unitId,start,end,except=null){
  const affected=await tx.query('SELECT 1 FROM leases WHERE unit=$1 AND start_on<$3::date AND end_on>$2::date AND ($4::uuid IS NULL OR id<>$4) LIMIT 1',[unitId,start,end,except]);
  if(affected.rows.length)throw new Problem(409,'An active lease overlaps these dates.');
}
export async function schedule(tx,id,start,end,rent,deposit){
  const {rows}=await tx.query(`SELECT day::date::text AS due FROM generate_series($1::date,$2::date-1,interval '1 month') day`,[start,end]);
  for(const {due} of rows)await tx.query("INSERT INTO charges VALUES ($1,$2,'rent',$3,$4)",[randomUUID(),id,due,rent]);
  if(deposit)await tx.query("INSERT INTO charges VALUES ($1,$2,'deposit',$3,$4)",[randomUUID(),id,start,rent*2]);
}
export function distance(lat,lon,toLat,toLon){
  const rad=value=>value*Math.PI/180;
  const a=Math.sin(rad(toLat-lat)/2)**2+Math.cos(rad(lat))*Math.cos(rad(toLat))*Math.sin(rad(toLon-lon)/2)**2;
  return Math.round(12742*Math.asin(Math.min(1,Math.sqrt(a)))*100)/100;
}
export async function processData(path,input,fallback){
  if(!process.env.PROCESSING_URL)return fallback();
  try{
    const response=await fetch(new URL(path,process.env.PROCESSING_URL),{method:'POST',headers:{'Content-Type':'application/json','X-Service-Key':process.env.SERVICE_KEY||''},body:JSON.stringify(input),signal:AbortSignal.timeout(2000)});
    if(response.ok)return await response.json();
  }catch{}
  throw new Problem(503,'Property processing is temporarily unavailable.');
}
