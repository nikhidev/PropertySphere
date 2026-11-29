import {PGlite} from '@electric-sql/pglite';
import pg from 'pg';
import {mkdir,readFile} from 'node:fs/promises';
import {dirname} from 'node:path';

export async function connect({url,path}={}){
  let db;
  if(url){
    const pool=new pg.Pool({connectionString:url});
    db={query:pool.query.bind(pool),close:pool.end.bind(pool),async transaction(work){
      const client=await pool.connect();
      try{await client.query('BEGIN');const result=await work(client);await client.query('COMMIT');return result;}
      catch(error){await client.query('ROLLBACK');throw error;}
      finally{client.release();}
    }};
  }else{
    if(path)await mkdir(dirname(path),{recursive:true});
    db=new PGlite(path);
  }
  const schema=await readFile(new URL('../db/schema.sql',import.meta.url),'utf8');
  await db.transaction(async tx=>{
    await tx.query('SELECT pg_advisory_xact_lock(10243)');
    if(url)await tx.query(schema);else await tx.exec(schema);
    await tx.query("INSERT INTO accounts VALUES ('owner','Meera Rao','owner'),('broker','Kabir Shah','broker'),('prospect','Aditi Menon','prospect'),('alternate','Rohan Das','prospect'),('tenant','Neha Patel','tenant'),('facility','Sahil Sen','facility'),('admin','Isha Verma','admin') ON CONFLICT DO NOTHING");
    await tx.query("INSERT INTO properties VALUES ('olive','owner','broker','facility','Olive Court','Indiranagar',12.9719,77.6412),('canopy','owner','broker','facility','Canopy House','Koramangala',12.9352,77.6245),('terrace','owner','broker','facility','Terrace Commons','Whitefield',12.9698,77.7500),('avenue','owner','broker','facility','Avenue Studios','Jayanagar',12.9299,77.5826) ON CONFLICT DO NOTHING");
    await tx.query("INSERT INTO units VALUES ('olive-2','olive','Apartment 204',2,4200000),('canopy-1','canopy','Apartment 106',1,3150000),('terrace-3','terrace','Apartment 308',3,5100000),('avenue-1','avenue','Apartment 115',1,2850000),('olive-existing','olive','Apartment 102',2,3900000) ON CONFLICT DO NOTHING");
    await tx.query("INSERT INTO listings VALUES ('olive','olive-2','A light-filled apartment on a quiet residential street.','/homes/olive.jpg',true),('canopy','canopy-1','A furnished one-bedroom close to cafes and local shops.','/homes/canopy.jpg',true),('terrace','terrace-3','A spacious home with a covered terrace.','/homes/terrace.jpg',true),('avenue','avenue-1','A compact home near parks and public transit.','/homes/avenue.jpg',true) ON CONFLICT DO NOTHING");
    await tx.query("INSERT INTO applications VALUES ('47d065d4-02f1-4643-8d96-6bd40f99eaa8','olive-existing','tenant',current_date-15,current_date+75,'leased') ON CONFLICT DO NOTHING");
    await tx.query("INSERT INTO leases VALUES ('87c2c8ed-10e1-45f3-8970-a46a22ec048f','47d065d4-02f1-4643-8d96-6bd40f99eaa8','olive-existing','tenant',current_date-15,current_date+75,3900000) ON CONFLICT DO NOTHING");
    await tx.query("INSERT INTO charges VALUES ('15fe82c1-56cb-4420-93df-0eefe243e96f','87c2c8ed-10e1-45f3-8970-a46a22ec048f','rent',current_date-15,3900000) ON CONFLICT DO NOTHING");
    await tx.query("INSERT INTO documents(id,lease) VALUES ('f03770bf-703f-4e63-8cac-982c21dc0228','87c2c8ed-10e1-45f3-8970-a46a22ec048f') ON CONFLICT DO NOTHING");
  });
  return db;
}
