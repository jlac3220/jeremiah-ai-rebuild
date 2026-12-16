// Jeremiah Communication Engine (owner terminology, #81 7351435362).
// Shared communication capability used by Practice, Classroom and, later, Ask
// Jeremiah: microphone permission handling, platform help, first-use setup
// memory and turn-taking. It holds NO doctrine, grading, recall scoring,
// mastery or curriculum state; those stay in each application's own layer.
// Each application supplies its own policy and wording (for example
// features/classroom/classroomVoicePolicy.js and features/practice/micSetup.js).
export {micHelp,watchMicPermission,embeddedBrowser,micPlatform,MIC_SETTINGS_STEPS,createSetupMemory,needsMicSetup} from './micPermission.js';
export {DISCUSSION_TURN,shouldResumeAfterEnd} from './turnTaking.js';
export {dictationPresenceMood} from './presenceMood.js';
