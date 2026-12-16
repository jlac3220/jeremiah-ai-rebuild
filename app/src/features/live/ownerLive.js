// Live everywhere, owner only (owner, Dec 16 2026, #181). On the lesson-review
// pilot, invited reviewers never see Live. The owner sees the Live button once
// the server confirms his passkey session for this address, or, to sign in the
// first time, when he opens the lesson with ?owner=1. Showing the button grants
// nothing: the server still refuses anyone but the verified owner.
import {useEffect,useState} from 'react';
import {LIVE_MOCK_PREVIEW_BUILD} from './liveRoute.js';
import {createOwnerPasskeyClient} from './ownerPasskeyClient.js';

export function ownerLiveVisible(status,search=''){
 if(!status?.available)return false;
 return status.verified===true||new URLSearchParams(search).get('owner')==='1';
}

export function useOwnerLive({enabled=true,build=LIVE_MOCK_PREVIEW_BUILD,client=createOwnerPasskeyClient()}={}){
 const [visible,setVisible]=useState(false);
 useEffect(()=>{
  if(!enabled||!build)return undefined;
  let live=true;
  client.status().then(s=>{if(live)setVisible(ownerLiveVisible(s,typeof window==='undefined'?'':window.location.search));}).catch(()=>{});
  return ()=>{live=false;};
 },[enabled]);// eslint-disable-line react-hooks/exhaustive-deps
 return visible;
}
