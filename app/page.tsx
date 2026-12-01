'use client';

import {PublicSignup} from './public-signup';
import {FormEvent,useState} from 'react';
import {QueryClient,QueryClientProvider,useQuery,useQueryClient} from '@tanstack/react-query';
import {z} from 'zod';

type Account={id:string;name:string;role:string};
type Listing={id:string;unit:string;name:string;description:string;area:string;rent:number;beds:number;label:string;image:string;lat:number;lon:number;distance?:number};
type Application={id:string;name:string;label:string;applicant:string;start_on:string;end_on:string;state:string;contract_accepted:boolean;rent:number};
type Inquiry={id:string;name:string;label:string;applicant:string;message:string;visit_on:string|null;status:string};
type Lease={id:string;name:string;label:string;tenant:string;start_on:string;end_on:string;rent:number;document:string|null};
type Charge={id:string;name:string;kind:string;due:string;amount:number;state:string};
type Maintenance={id:string;name:string;label:string;title:string;detail:string;state:string;cost:number};
type Inventory={unit:string;name:string;area:string;label:string;rent:number;listing:string|null;active:boolean|null};
type Analytics={id:string;name:string;occupancy:number;arrears:number;maintenance:number;estimated_value:number};
type Tab='Explore'|'Applications'|'Tenancy'|'Maintenance'|'Management';
type Mode='account'|'inquiry'|'apply'|'visit'|'renew'|'maintenance'|'resolve';
const roleTabs:Record<string,Tab[]>={
  prospect:['Explore','Applications','Tenancy','Maintenance'],
  tenant:['Tenancy','Maintenance'],
  broker:['Applications','Management','Explore'],
  owner:['Management','Applications','Tenancy','Maintenance'],
  facility:['Maintenance'],
  admin:['Management','Applications','Tenancy','Maintenance','Explore'],
};
const signInRoles=[['prospect','Prospective tenant'],['tenant','Tenant'],['owner','Property owner'],['broker','Broker'],['facility','Facility manager'],['admin','Administrator']];
const accounts=[['prospect','Prospective tenant'],['alternate','Second applicant'],['tenant','Active tenant'],['owner','Property owner'],['broker','Broker'],['facility','Facility manager'],['admin','Administrator']];
const money=(value:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(value/100);
const iso=(days=0)=>new Date(Date.now()+days*86400000).toISOString().slice(0,10);
const termCheck=z.object({start:z.string(),end:z.string()}).refine(term=>term.end>term.start,'End date must follow the start date.');
async function api<T>(path:string,method='GET',body?:unknown):Promise<T>{
  const result=await fetch('/api/v1'+path,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
  const json=await result.json();
  if(!result.ok)throw new Error(json.error?.message||'The request could not be completed.');
  return json.data;
}
export default function Page(){
  const [client]=useState(()=>new QueryClient({defaultOptions:{queries:{retry:false,refetchOnWindowFocus:false}}}));
  return <QueryClientProvider client={client}><Workspace/></QueryClientProvider>;
}
function Workspace(){
  const cache=useQueryClient();
  const [tab,setTab]=useState<Tab|null>(null);
  const [filter,setFilter]=useState({q:'',beds:'0',budget:'',near:false});
  const [criteria,setCriteria]=useState(filter);
  const [listing,setListing]=useState<Listing|null>(null);
  const [modal,setModal]=useState<{mode:Mode;id:string;date?:string}|null>(null);
  const [account,setAccount]=useState('');
  const [password,setPassword]=useState('');
  const [signInRole,setSignInRole]=useState('prospect');
  const [notice,setNotice]=useState('');
  const [failed,setFailed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [references,setReferences]=useState<Record<string,string>>({});
  const config=useQuery({queryKey:['config'],queryFn:()=>api<{demo:boolean;registrationEnabled:boolean}>('/config')}).data;
  const user=useQuery({queryKey:['user'],queryFn:()=>api<Account>('/auth/me').catch(()=>null)}).data;
  const role=user?.role||'';
  const visibleTabs=roleTabs[role]||['Explore'] as Tab[];
  const currentTab=tab&&visibleTabs.includes(tab)?tab:visibleTabs[0];
  const manager=['owner','broker','admin'].includes(role);
  const owner=['owner','admin'].includes(role);
  const shopper=['prospect','tenant'].includes(role);
  const params=new URLSearchParams({q:criteria.q,beds:criteria.beds});
  if(criteria.budget)params.set('max',String(Number(criteria.budget)*100));
  if(criteria.near){params.set('lat','12.9716');params.set('lon','77.5946');params.set('radius','12');}
  const properties=useQuery({queryKey:['listings',params.toString()],queryFn:()=>api<{items:Listing[];total:number}>('/listings?'+params)});
  const inquiries=useQuery({queryKey:['inquiries',user?.id],queryFn:()=>api<Inquiry[]>('/inquiries'),enabled:!!user&&currentTab==='Applications'});
  const applications=useQuery({queryKey:['applications',user?.id],queryFn:()=>api<Application[]>('/applications'),enabled:!!user&&currentTab==='Applications'});
  const leases=useQuery({queryKey:['leases',user?.id],queryFn:()=>api<Lease[]>('/leases'),enabled:!!user&&['Tenancy','Maintenance'].includes(currentTab)});
  const charges=useQuery({queryKey:['charges',user?.id],queryFn:()=>api<Charge[]>('/charges'),enabled:!!user&&currentTab==='Tenancy'});
  const tickets=useQuery({queryKey:['maintenance',user?.id],queryFn:()=>api<Maintenance[]>('/maintenance'),enabled:!!user&&currentTab==='Maintenance'});
  const inventory=useQuery({queryKey:['inventory',user?.id],queryFn:()=>api<Inventory[]>('/inventory'),enabled:manager&&currentTab==='Management'});
  const analytics=useQuery({queryKey:['analytics',user?.id],queryFn:()=>api<Analytics[]>('/analytics'),enabled:owner&&currentTab==='Management'});
  const active=leases.data?.filter(item=>item.tenant===user?.id&&item.start_on<=iso()&&item.end_on>iso())||[];
  function navigate(value:Tab){
    setTab(value);setListing(null);setNotice('');
    if(value!=='Explore'&&!user)setModal({mode:'account',id:''});
  }
  function open(mode:Mode,id='',date?:string){setNotice('');setModal({mode,id,date});}
  async function run(work:()=>Promise<string>){
    setBusy(true);setNotice('');setFailed(false);
    try{setNotice(await work());await cache.invalidateQueries({predicate:q=>q.queryKey[0]!=='config'});}
    catch(error){setFailed(true);setNotice(error instanceof Error?error.message:'Try again.');}
    finally{setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>,work:(form:FormData)=>Promise<string>){
    event.preventDefault();const data=new FormData(event.currentTarget);void run(()=>work(data));
  }
  function post(path:string,body:unknown,message:string){
    void run(async()=>{await api(path,'POST',body);return message;});
  }
  function pay(charge:Charge){
    const reference=references[charge.id]||crypto.randomUUID();
    setReferences({...references,[charge.id]:reference});
    post('/charges/'+charge.id+'/pay',{reference},'Simulated payment recorded.');
  }
  function start(mode:'apply'|'inquiry',item:Listing){
    if(!user){open('account');return;}
    open(mode,item.unit);
  }
  const accountLabel=user?accounts.find(([id])=>id===user.id)?.[1]||user.role:'';
  const dialogNames:Record<Mode,string>={account:'Your account',inquiry:'Request a visit',apply:'Apply for this home',visit:'Schedule site visit',renew:'Renew lease',maintenance:'New maintenance request',resolve:'Resolve request'};
  const searchErrors=[inquiries,applications,leases,charges,tickets,inventory,analytics].filter(q=>q.error);
  return <>
    <header className="top"><div className="shell navline">
      <button className="brand" onClick={()=>navigate('Explore')}><span>⌂</span> PropertySphere</button>
      <nav aria-label="Workspace" className={!user?'public-nav':undefined}>{visibleTabs.map(item=><button key={item} aria-current={currentTab===item?'page':undefined} onClick={()=>navigate(item)}>{item}</button>)}</nav>
      <button className="secondary account" onClick={()=>open('account')}>{user?user.name:'Sign in'}{accountLabel&&<small>{accountLabel}</small>}</button>
    </div></header>
    <main>
    {currentTab==='Explore'&&<>
      <section className="hero"><div className="shell hero-copy"><p>RENTALS IN BENGALURU</p><h1>Find a place<br/>to call home.</h1><p>Explore available homes, book a visit, and manage your tenancy in one place.</p></div></section>
      <div className="shell">
        <form className="search" onSubmit={event=>{event.preventDefault();setCriteria({...filter});setNotice('');}}>
          <label>Neighborhood or property<input placeholder="e.g. Indiranagar" value={filter.q} onChange={e=>setFilter({...filter,q:e.target.value})}/></label>
          <label>Bedrooms<select value={filter.beds} onChange={e=>setFilter({...filter,beds:e.target.value})}><option value="0">Any size</option><option value="1">1+ bedrooms</option><option value="2">2+ bedrooms</option><option value="3">3+ bedrooms</option></select></label>
          <label>Monthly budget<select value={filter.budget} onChange={e=>setFilter({...filter,budget:e.target.value})}><option value="">Any budget</option><option value="35000">Up to ₹35,000</option><option value="45000">Up to ₹45,000</option><option value="55000">Up to ₹55,000</option></select></label>
          <button className="primary">Search homes</button>
        </form>
        <section className="catalog"><div className="heading"><div><h2>{criteria.q?'Homes matching “'+criteria.q+'”':'Available homes'}</h2><p>{properties.data?properties.data.total+' results':'Browse our rental portfolio'}</p></div>
          <label className="check"><input type="checkbox" checked={filter.near} onChange={e=>{const near=e.target.checked;setFilter({...filter,near});setCriteria({...criteria,near});}}/> Within 12 km of central Bengaluru</label></div>
          {notice&&!modal&&!listing&&<p className={'notice '+(failed?'error':'')} role={failed?'alert':'status'}>{notice}</p>}
          {properties.isPending&&<p>Searching homes…</p>}{properties.error&&<p role="alert">{properties.error.message}</p>}
          {properties.data?.total===0&&<p className="panel">No homes meet those filters.</p>}
          <div className="cards">{properties.data?.items.map(item=><article key={item.id} className="card">
            <img src={item.image} alt=""/><div className="card-body"><p className="area">{item.area}{item.distance!==undefined?' · '+item.distance+' km':''}</p><h3>{item.name}</h3><p>{item.beds} {item.beds===1?'bedroom':'bedrooms'} · {item.label}</p><p>{item.description}</p><div className="card-end"><strong>{money(item.rent)} <small>/ mo</small></strong><button className="secondary" onClick={()=>{setListing(item);setNotice('');}}>View home</button></div></div>
          </article>)}</div>
        </section>
      </div>
    </>}
    {currentTab!=='Explore'&&<section className="shell workspace">
      <div className="heading"><div><h1>{currentTab}</h1><p>{{Applications:'Review rental applications, inquiries and visits.',Tenancy:'See lease dates, deposit charges and rent status.',Maintenance:'Track repair requests from assignment to resolution.',Management:'Manage listings and review portfolio indicators.'}[currentTab]}</p></div>
      {currentTab==='Maintenance'&&active.length>0&&<button className="primary" onClick={()=>open('maintenance')}>New request</button>}</div>
      {notice&&!modal&&<p className={'notice '+(failed?'error':'')} role={failed?'alert':'status'}>{notice}</p>}
      {!user&&<button className="primary" onClick={()=>open('account')}>Sign in to continue</button>}
      {searchErrors.map(q=><p key={q.error?.message} className="notice error" role="alert">{q.error?.message}</p>)}
      {user&&currentTab==='Applications'&&<>
        <section className="panel"><h2>Rental applications</h2>{applications.isPending&&<p>Loading applications…</p>}
          {applications.data?.length===0&&<p>No applications yet.</p>}
          {applications.data?.map(item=><article className="record" key={item.id}><div><h3>{item.name} · {item.label}</h3><p>{item.start_on} to {item.end_on}{manager?' · '+item.applicant:''}</p>{item.state==='approved'&&!item.contract_accepted&&<p>Sample terms: {money(item.rent)} monthly, {money(item.rent*2)} deposit. Demo agreement only.</p>}</div>
            <div className="chips"><span className={'badge '+item.state}>{item.state}</span>
              {manager&&item.state==='pending'&&<><button className="primary" disabled={busy} onClick={()=>post('/applications/'+item.id+'/actions',{action:'approve'},'Application approved. Activate the lease to confirm tenancy.')}>Approve</button><button className="secondary" disabled={busy} onClick={()=>post('/applications/'+item.id+'/actions',{action:'reject'},'Application rejected.')}>Reject</button></>}
              {item.state==='approved'&&!item.contract_accepted&&<span className="badge">Awaiting sample terms</span>}
              {item.state==='approved'&&item.contract_accepted&&<span className="badge">Sample terms accepted</span>}
              {shopper&&item.applicant===user.id&&item.state==='approved'&&!item.contract_accepted&&<button className="secondary" disabled={busy} onClick={()=>post('/applications/'+item.id+'/actions',{action:'accept'},'Sample terms accepted. The owner can now activate the lease.')}>Accept sample terms</button>}
              {owner&&item.state==='approved'&&item.contract_accepted&&<button className="primary" disabled={busy} onClick={()=>post('/applications/'+item.id+'/actions',{action:'activate'},'Lease activated. Rent and deposit charges are ready.')}>Activate lease</button>}
            </div></article>)}
        </section>
        <section className="panel"><h2>Inquiries and visits</h2>{inquiries.data?.length===0&&<p>No inquiries yet.</p>}{inquiries.data?.map(item=><article className="record" key={item.id}>
          <div><h3>{item.name} · {item.label}</h3><p>{item.message}</p>{item.visit_on&&<p>{item.status==='scheduled'?'Scheduled visit':'Requested visit'} {item.visit_on}</p>}</div>
          <div className="chips"><span className="badge">{item.status}</span>{manager&&<button className="secondary" onClick={()=>open('visit',item.id,item.visit_on||iso(1))}>Schedule visit</button>}</div></article>)}</section>
      </>}
      {user&&currentTab==='Tenancy'&&<>
        <section className="panel"><h2>Leases</h2>{leases.isPending&&<p>Loading leases…</p>}
          {leases.data?.length===0&&<p>No confirmed leases.</p>}{leases.data?.map(item=><article className="record" key={item.id}><div><h3>{item.name} · {item.label}</h3><p>{item.start_on} to {item.end_on} · {money(item.rent)} / month</p></div>
          <div className="chips">{item.document&&<a className="secondary" href={'/api/v1/documents/'+item.document}>Download sample lease</a>}{owner&&item.end_on>=iso()&&<button className="secondary" onClick={()=>open('renew',item.id,item.end_on)}>Renew lease</button>}</div></article>)}</section>
        <section className="panel"><h2>Rent and deposit</h2>{charges.data?.length===0&&<p>No charges yet.</p>}{charges.data?.map(item=><article className="record" key={item.id}><div><h3>{item.name} · {item.kind==='deposit'?'Deposit':'Rent'}</h3><p>Due {item.due}</p></div><div className="chips"><strong>{money(item.amount)}</strong><span className={'badge '+item.state}>{item.state}</span>{shopper&&item.state!=='paid'&&<button className="secondary" disabled={busy} onClick={()=>pay(item)}>Simulate payment</button>}</div></article>)}</section>
      </>}
      {user&&currentTab==='Maintenance'&&<section className="panel"><h2>Repair requests</h2>{tickets.isPending&&<p>Loading requests…</p>}
        {tickets.data?.length===0&&<p>No repair requests yet.</p>}{tickets.data?.map(item=><article className="record" key={item.id}><div><h3>{item.title}</h3><p>{item.name} · {item.label}</p><p>{item.detail}</p>{item.state==='resolved'&&<p>Recorded cost {money(item.cost)}</p>}</div><div className="chips"><span className={'badge '+item.state}>{item.state}</span>{['facility','admin'].includes(role)&&item.state==='open'&&<button className="primary" disabled={busy} onClick={()=>post('/maintenance/'+item.id+'/actions',{action:'assign'},'Request assigned.')}>Assign to me</button>}
        {['facility','admin'].includes(role)&&item.state==='assigned'&&<button className="secondary" onClick={()=>open('resolve',item.id)}>Resolve request</button>}</div></article>)}</section>}
      {user&&currentTab==='Management'&&<>
        {!manager&&<p className="panel">Listing management is available to authorized owners and brokers.</p>}
        {manager&&<section className="panel"><h2>Units and listings</h2>{inventory.data?.map(item=><article className="record" key={item.unit}><div><h3>{item.name} · {item.label}</h3><p>{item.area} · {money(item.rent)} / month</p></div><div className="chips"><span className="badge">{item.listing?(item.active?'Published':'Paused'):'No listing'}</span>{item.listing&&<button className="secondary" disabled={busy} onClick={()=>void run(async()=>{await api('/listings/'+item.listing,'PATCH',{active:!item.active});return item.active?'Listing paused.':'Listing published.';})}>{item.active?'Pause listing':'Publish listing'}</button>}</div></article>)}</section>}
        {owner&&<section className="panel"><h2>Portfolio indicators</h2><p>Indicative valuation uses a 6% gross yield assumption.</p>{analytics.data?.map(item=><article className="record" key={item.id}><h3>{item.name}</h3><div className="chips"><span>{item.occupancy}% occupied</span><span>{money(item.arrears)} arrears</span><span>{money(item.maintenance)} maintenance</span><span>{money(item.estimated_value)} estimated value</span></div></article>)}</section>}
      </>}
    </section>}
    </main>
    <footer><div className="shell">PropertySphere · Synthetic listings, sample documents and simulated payments</div></footer>
    {listing&&!modal&&<Dialog title={listing.name} close={()=>setListing(null)}><img className="detail-image" src={listing.image} alt="Illustrative interior"/><p>{listing.area} · {listing.label} · {listing.beds} bedrooms</p><p>{listing.description}</p><p><strong>{money(listing.rent)} / month</strong></p><a href={'https://www.openstreetmap.org/?mlat='+listing.lat+'&mlon='+listing.lon+'#map=15/'+listing.lat+'/'+listing.lon} target="_blank" rel="noreferrer">View neighborhood on OpenStreetMap</a>
      {(shopper||!user)&&<div className="chips dialog-actions"><button className="secondary" onClick={()=>start('inquiry',listing)}>Request visit</button><button className="primary" onClick={()=>start('apply',listing)}>Apply for home</button></div>}
    </Dialog>}
    {modal&&<Dialog title={dialogNames[modal.mode]} close={()=>setModal(null)}>
      {notice&&<p className={'notice '+(failed?'error':'')} role={failed?'alert':'status'}>{notice}</p>}
      {modal.mode==='account'&&!user&&config?.registrationEnabled&&<PublicSignup busy={busy} submit={event=>submit(event,async form=>{
        const next=await api<Account>('/auth/register','POST',{account:form.get('account'),name:form.get('name'),password:form.get('password')});
        cache.setQueryData(['user'],next);setTab(roleTabs[next.role][0]);setListing(null);setModal(null);return 'Signed in as '+next.name+'.';
      })}/>}
      <form onSubmit={event=>submit(event,async form=>{
        const value=(key:string)=>String(form.get(key)||'');
        const {id,date:previous,mode}=modal;
        let message='';
        if(mode==='account'){
          if(user&&!config?.demo)throw new Error('Sign out before using a different account.');
          const next=await api<Account>('/auth/login','POST',{account:config?.demo?(account||'prospect'):account.trim().toLowerCase(),password,role:config?.demo?undefined:signInRole});
          cache.setQueryData(['user'],next);if(!config?.demo){setTab(roleTabs[next.role][0]);setListing(null);}setPassword('');setAccount('');message='Signed in as '+next.name+'.';
        }
        if(mode==='apply'){
          const checked=termCheck.safeParse({start:value('start'),end:value('end')});
          if(!checked.success)throw new Error(checked.error.issues[0].message);
          await api('/applications','POST',{unit:id,...checked.data});setTab('Applications');setListing(null);message='Application submitted for review.';
        }
        if(mode==='inquiry'){
          await api('/inquiries','POST',{unit:id,message:value('message'),visit:value('date')||undefined});setTab('Applications');setListing(null);message='Visit request sent.';
        }
        if(mode==='visit'){await api('/inquiries/'+id+'/visit','POST',{day:value('date')});message='Site visit scheduled.';}
        if(mode==='renew'){
          if(previous&&value('date')<=previous)throw new Error('Choose an end date after the current lease ends.');
          await api('/leases/'+id+'/renew','POST',{end:value('date')});message='Lease renewed.';
        }
        if(mode==='maintenance'){await api('/maintenance','POST',{lease:value('lease'),title:value('title'),detail:value('detail')});message='Maintenance request created.';}
        if(mode==='resolve'){await api('/maintenance/'+id+'/actions','POST',{action:'resolve',cost:Math.round(Number(value('cost'))*100)});message='Request resolved.';}
        setModal(null);return message;
      })}>
        {modal.mode==='account'&&<>
          {config?.demo?<label>Account<select value={account||'prospect'} onChange={e=>setAccount(e.target.value)}>{accounts.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>:
            user?<p>Signed in as <strong>{user.name}</strong> · {accountLabel}</p>:<>
              <label>Sign in as<select value={signInRole} onChange={e=>setSignInRole(e.target.value)}>{signInRoles.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
              <label>Username<input name="username" autoComplete="username" autoCapitalize="none" required value={account} onChange={e=>setAccount(e.target.value)}/></label>
              <label>Password<input name="password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
            </>}
        </>}
        {modal.mode==='apply'&&<><label>Move-in date<input name="start" type="date" min={iso()} defaultValue={iso(7)} required/></label><label>Lease end date<input name="end" type="date" defaultValue={iso(97)} required/></label></>}
        {modal.mode==='inquiry'&&<><label>Preferred visit date<input name="date" type="date" min={iso()} defaultValue={iso(2)}/></label><label>Message<textarea name="message" required minLength={5} maxLength={500}/></label></>}
        {modal.mode==='visit'&&<label>Visit date<input name="date" type="date" min={iso()} required defaultValue={modal.date}/></label>}
        {modal.mode==='renew'&&<label>New lease end date<input name="date" type="date" min={modal.date} required/></label>}
        {modal.mode==='maintenance'&&<><label>Lease<select name="lease" required>{active.map(item=><option key={item.id} value={item.id}>{item.name} · {item.label}</option>)}</select></label><label>Title<input name="title" required minLength={4} maxLength={100}/></label><label>Description<textarea name="detail" required minLength={5} maxLength={500}/></label></>}
        {modal.mode==='resolve'&&<label>Repair cost (₹)<input type="number" name="cost" min="0" max="500000" step=".01" defaultValue="0" required/></label>}
        <div className="chips">{(modal.mode!=='account'||!user||config?.demo)&&<button className="primary" disabled={busy}>{modal.mode==='account'?(user?'Switch account':'Sign in'):modal.mode==='apply'?'Submit application':modal.mode==='inquiry'?'Send visit request':'Save'}</button>}
          {modal.mode==='account'&&user&&<button className="secondary" type="button" disabled={busy} onClick={()=>void run(async()=>{await api('/auth/logout','POST');cache.setQueryData(['user'],null);setAccount('');setPassword('');setTab('Explore');setModal(null);return 'Signed out.';})}>Sign out</button>}</div>
      </form>
    </Dialog>}
  </>;
}
function Dialog({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){
  return <dialog ref={element=>{if(element&&!element.open)element.showModal();}} onCancel={event=>{event.preventDefault();close();}} aria-label={title}>
    <div className="dialog-head"><h2>{title}</h2><button className="secondary" onClick={close}>Close</button></div>{children}</dialog>;
}
