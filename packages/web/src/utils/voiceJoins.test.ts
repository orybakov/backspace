import { expect, it } from 'vitest';
import { forgetVoiceJoin, justJoined, markVoiceJoin } from './voiceJoins';

it('marks live joins for a short time and forgets leaves', () => {
  markVoiceJoin('c', 'u', 1000);
  expect(justJoined('c', 'u', 2000)).toBe(true);
  expect(justJoined('c', 'u', 4000)).toBe(false);
  expect(justJoined('c', 'other', 2000)).toBe(false);
  markVoiceJoin('c', 'u', 5000);
  forgetVoiceJoin('c', 'u');
  expect(justJoined('c', 'u', 5100)).toBe(false);
});
