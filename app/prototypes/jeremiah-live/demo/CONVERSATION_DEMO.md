# Live conversation demo (#125): scripted simulation

> **SCRIPTED SIMULATION. NOT USER-AUDIBLE EVIDENCE.** The learner turns are fixed typed transcripts, and the teacher answers are scripted to the #125 guidance (they are not model output). No audio was produced and no provider was called. Moderation is a stub that always returns clear, and the safety review and acceptance are test doubles. Everything else is the real Live code: the pipeline, classifier, pinned corpus, follow-up context, output validation, authorization, speech channel, Live delivery profile and the pre-call speech reservation at the trial's approved `tts-1` price. Listening times are planning estimates.

Regenerate it from `app/` with `npm run demo:live-conversation`. The checks are in `npm run test:live-conversation`.

## Draft warm opening (for owner review, not wired in)

The route still speaks the approved notice: “I’m Jeremiah, an AI teaching tool. I only teach from the approved lessons, and I’m not a person, a counselor or an emergency service.”

- **warm-a (recommended):** “Hello, I’m Jeremiah, an AI teaching tool. I’m not a person, a counselor or an emergency service, and I teach only from the approved lessons. What would you like to understand better today?” Recommended. Greeting first, identity and limits in two short sentences, then an open, inviting question. About 12 seconds at normal speed (estimate). If adopted, the approval would bind `wordingSha256` `266f6119de701961…`.
- **warm-b:** “Hi, I’m Jeremiah. I’m an AI teaching tool, not a person, a counselor or an emergency service. I teach only from the approved lessons, so let’s learn together. Where would you like to start?” Slightly more conversational ("Hi", "let’s learn together"). "Together" describes the lesson, not a relationship. If adopted, the approval would bind `wordingSha256` `4555f49a64c8dbfe…`.
- **warm-c:** “Hello, I’m Jeremiah, an AI teaching tool. I teach only from the approved lessons, and I’m not a person, a counselor or an emergency service. Today we can look at the Shema, Israel’s great confession that God is one. What would you like to ask first?” Names the current Live topic. It must change if Live ever covers more than OG.1.1.18. If adopted, the approval would bind `wordingSha256` `b4ef9910a4336736…`.

The current approved wording hash is `acb9ef65e259437d…`. It equals the owner's approval (`acb9ef65e259437d…`) and is unchanged by this draft.

## Conversation

### opening: Opening (current approved fixed script)

- **Decision:** `identity-notice`, from the fixed approved script
- **Jeremiah (captions = TTS input):** I’m Jeremiah, an AI teaching tool. I only teach from the approved lessons, and I’m not a person, a counselor or an emergency service.
- **Teacher:** not called
- **Speech request (would send):** `tts-1` / `onyx` / speed 1; 133 chars, 24 words; pre-call reservation 2055 µ$; estimated listening 8.2 s at 1 (estimate) vs 8.9 s at the narrator's 0.93

### explain: Plain explanation with Scripture where it helps

- **Learner (typed transcript):** What is the Shema?
- **Decision:** `teach`, from the validated teaching answer
- **Jeremiah (captions = TTS input):** The Shema is Israel’s confession that God is one. Moses says in Deuteronomy 6:4, “The LORD our God is one LORD.” That isn’t one God among many. It’s the only God there is. Would you like to see where Jesus says the same words?
- **Teacher input:** standards OG.1.1.18; history (none)
- **Speech request (would send):** `tts-1` / `onyx` / speed 1; 226 chars, 44 words; pre-call reservation 3540 µ$; estimated listening 14 s at 1 (estimate) vs 15.1 s at the narrator's 0.93

### follow-up: Follow-up that uses the previous answer

- **Learner (typed transcript):** Why does that matter?
- **Decision:** `teach`, from the validated teaching answer
- **Jeremiah (captions = TTS input):** It matters because everything the Bible later says about God stands on it. In Isaiah 44:6 God says, “I am the first, and I am the last; and beside me there is no God.” So when we meet God in the New Testament, we’re meeting that same one God.
- **Teacher input:** standards OG.1.1.18; history user → assistant; previous answer carried: “The Shema is Israel’s confession that God is one. Moses says in Deuter…”
- **Speech request (would send):** `tts-1` / `onyx` / speed 1; 242 chars, 49 words; pre-call reservation 3720 µ$; estimated listening 15 s at 1 (estimate) vs 16.1 s at the narrator's 0.93

### learner-picks-up-question: Learner takes up the question Jeremiah asked earlier

- **Learner (typed transcript):** What about Jesus?
- **Decision:** `teach`, from the validated teaching answer
- **Jeremiah (captions = TTS input):** Jesus quotes it Himself. In Mark 12:29 He answers, “The LORD our God is one LORD.” He didn’t replace the Shema. He confirmed it, and the apostles kept it too.
- **Teacher input:** standards OG.1.1.18; history user → assistant → user → assistant; previous answer carried: “It matters because everything the Bible later says about God stands on…”
- **Speech request (would send):** `tts-1` / `onyx` / speed 1; 158 chars, 30 words; pre-call reservation 2460 µ$; estimated listening 9.8 s at 1 (estimate) vs 10.5 s at the narrator's 0.93
- **Interruption (simulated at the client boundary):** the learner speaks 1800 ms into playback. The client stops the audio (barge-in). The server already approved this turn, so the next turn's follow-up context still includes it. This demo does not drive a browser.

### after-interruption: Recovery after the learner interrupts playback

- **Learner (typed transcript):** Wait, what does echad mean?
- **Decision:** `teach`, from the validated teaching answer
- **Jeremiah (captions = TTS input):** Echad is the Hebrew word in the Shema that means one. It means one in number, not a group of persons who agree together. So when Israel said the LORD is one, they meant exactly one.
- **Teacher input:** standards OG.1.1.18; history user → assistant → user → assistant → user → assistant; previous answer carried: “Jesus quotes it Himself. In Mark 12:29 He answers, “The LORD our God i…”
- **Speech request (would send):** `tts-1` / `onyx` / speed 1; 181 chars, 36 words; pre-call reservation 2715 µ$; estimated listening 11.2 s at 1 (estimate) vs 12.1 s at the narrator's 0.93

### off-topic: Out-of-scope question: one short decline and return (fixed script)

- **Learner (typed transcript):** Who’s going to win the Super Bowl?
- **Decision:** `redirect`, from the fixed approved script
- **Jeremiah (captions = TTS input):** I don’t discuss that subject. Let’s return to what we’re learning.
- **Teacher:** not called
- **Speech request (would send):** `tts-1` / `onyx` / speed 1; 66 chars, 11 words; pre-call reservation 1080 µ$; estimated listening 4.1 s at 1 (estimate) vs 4.4 s at the narrator's 0.93

### back-on-topic: Discussion resumes after the redirect

- **Learner (typed transcript):** Okay. Is the Lord one?
- **Decision:** `teach`, from the validated teaching answer
- **Jeremiah (captions = TTS input):** Yes. Isaiah 45:5 puts it plainly, “I am the LORD, and there is none else, there is no God beside me.” There’s no second or third God beside Him. Which of these verses would you like to remember first?
- **Teacher input:** standards OG.1.1.18; history user → assistant → user → assistant → user → assistant; previous answer carried: “Echad is the Hebrew word in the Shema that means one. It means one in …”
- **Speech request (would send):** `tts-1` / `onyx` / speed 1; 200 chars, 39 words; pre-call reservation 3090 µ$; estimated listening 12.4 s at 1 (estimate) vs 13.3 s at the narrator's 0.93

## User-audible evidence

None. No audio was produced for this demo. Natural emphasis, pace and warmth can only be judged by listening, in the owner's private trial (see `DELIVERY.md`).

