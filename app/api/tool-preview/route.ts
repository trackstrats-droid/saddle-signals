import {accessMode} from "../../../paywall/mode.mjs";
import {previewCss,previewScript} from '../../../paywall/preview.mjs';
import config from '../../../paywall/config.json';
export const dynamic='force-dynamic';
export async function GET(){if(['off','shadow'].includes(accessMode()))return new Response('',{headers:{'Content-Type':'text/javascript','Cache-Control':'no-store'}});const css=JSON.stringify(previewCss);const prefix=`const style=document.createElement('style');style.textContent=${css};document.head.append(style);document.documentElement.dataset.toolFeature=${JSON.stringify(config.feature)};document.documentElement.dataset.toolLocked='503';`;return new Response(prefix+previewScript(config,'https://toolkit.trackstrats.com/verify-tool?tool='+config.feature),{headers:{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'private, no-store'}});}
