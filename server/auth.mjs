import {publicAccounts,username} from './public-accounts.mjs';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {Problem} from './rules.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const tokenFrom=req=>/(?:^|;\s*)property_session=([\w-]{43})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
const accounts=z.enum(['owner','broker','prospect','alternate','tenant','facility','admin']);
export function auth(api,db,{demo=false,secure=false,passwords={},registrationEnabled=false}={}){
  const cookie={httpOnly:true,secure,sameSite:'strict',path:'/',maxAge:28800000};
  const publicUsers=publicAccounts(db,Problem,'prospect',registrationEnabled);
  async function issue(req,res,user,rotate=false){
    const token=randomBytes(32).toString('base64url');
    const previous=tokenFrom(req);
    await db.transaction(async tx=>{
      if(previous){
        const result=await tx.query('DELETE FROM sessions WHERE token=$1 RETURNING token',[digest(previous)]);
        if(rotate&&!result.rows.length)throw new Problem(401,'Session already rotated.');
      }
      await tx.query("INSERT INTO sessions (token,account,expires,password_verified) VALUES ($1,$2,now()+interval '8 hours',$3)",[digest(token),user.id,!demo]);
    });
    res.cookie('property_session',token,cookie).json({data:user});
  }
  api.get('/config',(req,res)=>res.json({data:{demo,registrationEnabled}}));
  api.post('/auth/register',async(req,res)=>{
    await issue(req,res,await publicUsers.create(req.body));
  });
  api.post('/auth/login',async(req,res)=>{
    const {account,password,role:selectedRole}=z.object({account:username,password:z.string().max(128).optional(),role:z.enum(['prospect','tenant','owner','broker','facility','admin']).optional()}).parse(req.body);
    const seeded=accounts.safeParse(account).success;
    if(!demo||!seeded){
      publicUsers.limit('login:'+account,12);
      const expected=seeded&&Object.hasOwn(passwords,account)?passwords[account]:null;
      const verified=seeded
        ?typeof expected==='string'&&expected.length>=16&&timingSafeEqual(Buffer.from(digest(expected)),Buffer.from(digest(password||'')))
        :await publicUsers.verify(account,password);
      if(!verified)throw new Problem(401,'Invalid username or password.');
    }
    const {rows}=await db.query('SELECT * FROM accounts WHERE id=$1',[account]);
    if(!rows.length)throw new Problem(401,'Invalid username or password.');
    if(selectedRole&&rows[0].role!==selectedRole)throw new Problem(401,'Account does not match the selected role.');
    await issue(req,res,rows[0]);
  });
  api.use(async(req,res,next)=>{
    const token=tokenFrom(req);
    if(!token)throw new Problem(401,'Sign in to continue.');
    const {rows}=await db.query('SELECT a.* FROM accounts a JOIN sessions s ON s.account=a.id WHERE s.token=$1 AND s.expires>now() AND ($2::boolean OR s.password_verified)',[digest(token),demo]);
    if(!rows.length)throw new Problem(401,'Sign in again.');
    req.user=rows[0];next();
  });
  api.get('/auth/me',(req,res)=>res.json({data:req.user}));
  api.post('/auth/refresh',(req,res)=>issue(req,res,req.user,true));
  api.post('/auth/logout',async(req,res)=>{
    await db.query('DELETE FROM sessions WHERE token=$1',[digest(tokenFrom(req))]);
    res.clearCookie('property_session',{httpOnly:true,secure,sameSite:'strict',path:'/'});
    res.json({data:{signedOut:true}});
  });
}
