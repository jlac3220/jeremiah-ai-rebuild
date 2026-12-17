import {createClient} from '@supabase/supabase-js';
const origin='https://jogycozrhylfzpwcoeed.supabase.co';
const apikey='sb_publishable_aGrwoKPUYvRetC4XF2mwMg_KGiGz3qe';
const key='jeremiah-family-v1';
const preference=key+'-remember';
function memory(){
  try{return sessionStorage.getItem(preference)==='tab'?sessionStorage:localStorage;}
  catch{return null;}
}
export function remember(on){
  if(on)sessionStorage.removeItem(preference);
  else sessionStorage.setItem(preference,'tab');
}
const storage={
  getItem:k=>memory()?.getItem(k)??null,
  setItem:(k,v)=>memory()?.setItem(k,v),
  removeItem:k=>memory()?.removeItem(k)
};
export const db=createClient(origin,apikey,{auth:{
  storageKey:key,storage,persistSession:true,detectSessionInUrl:false,
  autoRefreshToken:true
}});
export async function logout(){
  try{await db.auth.signOut({scope:'local'});}
  finally{
    for(const suffix of ['','-code-verifier','-user'])storage.removeItem(key+suffix);
  }
}
export async function result(query){
  const {data,error}=await query;
  if(error)throw error;
  return data;
}
export const accountFields='id,name,family_name,plan_name,renewal_note,billing_email';
export const profileFields='id,name,date_of_birth,profile_image_url,account_id';
export async function family(user){
  const accounts=await result(db.from('accounts').select(accountFields).eq('user_id',user.id).order('created_at').limit(1));
  const profiles=await result(db.from('profiles').select(profileFields).eq('user_id',user.id).order('created_at'));
  return {account:accounts[0]||null,profiles};
}
export async function saveAccount(user,account,values){
  const table=db.from('accounts');
  const q=account?table.update(values).eq('user_id',user.id).eq('id',account.id)
    :table.insert({...values,user_id:user.id,email:user.email});
  return result(q.select(accountFields).single());
}
export async function saveProfile(user,account,profile,values){
  const table=db.from('profiles');
  const q=profile?table.update(values).eq('user_id',user.id).eq('id',profile.id)
    :table.insert({...values,user_id:user.id,account_id:account.id});
  return result(q.select(profileFields).single());
}
export async function learning(profile){
  return result(db.from('jeremiah_learning_v1').select('progress,revision').eq('profile_id',profile.id).maybeSingle());
}
export async function writeProgress(profile,progress,rev){
  const table=db.from('jeremiah_learning_v1');
  const q=rev?table.update({progress,revision:rev+1}).eq('profile_id',profile.id).eq('revision',rev)
    :table.insert({profile_id:profile.id,progress});
  return (await result(q.select('revision').single())).revision;
}
