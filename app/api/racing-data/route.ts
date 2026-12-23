import {toolAccess} from "../../../paywall/access.mjs";
import { combineSnapshots } from './snapshots.mjs';

const DEFAULT_URL = "https://racing-data-api-production.up.railway.app";
export const dynamic = 'force-dynamic';
const privateHeaders = {'Cache-Control': 'private, no-store', 'Vary': 'Cookie'};

import { holidayDate } from "../../race-days.mjs";
export async function GET(request: Request) {
  const denied=await toolAccess(request,"saddle-signals");if(denied)return denied;
  const configuredUrl = process.env.RACING_DATA_API_URL || DEFAULT_URL;
  let baseUrl: URL;
  try {
    baseUrl = new URL(configuredUrl);
  } catch {
    return Response.json({ error: "Racing snapshots are temporarily unavailable" }, { status: 503, headers: privateHeaders });
  }
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password || baseUrl.pathname !== '/' || baseUrl.search || baseUrl.hash || !process.env.DATA_SERVICE_TOKEN) {
    return Response.json({ error: "Racing snapshots are temporarily unavailable" }, { status: 503, headers: privateHeaders });
  }
  const signal = AbortSignal.timeout(8_000);
  let todayResponse: Response;
  let tomorrowResponse: Response;
  try {
    [todayResponse, tomorrowResponse] = await Promise.all([
      fetch(new URL("/v1/public/saddle-signals/" + (holidayDate("today") ?? "today"), baseUrl), { signal, redirect:'error', headers:{'X-Track-Strats-Key':process.env.DATA_SERVICE_TOKEN||''}, cache: 'no-store' }),
      fetch(new URL("/v1/public/saddle-signals/" + (holidayDate("tomorrow") ?? "tomorrow"), baseUrl), { signal, redirect:'error', headers:{'X-Track-Strats-Key':process.env.DATA_SERVICE_TOKEN||''}, cache: 'no-store' }),
    ]);
  } catch {
    return Response.json({ error: "Racing snapshots are temporarily unavailable" }, { status: 503, headers: privateHeaders });
  }
  const result = await combineSnapshots(todayResponse, tomorrowResponse, [holidayDate("today"), holidayDate("tomorrow")]);
  return Response.json(result.body, { status: result.status, headers: { "Cache-Control": "private, no-store", "Vary":"Cookie" } });
}
