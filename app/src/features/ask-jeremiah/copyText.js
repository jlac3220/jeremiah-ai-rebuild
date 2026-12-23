// Copy words to the clipboard, with the older way for browsers that refuse it.
export async function copyText(text){
 if(!text)return false;
 try{await navigator.clipboard.writeText(text);return true;}
 catch{
  const a=document.createElement('textarea');a.value=text;a.setAttribute('readonly','');a.style.position='fixed';a.style.opacity='0';
  document.body.append(a);a.select();let done=false;try{done=document.execCommand('copy');}catch{/* unsupported */}a.remove();return done;
 }
}
