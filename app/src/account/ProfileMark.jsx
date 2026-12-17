import {useContext} from 'react';
import {FamilyContext} from './FamilyContext.js';
import {Portrait} from './Portrait.jsx';

export default function ProfileMark(){
 const family=useContext(FamilyContext);
 return family?.active ? <Portrait key={family.active.id} person={family.active}/> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2"/></svg>;
}
