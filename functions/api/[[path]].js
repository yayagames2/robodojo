// Robo Dojo online server (Cloudflare Pages Function + D1 database bound as ROBO_DB)
// Stores only robot data: random 6-letter code, robot name, flag, level, trophies, robot design. No personal info.
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
const OKID=/^[A-Z0-9]{6}$/;
let ready=false;
async function init(db){if(ready)return;await db.prepare('CREATE TABLE IF NOT EXISTS bots (uid TEXT PRIMARY KEY, data TEXT NOT NULL, ts INTEGER NOT NULL)').run();await db.prepare('CREATE TABLE IF NOT EXISTS sig (k TEXT PRIMARY KEY, data TEXT NOT NULL, ts INTEGER NOT NULL)').run();ready=true}
export async function onRequest({request,env,params}){
  const db=env.ROBO_DB;if(!db)return J({error:'no database'},500);
  await init(db);
  const p=params.path||[],m=request.method;
  // live-battle signaling: /api/sig/<ROOM>/<offer|answer>
  if(p[0]==='sig'&&/^[A-Z0-9]{5}$/.test(p[1]||'')&&(p[2]==='offer'||p[2]==='answer')){
    const k=p[1]+':'+p[2];
    if(m==='GET'){const r=await db.prepare('SELECT data FROM sig WHERE k=? AND ts>?').bind(k,Date.now()-15*60e3).first();return J(r?JSON.parse(r.data):null)}
    if(m==='PUT'){const t=await request.text();if(t.length>60000)return J({error:'too big'},413);try{JSON.parse(t)}catch(e){return J({error:'bad json'},400)}
      await db.prepare('INSERT INTO sig (k,data,ts) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET data=excluded.data, ts=excluded.ts').bind(k,t,Date.now()).run();
      if(Math.random()<.1)await db.prepare('DELETE FROM sig WHERE ts<?').bind(Date.now()-30*60e3).run();
      return J({ok:true})}
  }
  if(p[0]==='pool'&&m==='GET'){
    const r=await db.prepare('SELECT uid,data FROM bots WHERE ts>? ORDER BY ts DESC LIMIT 150').bind(Date.now()-30*864e5).all();
    return J((r.results||[]).map(x=>{try{const d=JSON.parse(x.data);return{uid:x.uid,bots:d.bots||{},vs:d.vs||{}}}catch(e){return null}}).filter(Boolean));
  }
  if(p[0]==='bot'&&OKID.test(p[1]||'')){
    const id=p[1];
    if(m==='GET'){const r=await db.prepare('SELECT data FROM bots WHERE uid=?').bind(id).first();return J(r?JSON.parse(r.data):null)}
    if(m==='PUT'){
      const t=await request.text();if(t.length>40000)return J({error:'too big'},413);
      let d;try{d=JSON.parse(t)}catch(e){return J({error:'bad json'},400)}
      const bots={};let n=0;for(const k in (d.bots||{})){if(n++>=3)break;if(/^[a-z0-9]{1,12}$/i.test(k)&&d.bots[k]&&typeof d.bots[k]==='object')bots[k]=d.bots[k]}
      const vs={};let k2=0;for(const k in (d.vs||{})){if(k2++>=60)break;const v=d.vs[k];if(OKID.test(k)&&v)vs[k]={w:Math.max(0,v.w|0),l:Math.max(0,v.l|0),name:String(v.name||'').slice(0,18)}}
      await db.prepare('INSERT INTO bots (uid,data,ts) VALUES (?,?,?) ON CONFLICT(uid) DO UPDATE SET data=excluded.data, ts=excluded.ts').bind(id,JSON.stringify({bots,vs}),Date.now()).run();
      return J({ok:true});
    }
  }
  return J({error:'not found'},404);
}
