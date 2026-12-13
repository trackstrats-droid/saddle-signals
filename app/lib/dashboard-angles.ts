import {randomInt} from 'node:crypto';
const origin='https://toolkit.trackstrats.com';
export function validAngleOrigin(request:Request){
 // Railway terminates HTTPS before forwarding to the app. Its internal URL
 // is not the browser's origin; use the exact public tool origin in production.
 const expected=process.env.NODE_ENV==='production'?'https://saddlesignals.trackstrats.com':new URL(request.url).origin;
 return request.headers.get('origin')===expected && [null,'same-origin','none'].includes(request.headers.get('sec-fetch-site'));
}
class Failure extends Error{status:number;constructor(status:number,message:string){super(message);this.status=status;}}
export async function dashboardAngles(request:Request,fetcher:typeof fetch=fetch){
 const headers={'Cache-Control':'private, no-store'};
 try{
  if(request.method==='POST'&&!validAngleOrigin(request))throw new Failure(403,'Invalid request origin.');
  const matches=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith('track_strats_identity='));
  const cookie=matches[0];
  if(matches.length!==1||!cookie||cookie.length>8192)throw new Failure(401,'Log in to save angles to your dashboard.');
  const call=async(body?:unknown)=>{
   const response=await fetcher(origin+'/api/widgets',{method:body?'PUT':'GET',headers:{Cookie:cookie,Origin:origin,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
   const data=await response.json();
   if(!response.ok)throw new Failure([400,401,402,409,429].includes(response.status)?response.status:503,response.status===402?'A Toolkit subscription is required to save angles.':response.status===401?'Please log in again.':response.status===409?'Your dashboard changed in another tab. Please try again.':response.status===400?'These angle settings could not be saved.':response.status===429?'Please wait a moment before saving again.':'Dashboard temporarily unavailable. Please try again.');
   return data;
  };
  let input:any;
  if(request.method==='POST'){
   if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new Failure(415,'Send angle settings as JSON.');
   const reader=request.body?.getReader();if(!reader)throw new Failure(400,'Invalid angle.');let raw='',size=0;const decoder=new TextDecoder();
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>20000){await reader.cancel();throw new Failure(413,'Angle is too large.');}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();
   try{input=JSON.parse(raw);}catch{throw new Failure(400,'Invalid angle.');}
   if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.profile!=='string'||input.profile.length>256||(input.emailAlert!==undefined&&typeof input.emailAlert!=='boolean')||typeof input.name!=='string'||!input.name.trim()||input.name.length>65||typeof input.comment!=='string'||input.comment.length>1000||!['teal','blue','purple','amber','rose','slate','olive','coral'].includes(input.colour)||!input.filters||typeof input.filters!=='object'||Array.isArray(input.filters))throw new Failure(400,'Enter a name and valid angle settings.');
   const filterEntries=Object.entries(input.filters);
   if(filterEntries.length>80||filterEntries.some(([key,value])=>['__proto__','constructor','prototype'].includes(key)||key.length>100||!(typeof value==='boolean'||typeof value==='string'&&value.length<=150||Array.isArray(value)&&value.length<=50&&value.every(item=>typeof item==='string'&&item.length<=150))))throw new Failure(400,'Invalid angle filters.');
  }
  const current=await call();
  if(typeof current.profile!=='string'||!Array.isArray(current.widgets)||!Number.isSafeInteger(current.revision))throw new Failure(503,'Dashboard temporarily unavailable.');
  if(request.method==='GET')return Response.json({profile:current.profile},{headers});
  if(input.profile!==current.profile)throw new Failure(409,'Your signed-in account changed. Close this window and try again.');
  if(current.widgets.length>=50)throw new Failure(400,'You can save up to 50 angles. Manage your saved angles in the dashboard.');
  let id:number;do{id=randomInt(1,2**48-1);}while(current.widgets.some((w:{id:number})=>w.id===id));
  const result=await call({profile:current.profile,revision:current.revision,widgets:[...current.widgets,{id,name:input.name.trim(),comment:input.comment.trim(),colour:input.colour,...(input.emailAlert!==undefined?{emailAlert:input.emailAlert}:{}),source:'Saddle Signals',visible:true,filters:input.filters}]});
  return Response.json({saved:true,id,...(result?.promptMorningAlerts===true?{promptMorningAlerts:true}:{})},{headers});
 }catch(error){return Response.json({error:error instanceof Failure?error.message:'Dashboard temporarily unavailable. Please try again.'},{status:error instanceof Failure?error.status:503,headers});}
}
