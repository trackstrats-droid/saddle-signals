import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {publicRequestOrigin} from '../app/lib/public-origin.ts';
import {build} from 'esbuild';
import ts from 'typescript';
import {toolAccess} from '../paywall/access.mjs';
import {checkLaunch} from '../paywall/check-launch.mjs';
import {dashboardAngles} from '../app/lib/dashboard-angles.ts';

const production={APP_ENV:'production',RAILWAY_ENVIRONMENT_NAME:'production',PAYWALL_MODE:'enforce',TOOLKIT_FEED_TOKEN:'test-feed-'.repeat(8),TOOLKIT_AUTH_SECRET:'test-secret',DATA_SERVICE_TOKEN:'test-data',TOOLKIT_LOGIN_URL:'https://login.trackstrats.com'};
const originalEnv={...process.env};
Object.assign(process.env,production);
const customerRequest=(path='/api/racing-data',cookie='track_strats_identity=test')=>new Request('https://saddlesignals.trackstrats.com'+path,{headers:cookie?{Cookie:cookie}:{}});

test('production refuses missing, off and shadow paywalls at startup and at request time',async()=>{
  checkLaunch(production);
  for(const mode of [undefined,'off','shadow','invalid']){
    assert.throws(()=>checkLaunch({...production,PAYWALL_MODE:mode}));
    const r=await toolAccess(customerRequest(),'saddle-signals',{mode:mode||'off',fetcher:()=>{throw Error('Must not contact dashboard')}});
    assert.equal(r.status,503);
  }
  for(const key of ['TOOLKIT_AUTH_SECRET','TOOLKIT_FEED_TOKEN','DATA_SERVICE_TOKEN','TOOLKIT_LOGIN_URL'])assert.throws(()=>checkLaunch({...production,[key]:''}));
});
test('anonymous and duplicate-cookie requests are rejected before upstream access',async()=>{
  for(const cookie of ['', 'track_strats_identity=a; track_strats_identity=b']){
    const r=await toolAccess(customerRequest('/api/racing-data',cookie),'saddle-signals',{fetcher:()=>{throw Error('Must not call')}});
    assert.equal(r.status,401);assert.match(r.headers.get('cache-control'),/no-store/);
  }
});
test('entitlement verification fails closed and forwards only the identity cookie',async()=>{
  for(const [status,value,expected] of [[200,{allowed:true,reason:'subscriber'},null],[200,{allowed:true,reason:'shadow'},503],[200,{allowed:false,reason:'subscriber'},503],[401,{},401],[402,{},402],[500,{},503]]){
    const r=await toolAccess(customerRequest('/api/racing-data','unrelated=secret; track_strats_identity=test'),'saddle-signals',{fetcher:async(url,options)=>{
      assert.equal(new URL(url).origin,'https://toolkit.trackstrats.com');assert.equal(options.headers.Cookie,'track_strats_identity=test');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');return Response.json(value,{status});
    }});
    assert.equal(r?.status??null,expected);
  }
  for(const fetcher of [async()=>{throw Error('secret upstream failure')},async()=>new Response('broken JSON')]){
    const r=await toolAccess(customerRequest(),'saddle-signals',{fetcher});assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/secret upstream/);
  }
});
test('service key authorizes feed reads, never browser access or unrelated paths',async()=>{
  for(const [path,allowService,expected] of [['/api/racing-data',true,null],['/api/tool-access',false,401],['/api/angles',true,401]]){
    const request=new Request('https://saddlesignals.trackstrats.com'+path,{headers:{'X-Track-Strats-Feed-Key':production.TOOLKIT_FEED_TOKEN}});
    assert.equal((await toolAccess(request,'saddle-signals',{allowService}))?.status??null,expected);
  }
  const bad=new Request('https://saddlesignals.trackstrats.com/api/racing-data',{headers:{'X-Track-Strats-Feed-Key':'wrong'}});assert.equal((await toolAccess(bad,'saddle-signals')).status,401);
});

const angle={profile:'customer',name:'My angle',comment:'',colour:'teal',filters:{age:['3'], 'LTO winner':true,sort:'Race time'}};
const angleRequest=(body=angle,headers={})=>new Request('https://saddlesignals.trackstrats.com/api/angles',{method:'POST',headers:{Origin:'https://saddlesignals.trackstrats.com','Content-Type':'application/json',Cookie:'track_strats_identity=test',...headers},body:JSON.stringify(body)});
test('saved-angle writes reject CSRF, text submissions and duplicate identities',async()=>{
  for(const [headers,status] of [[{Origin:'https://toolkit.trackstrats.com'},403],[{'Sec-Fetch-Site':'cross-site'},403],[{'Content-Type':'text/plain'},415],[{Cookie:'track_strats_identity=a; track_strats_identity=b'},401]]){
    const r=await dashboardAngles(angleRequest(angle,headers),()=>{throw Error('Must not call')});assert.equal(r.status,status);
  }
});
test('invalid, nested, prototype and oversized angle input never reaches the dashboard',async()=>{
  for(const body of [null,[],{...angle,filters:{x:{nested:true}}},{...angle,filters:JSON.parse('{"__proto__":{"admin":true}}')},{...angle,filters:{age:['x'.repeat(151)]}},{...angle,filters:{age:Array(51).fill('3')}}]){
    const r=await dashboardAngles(angleRequest(body),()=>{throw Error('Must not call')});assert.equal(r.status,400);
  }
  assert.equal((await dashboardAngles(angleRequest({...angle,comment:'x'.repeat(21000)}))).status,413);
});
test('saved-angle bridge preserves ownership, subscription decisions and revisions',async()=>{
  for(const status of [401,402,409,429]){
    const r=await dashboardAngles(angleRequest(),async()=>Response.json({error:'private error'},{status}));assert.equal(r.status,status);assert.doesNotMatch(await r.text(),/private error/);
  }
  let written;let calls=0;
  const r=await dashboardAngles(angleRequest(),async(url,options)=>{calls++;assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');if(options.method==='GET')return Response.json({profile:'customer',revision:7,widgets:[{id:1,name:'Keep',filters:{}}]});written=JSON.parse(options.body);return Response.json({revision:8});});
  assert.equal(r.status,200);assert.equal(calls,2);assert.equal(written.revision,7);assert.equal(written.widgets[0].name,'Keep');assert.equal(written.widgets[1].source,'Saddle Signals');assert.deepEqual(written.widgets[1].filters,angle.filters);
  calls=0;const conflict=await dashboardAngles(angleRequest(),async()=>{calls++;return Response.json({profile:'other-customer',revision:1,widgets:[]});});assert.equal(conflict.status,409);assert.equal(calls,1);
});

const cookieJar=new Map();
const authSource=ts.transpileModule(readFileSync('app/lib/toolkit-auth.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const auth={};new Function('exports','require',authSource)(auth,()=>({cookies:async()=>({get:name=>cookieJar.has(name)?{value:cookieJar.get(name)}:undefined})}));
async function identityCookie(identity,purpose='identity'){
  const encoder=new TextEncoder();const material=await crypto.subtle.digest('SHA-256',encoder.encode(`track-strats:${purpose}:${production.TOOLKIT_AUTH_SECRET}`));const key=await crypto.subtle.importKey('raw',material,'AES-GCM',false,['encrypt']);const iv=crypto.getRandomValues(new Uint8Array(12));const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(identity)));return Buffer.from(iv).toString('base64url')+'.'+Buffer.from(encrypted).toString('base64url');
}
const identity={customerId:'gid://shopify/Customer/123',email:'test@example.invalid',firstName:'Test',lastName:'User',expiresAt:Date.now()+86400000};
test('shared identity accepts the login format and rejects tampering, expiry and malformed claims',async()=>{
  const valid=await identityCookie(identity);cookieJar.set('track_strats_identity',valid);assert.deepEqual(await auth.getToolkitIdentity(),identity);
  for(const value of [valid+'.extra',valid.slice(0,20)+'!'+valid.slice(21),await identityCookie(identity,'shopify'),await identityCookie({...identity,expiresAt:Date.now()-1}),await identityCookie({...identity,email:{bad:true}}),await identityCookie({...identity,expiresAt:'9999999999999'})]){cookieJar.set('track_strats_identity',value);assert.equal(await auth.getToolkitIdentity(),null);}
});
test('login destinations use the canonical Saddle Signals host and trusted login service',()=>{
  assert.equal(publicRequestOrigin(new Request('https://evil.invalid/auth/login')),'https://saddlesignals.trackstrats.com');assert.equal(auth.authServiceUrl(),'https://login.trackstrats.com');
  process.env.TOOLKIT_LOGIN_URL='https://login.trackstrats.com.evil.invalid';assert.throws(()=>auth.authServiceUrl());process.env.TOOLKIT_LOGIN_URL=production.TOOLKIT_LOGIN_URL;
});

test.after(()=>{for(const key of Object.keys(production)){if(originalEnv[key]===undefined)delete process.env[key];else process.env[key]=originalEnv[key];}});

test('real data route checks access before reading both snapshots and never forwards customer cookies',async()=>{
 const built=await build({entryPoints:['app/api/racing-data/route.ts'],bundle:true,write:false,platform:'node',format:'esm'});
 const {GET}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
 const originalFetch=globalThis.fetch;const originalBase=process.env.RACING_DATA_API_URL;let reads=0,allowed=true;
 process.env.RACING_DATA_API_URL='https://data.example.invalid';
 globalThis.fetch=async(url,options)=>{
  if(String(url).startsWith('https://toolkit.trackstrats.com/api/access'))return Response.json(allowed?{allowed:true,reason:'subscriber'}:{allowed:false},{status:allowed?200:402});
  reads++;const cardDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London'}).format(new Date());
const christmas=['23/12/2026','24/12/2026','25/12/2026'].includes(cardDate);
const slots=christmas?['2026-12-26','2026-12-27']:['today','tomorrow'];assert.equal(String(url),'https://data.example.invalid/v1/public/saddle-signals/'+slots[reads-1]);assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');assert.equal(options.headers['X-Track-Strats-Key'],'test-data');assert.equal(options.headers.Cookie,undefined);
  return String(url).endsWith('/'+slots[1])?new Response('',{status:404}):Response.json({date:christmas?'2026-12-26':'2026-12-04',payload:{flags:[{id:'private-runner'}],races:1,runners:1,courses:[]}});
 };
 const service=()=>new Request('https://saddlesignals.trackstrats.com/api/racing-data',{headers:{'X-Track-Strats-Feed-Key':production.TOOLKIT_FEED_TOKEN}});
 try{
  assert.equal((await GET(customerRequest('/api/racing-data',''))).status,401);assert.equal(reads,0);
  const good=await GET(customerRequest());assert.equal(good.status,200);const data=await good.json();assert.equal(data.today.flags.length,1);assert.equal(data.tomorrow.snapshotAvailable,false);assert.equal(reads,2);
  allowed=false;const denied=await GET(customerRequest());assert.equal(denied.status,402);assert.doesNotMatch(await denied.text(),/private-runner/);assert.equal(reads,2);
  for(const base of ['http://localhost:8766','https://user:secret@data.example.invalid','https://data.example.invalid/?key=secret','invalid']){process.env.RACING_DATA_API_URL=base;const r=await GET(service());assert.equal(r.status,503);assert.match(r.headers.get('cache-control'),/no-store/);}assert.equal(reads,2);
  process.env.RACING_DATA_API_URL='https://data.example.invalid';delete process.env.DATA_SERVICE_TOKEN;assert.equal((await GET(service())).status,503);assert.equal(reads,2);process.env.DATA_SERVICE_TOKEN=production.DATA_SERVICE_TOKEN;
  globalThis.fetch=async()=>{throw Error('private upstream diagnostic')};const failed=await GET(service());assert.equal(failed.status,503);assert.match(failed.headers.get('cache-control'),/no-store/);assert.doesNotMatch(await failed.text(),/private upstream diagnostic/);
 }finally{globalThis.fetch=originalFetch;process.env.DATA_SERVICE_TOKEN=production.DATA_SERVICE_TOKEN;if(originalBase===undefined)delete process.env.RACING_DATA_API_URL;else process.env.RACING_DATA_API_URL=originalBase;}
});
