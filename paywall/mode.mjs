export function isProduction(env=process.env) {
  return env.APP_ENV==='production' || env.RAILWAY_ENVIRONMENT_NAME==='production' || env.NODE_ENV==='production';
}
export function accessMode(env=process.env) {
  const mode=env.PAYWALL_MODE||'off';
  return isProduction(env) && mode!=='enforce' ? 'invalid' : mode;
}
