import {sessionUser,rateLogin,verifyCredentials,sessionSetCookie,sessionClearCookie} from './r4-auth.mjs';

// The two private desks belong to Tiny, not all R4 accounts.
export const isTinyOwner=account=>Boolean(account?.active&&!account.must_change_password&&account.username==='tiny'&&['admin','r4'].includes(account.role));
export async function tinyDeskAllowed(request){
 try{return isTinyOwner(await sessionUser(request));}catch{return false;}
}
export async function tinyDeskLogin(request,password){
 try{await rateLogin(request,'tiny');}catch(error){
  if(error.message.includes('Too many attempts'))return {status:429,error:'Too many attempts. Try again later.'};
  throw error;
 }
 const account=await verifyCredentials('tiny',password);
 if(!isTinyOwner(account))return {status:401,error:'Use Tiny’s current R4 password. If a password change is required, sign in through the R4 Command Centre first.'};
 return {status:200,cookie:sessionSetCookie(request,account)};
}
export {sessionClearCookie};
