
export const WS_LABEL:Record<string,string>={marketplace:"Asset Marketplace",operations:"Citi Operations",governance:"Governance & Oversight"};
export const wsPath=(w:string)=>"/"+w;

/** First path segment, e.g. "/marketplace/portfolio?x=1" → "marketplace". */
export const workspaceOf=(path:string)=>path.split(/[/?#]/)[1]||"";

/**
 * Where to send a user after login. Returns the page they originally asked for (deep link) when it is
 * a safe in-app path inside a workspace they may use; otherwise their default workspace.
 * Page-level permissions are still enforced by <Guard> on arrival.
 */
export function postLoginPath(user:{defaultWorkspace:string;allowedWorkspaces:string[]},from?:unknown):string{
  if(typeof from==="string"&&from.startsWith("/")&&!from.startsWith("//")&&!from.startsWith("/login")&&user.allowedWorkspaces.includes(workspaceOf(from)))return from;
  return wsPath(user.defaultWorkspace);
}

/** Reads the deep link that the shell stored in navigation state when it redirected to /login. */
export const fromState=(state:unknown):string|undefined=>{
  const f=(state as {from?:unknown}|null)?.from;
  return typeof f==="string"?f:undefined;
};
