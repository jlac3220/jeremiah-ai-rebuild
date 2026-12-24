import { useCallback, useEffect, useRef, useState } from 'react';

// His own recording of the line, shipped with the app. No OS or device speech voices,
// and never a second voice: a line without a recording is shown as words.
import { lessonClipUrl } from '../../core/classroom/lessonClips.js';

export default function useLessonNarration({ text, key: sceneKey }) {
 const [enabled,setEnabled] = useState(()=>{try{return window.localStorage.getItem('jeremiah.lesson.narration.enabled')!=='false'}catch{return true}});
 const [manualRequest,setManualRequest]=useState(null);
 const [supported, setSupported] = useState(() => typeof window !== 'undefined' && typeof window.Audio === 'function');
 const [speaking, setSpeaking] = useState(false);
 const [loading, setLoading] = useState(false);
 const [error, setError] = useState('');
 // True when the clip itself could not be served (not an autoplay block): the
 // player then shows the line as a caption so the learner still gets the words.
 const [unavailable, setUnavailable] = useState(false);
 const audioRef = useRef(null);
 const lastSceneRef = useRef(null);

 const stop = useCallback(() => {
  const audio = audioRef.current;
  audioRef.current = null;
  if (audio) {
   audio.onplaying = null;
   audio.onended = null;
   audio.onerror = null;
   audio.pause();
   audio.removeAttribute('src');
  }
  setSpeaking(false);
  setLoading(false);
 }, []);

 const speak = useCallback((words,manual=true) => {
  setManualRequest(manual?sceneKey:null);
  if (!words || typeof window === 'undefined' || typeof window.Audio !== 'function') {
   setSupported(false);
   return false;
  }
  stop();
  setError('');
  setUnavailable(false);
  const url = lessonClipUrl(words);
  if (!url) { setUnavailable(true); setError('Audio is unavailable right now.'); return false; }
  setLoading(true);
  const audio = new window.Audio(url);
  audio.preload = 'auto';
  audioRef.current = audio;
  audio.onplaying = () => { if (audioRef.current === audio) { setLoading(false); setSpeaking(true); } };
  audio.onended = () => {
   if (audioRef.current === audio) {
    audioRef.current = null;
    setSpeaking(false);
    setLoading(false);
   }
  };
  audio.onerror = () => {
   if (audioRef.current === audio) {
    audioRef.current = null;
    setSpeaking(false);
    setLoading(false);
    setUnavailable(true);
    setError('Audio is unavailable right now.');
   }
  };
  // A direct user tap can start playback on iPhone; autoplay on scene
  // transitions may be blocked until the user taps Replay.
  audio.play()?.catch(e => {
   if (audioRef.current !== audio) return;
   setSpeaking(false);
   setLoading(false);
   if (e?.name === 'NotAllowedError') setError('Tap Replay to hear this moment on your device.');
   else if (e?.name === 'NotSupportedError') { setUnavailable(true); setError('Audio is unavailable right now.'); }
   else if (e?.name !== 'AbortError') setError('Jeremiah narration could not play. Try Replay.');
  });
  return true;
 }, [stop,sceneKey]);

 const toggle=useCallback(()=>{stop();setError('');setManualRequest(null);lastSceneRef.current=null;const next=!enabled;try{window.localStorage.setItem('jeremiah.lesson.narration.enabled',String(next))}catch{/* Preference storage is optional; playback still works. */}setEnabled(next)},[stop,enabled]);

 useEffect(() => {
  if (!enabled || !text) {
   stop();
   return;
  }
  if (lastSceneRef.current !== sceneKey) {
   lastSceneRef.current = sceneKey;
   speak(text,false);
  }
 }, [enabled, text, sceneKey, speak, stop]);

 useEffect(() => {
  const pauseWhenHidden = () => { if (document.hidden) stop(); };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', pauseWhenHidden);
  return () => {
   if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', pauseWhenHidden);
   const audio = audioRef.current;
   audioRef.current = null;
   if (audio) {
    audio.onplaying = null;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
   }
  };
 }, [stop]);

 const shown=(enabled&&text)||manualRequest===sceneKey;
 return { enabled, supported, speaking, loading, error:shown?error:'', unavailable:Boolean(shown&&error&&unavailable), toggle, speak, stop };
}
