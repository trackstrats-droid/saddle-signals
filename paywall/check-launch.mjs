import {isProduction} from './mode.mjs';
import {pathToFileURL} from 'node:url';
export function checkLaunch(env){
 const mode=env.PAYWALL_MODE||'off';
 if(!['off','shadow','enforce'].includes(mode))throw Error('Invalid PAYWALL_MODE');
 if(isProduction(env)&&mode!=='enforce')throw Error('Production requires PAYWALL_MODE=enforce');
 if(mode==='off')return;
 if(env.APP_ENV!=='production')throw Error('Launch branch requires APP_ENV=production');
 if(env.RAILWAY_ENVIRONMENT_NAME==='paywall-staging')throw Error('Use the staging branch in staging');
 if(!env.TOOLKIT_FEED_TOKEN||env.TOOLKIT_FEED_TOKEN.length<32)throw Error('TOOLKIT_FEED_TOKEN must be configured');
 if(!env.TOOLKIT_AUTH_SECRET)throw Error('TOOLKIT_AUTH_SECRET must be configured');
 if(!env.DATA_SERVICE_TOKEN)throw Error('Central data token must be configured');
 const dataUrl=new URL(env.RACING_DATA_API_URL||'https://racing-data-api-production.up.railway.app');
 if(dataUrl.protocol!=='https:'||dataUrl.username||dataUrl.password||dataUrl.pathname!=='/'||dataUrl.search||dataUrl.hash)throw Error('Central data URL must be an HTTPS origin');
 if(env.TOOLKIT_LOGIN_URL!=='https://login.trackstrats.com')throw Error('Production must use the trusted login service');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)checkLaunch(process.env);
