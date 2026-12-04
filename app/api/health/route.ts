import {checkLaunch} from '../../../paywall/check-launch.mjs';
export const dynamic='force-dynamic';
export function GET(){
 try{checkLaunch(process.env);return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});}
 catch{return Response.json({ok:false},{status:503,headers:{'Cache-Control':'no-store'}});}
}
