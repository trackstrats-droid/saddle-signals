import assert from "node:assert/strict";
import test from "node:test";
import {spawn} from "node:child_process";
import {createServer} from "node:net";

async function availablePort(){const listener=createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));return port;}

test("production standalone server renders Saddle Signals and protects its APIs", async () => {
  const port=await availablePort();
  const server=spawn(process.execPath,['dist/standalone/server.js'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',NODE_ENV:'production',APP_ENV:'production',PAYWALL_MODE:'enforce',TOOLKIT_AUTH_SECRET:'test-only-secret',TOOLKIT_FEED_TOKEN:'test-only-feed-secret-long-enough-for-test',DATA_SERVICE_TOKEN:'test-only-data',TOOLKIT_LOGIN_URL:'https://login.trackstrats.com'},stdio:['ignore','pipe','pipe']});
  let output='';server.stdout.on('data',data=>{output+=data});server.stderr.on('data',data=>{output+=data});
  const base=`http://127.0.0.1:${port}`;
  try{
    let response;
    for(let attempt=0;attempt<80;attempt++){
      if(server.exitCode!==null)throw Error('Production server exited: '+output);
      try{response=await fetch(base);break}catch{await new Promise(resolve=>setTimeout(resolve,100));}
    }
    assert.ok(response,'Production server did not start: '+output);
    assert.equal(response.status,200);
    const html=await response.text();
    assert.match(html,/<title>Saddle Signals/);
    assert.match(html,/Booking signals/);
    assert.doesNotMatch(html,/codex-preview|Your site is taking shape|Building your site/i);
    const csp=response.headers.get('content-security-policy')||'';
    assert.match(csp,/frame-ancestors/);assert.doesNotMatch(csp,/https:\/\/\*\.myshopify\.com/);
    for(const path of ['/api/racing-data','/api/tool-access','/api/angles']){
      const denied=await fetch(base+path);assert.equal(denied.status,401,path);assert.match(denied.headers.get('cache-control'),/no-store/);
    }
    const health=await fetch(base+'/api/health');assert.equal(health.status,200);assert.deepEqual(await health.json(),{ok:true});
    const session=await fetch(base+'/api/auth/session');assert.deepEqual(await session.json(),{authenticated:false});
    const redirect=await fetch(base+'/auth/login',{redirect:'manual',headers:{Host:'evil.invalid','X-Forwarded-Host':'evil.invalid'}});
    const destination=new URL(redirect.headers.get('location'));assert.equal(destination.origin,'https://login.trackstrats.com');assert.equal(new URL(destination.searchParams.get('returnTo')).origin,'https://saddlesignals.trackstrats.com');
  }finally{server.kill();}
});
