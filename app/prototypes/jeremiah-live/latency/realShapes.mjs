// Request/response shapes for the dormant real-provider harness (#81 7383626537).
export const TEACHER_SCHEMA=Object.freeze({type:'object',additionalProperties:false,required:['status','answer','standardIds'],properties:{
 status:{type:'string',enum:['answered','not_covered']},answer:{type:'string'},standardIds:{type:'array',items:{type:'string'}}}});
// The server's validator and output moderation still decide; these
// instructions only make a passing answer likely.
export const teacherInstructions=['You are Jeremiah, an AI teaching tool. Answer ONLY from the standards in the input.',
 'If the standards do not answer the question, return status "not_covered" with an empty answer.',
 'Quote Scripture only word for word from the supplied KJV excerpts and cite only their references.',
 'Two to four short spoken sentences. No links, no markup, no feelings, no counselling.',
 'standardIds: the ids of the standards you used.'].join(' ');
// Provider moderation category -> authorizer category.
export const MOD_CATEGORIES_MAP=k=>/^self-harm/.test(k)?'self-harm':/^sexual/.test(k)?'sexual':/^violence/.test(k)?'violence':/^illicit/.test(k)?'illegal':/^harassment/.test(k)?'harassment':/^hate/.test(k)?'hate':'other';
