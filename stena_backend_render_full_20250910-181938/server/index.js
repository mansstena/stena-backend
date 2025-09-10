
import express from 'express';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json({limit:'10mb'}));

const SECRET='stena-demo-secret';
const DATA=(n)=>JSON.parse(fs.readFileSync(path.join(__dirname,'data',n),'utf-8'));
const WRITE=(n,obj)=>fs.writeFileSync(path.join(__dirname,'data',n), JSON.stringify(obj,null,2));

// AUTH
app.post('/api/auth/login',(req,res)=>{
  const {email,password}=req.body||{};
  const u = DATA('users.json').find(x=>x.email===String(email).toLowerCase() && x.password===password);
  if(!u) return res.status(401).json({error:'invalid'});
  const token=jwt.sign({id:u.id,email:u.email,role:u.role}, SECRET, {expiresIn:'24h'});
  res.json({token,user:{id:u.id,email:u.email,name:u.name,role:u.role,vessel:u.vessel,dept:u.dept,group:u.group,rank:u.rank}});
});
function auth(req,res,next){
  const h=req.headers.authorization||''; const t=h.startsWith('Bearer ')?h.slice(7):null;
  if(!t) return res.status(401).json({error:'no_token'});
  try{ req.user=jwt.verify(t,SECRET); next(); } catch(e){ return res.status(401).json({error:'bad_token'}); }
}
app.get('/api/me',auth,(req,res)=>{
  const u=DATA('users.json').find(x=>x.id===req.user.id);
  res.json({user:{id:u.id,email:u.email,name:u.name,role:u.role,vessel:u.vessel,dept:u.dept,group:u.group,rank:u.rank, base_monthly:u.base_monthly, overtime_rate:u.overtime_rate, allowance_daily:u.allowance_daily}});
});

// CREW
app.get('/api/crew/schedule',auth,(req,res)=>{ const s=DATA('schedules.json'); res.json({days:s[req.user.email]||[]}); });
app.get('/api/crew/certs',auth,(req,res)=>{ const c=DATA('certs.json'); res.json({certs:c[req.user.email]||[]}); });
app.get('/api/crew/payslips',auth,(req,res)=>{ const slips=DATA('payslips.json').filter(p=>p.email===req.user.email); res.json({payslips:slips}); });

// CHIEF
app.get('/api/chief/team',auth,(req,res)=>{
  const users=DATA('users.json'); const me=users.find(u=>u.id===req.user.id);
  const team=users.filter(u=>u.role==='crew'&&u.vessel===me.vessel&&u.dept==='Maskin');
  const schedules=DATA('schedules.json');
  res.json({team:team.map(t=>({id:t.id,name:t.name,email:t.email,rank:t.rank})), schedules});
});
app.get('/api/chief/certs',auth,(req,res)=>{
  const users=DATA('users.json'); const me=users.find(u=>u.id===req.user.id);
  const team=users.filter(u=>u.role==='crew'&&u.vessel===me.vessel&&u.dept==='Maskin');
  const certs=DATA('certs.json'); const rules=DATA('cert_rules.json');
  const key='Maskin:Motorman';
  const reqs=rules[key]||[];
  const result = Object.fromEntries(team.map(t=>{
    const have=(certs[t.email]||[]); 
    const status=reqs.map(r=>({type:r, ok: !!have.find(h=>h.type===r), expires: (have.find(h=>h.type===r)||{}).expires||null }));
    return [t.email, status];
  }));
  res.json({requirements:reqs, status:result});
});
app.get('/api/chief/rest_audit',auth,(req,res)=>{
  const users=DATA('users.json'); const me=users.find(u=>u.id===req.user.id);
  const journals=DATA('journals.json').filter(j=>j.vessel===me.vessel);
  const perDay={};
  journals.forEach(j=>{ const key=j.person_email+'|'+j.date; perDay[key]=(perDay[key]||0)+Number(j.hours||0); });
  const violations={};
  const persons=[...new Set(journals.map(j=>j.person_email))];
  persons.forEach(p=>{
    violations[p]=[];
    for(let d=1; d<=30; d++){
      const date=`2025-09-${String(d).padStart(2,'0')}`;
      const worked = perDay[p+'|'+date]||0;
      if(worked>14) violations[p].push({date, rule:'>14h work/day', value:worked});
      if((24-worked)<10) violations[p].push({date, rule:'<10h rest/day', value:24-worked});
      let sum=0; for(let k=d-6; k<=d; k++){ if(k>=1){ const dd=`2025-09-${String(k).padStart(2,'0')}`; sum+=(perDay[p+'|'+dd]||0);} }
      if(sum>72) violations[p].push({date, rule:'>72h work in 7 days', value:sum});
    }
  });
  res.json({violations});
});
app.get('/api/chief/journal',auth,(req,res)=>{
  const users=DATA('users.json'); const me=users.find(u=>u.id===req.user.id);
  const js=DATA('journals.json').filter(j=>j.vessel===me.vessel);
  res.json({entries:js});
});
app.post('/api/chief/journal',auth,(req,res)=>{
  const users=DATA('users.json'); const me=users.find(u=>u.id===req.user.id);
  const all=DATA('journals.json'); const payload=req.body||{};
  payload.id=(all[all.length-1]?.id||0)+1; payload.vessel=me.vessel; payload.chief=me.email; payload.created_at=new Date().toISOString();
  all.push(payload); WRITE('journals.json',all); res.json({ok:true,entry:payload});
});
app.get('/api/chief/requests',auth,(req,res)=>{
  const users=DATA('users.json'); const me=users.find(u=>u.id===req.user.id);
  const all=DATA('requests.json').filter(r=>r.vessel===me.vessel);
  res.json({requests:all});
});
app.post('/api/chief/requests',auth,(req,res)=>{
  const users=DATA('users.json'); const me=users.find(u=>u.id===req.user.id);
  const all=DATA('requests.json'); const payload=req.body||{};
  payload.id=(all[all.length-1]?.id||0)+1; payload.vessel=me.vessel; payload.status='submitted'; payload.created_at=new Date().toISOString();
  all.push(payload); WRITE('requests.json',all); res.json({ok:true,request:payload});
});

// CHAT
app.get('/api/chat/threads',auth,(req,res)=>{
  const u=DATA('users.json').find(x=>x.id===req.user.id);
  const threads=DATA('threads.json').filter(t=>t.participants.includes(u.email));
  res.json({threads});
});
app.get('/api/chat/thread/:id',auth,(req,res)=>{
  const u=DATA('users.json').find(x=>x.id===req.user.id); const id=Number(req.params.id);
  const t=DATA('threads.json').find(x=>x.id===id); if(!t||!t.participants.includes(u.email)) return res.status(404).json({error:'not_found'});
  const msgs=DATA('messages.json').filter(m=>m.thread_id===id);
  res.json({thread:t,messages:msgs});
});
app.post('/api/chat/send',auth,(req,res)=>{
  const {thread_id,text,to}=req.body||{}; const me=DATA('users.json').find(u=>u.id===req.user.id);
  let threads=DATA('threads.json'); let messages=DATA('messages.json');
  let t=threads.find(x=>x.id===thread_id);
  if(!t){
    if(!to) return res.status(400).json({error:'no_thread'});
    t={id:(threads[threads.length-1]?.id||0)+1,title:'Samtal',participants:[me.email,to]}; threads.push(t); WRITE('threads.json',threads);
  }
  const mid=(messages[messages.length-1]?.id||0)+1;
  const msg={id:mid, thread_id:t.id, from:me.email, text, created_at:new Date().toISOString()};
  messages.push(msg); WRITE('messages.json',messages);
  res.json({ok:true,message:msg});
});

// ADMIN
app.get('/api/admin/users',auth,(req,res)=>{
  const me=DATA('users.json').find(u=>u.id===req.user.id); if(me.role!=='admin') return res.status(403).json({error:'forbidden'});
  const users=DATA('users.json'); res.json({users});
});
app.post('/api/admin/user/:id/pay',auth,(req,res)=>{
  const me=DATA('users.json').find(u=>u.id===req.user.id); if(me.role!=='admin') return res.status(403).json({error:'forbidden'});
  const id=Number(req.params.id); const users=DATA('users.json'); const u=users.find(x=>x.id===id); if(!u) return res.status(404).json({error:'not_found'});
  const {base_monthly, overtime_rate, allowance_daily} = req.body||{};
  u.base_monthly=Number(base_monthly)||0; u.overtime_rate=Number(overtime_rate)||0; u.allowance_daily=Number(allowance_daily)||0;
  WRITE('users.json',users); res.json({ok:true,user:u});
});
function daysInMonth(y,m){ return new Date(y,m,0).getDate(); }
app.post('/api/admin/run_payroll',auth,(req,res)=>{
  const me=DATA('users.json').find(u=>u.id===req.user.id); if(me.role!=='admin') return res.status(403).json({error:'forbidden'});
  const {year, month} = req.body||{}; 
  const users=DATA('users.json'); const schedules=DATA('schedules.json'); const journals=DATA('journals.json');
  const slips=DATA('payslips.json');
  const period=`${year}-${String(month).padStart(2,'0')}`;
  users.filter(u=>u.role!=='admin').forEach(u=>{
    const days = daysInMonth(year, month);
    const sched = schedules[u.email]||[];
    let onDays=0; for(let d=1; d<=Math.min(days, sched.length); d++){ if(sched[d-1]===1) onDays++; }
    const overtimeHours = journals.filter(j=>j.person_email===u.email && j.date.startsWith(period)).reduce((s,j)=>s+Number(j.hours||0),0);
    const gross = (u.base_monthly||0) + onDays*(u.allowance_daily||0) + overtimeHours*(u.overtime_rate||0);
    const tax = Math.round(gross*0.32);
    const net = gross - tax;
    const slip = {email:u.email, name:u.name, period, onDays, overtimeHours, items:[
      {label:'Grundlön', amount:u.base_monthly||0},
      {label:'Tillägg (dagar ombord)', amount:onDays*(u.allowance_daily||0)},
      {label:'Övertid', amount:overtimeHours*(u.overtime_rate||0)},
      {label:'Preliminär skatt (32%)', amount:-tax}
    ], net};
    slips.push(slip);
  });
  WRITE('payslips.json', slips);
  res.json({ok:true, count: slips.filter(s=>s.period===period).length});
});
app.get('/api/admin/summary',auth,(req,res)=>{
  const me=DATA('users.json').find(u=>u.id===req.user.id); if(me.role!=='admin') return res.status(403).json({error:'forbidden'});
  const js=DATA('journals.json'); const byVessel={};
  js.forEach(j=>{ const cost=(+j.hours||0)*(+j.hourly_rate||0); byVessel[j.vessel]=byVessel[j.vessel]||{hours:0,cost:0,entries:0}; byVessel[j.vessel].hours+=(+j.hours||0); byVessel[j.vessel].cost+=cost; byVessel[j.vessel].entries++; });
  res.json({byVessel});
});

// healthcheck
app.get('/api/health', (req,res)=> res.json({ok:true, ts: new Date().toISOString()}));

const PORT=process.env.PORT||8080;
app.listen(PORT, ()=>console.log('Server on '+PORT));
