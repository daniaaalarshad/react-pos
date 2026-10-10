export function resetEmailConfig(){
 const {RESEND_API_KEY,RESET_EMAIL_FROM,APP_URL}=process.env;
 if(!RESEND_API_KEY||!RESET_EMAIL_FROM||!APP_URL)throw new Error('Reset email is not configured');
 const url=new URL(APP_URL);
 if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))throw new Error('Invalid APP_URL');
 return {key:RESEND_API_KEY,from:RESET_EMAIL_FROM,origin:url.origin};
}
export async function sendResetEmail(email,token,config){
 const link=`${config.origin}/reset-password#token=${token}`;
 const response=await fetch('https://api.resend.com/emails',{
  method:'POST',signal:AbortSignal.timeout(10000),
  headers:{Authorization:`Bearer ${config.key}`,'Content-Type':'application/json'},
  body:JSON.stringify({from:config.from,to:[email],subject:'Reset your Gurrai System password',
   text:`Use this link to choose a new password:\n\n${link}\n\nThis link expires in 30 minutes and can be used once. If you did not request it, ignore this email.`}),
 });
 if(!response.ok)throw new Error('Email delivery failed');
}
