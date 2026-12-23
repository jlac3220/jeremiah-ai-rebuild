// Earlier turns of the conversation, from the browser: who said it and the
// words, nothing else. Shared by typed Ask and Live so both pick up the same talk.
export function cleanTurns(history){
 return (Array.isArray(history)?history:[]).filter(t=>['user','assistant'].includes(t?.role)&&typeof t.text==='string'&&t.text.trim())
  .slice(-12).map(t=>({role:t.role,text:t.text.trim().slice(0,1200)}));
}
export const turnItem=t=>({role:t.role,content:[{type:t.role==='assistant'?'output_text':'input_text',text:t.text}]});
