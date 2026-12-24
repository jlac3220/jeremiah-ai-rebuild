import {useSyncExternalStore} from 'react';
import {subscribeVoice,voiceFlameOn} from './liveVoiceStore.js';
const read=()=>voiceFlameOn();
export const useLiveMode=()=>useSyncExternalStore(subscribeVoice,read,()=>false);
