// Every line that can appear on a death certificate. Delete any you dislike:
// nothing else refers to them. A line is used once per game at most, and if a
// group runs out, the certificate is issued without one.
//
// {name} is the deceased, {from} whoever threw the bomb and {time} how long
// they held it, such as "6.2 seconds". A line is skipped if its facts are missing.
// Keep to 60 characters. Mock what they did, never who they are.

import type { TaskKind } from './messages.ts';

export type Cause = TaskKind | 'choosing' | 'left' | 'overtime' | 'any';

export const LINES: Record<Cause, string[]> = {
  // Never caught the runaway button.
  runaway: [
    'Had one job. It was a button.',
    'Outrun by a button with two legs.',
    '{time} with a button. The button won.',
    'The button is fine. It has asked not to be named.',
    'The button slows down by itself. It was not enough.',
    'Lost a race to office equipment.',
    'Aim described by witnesses as theoretical.',
    'Investigators caught the button on the first try.',
    'Button still at large. Public advised not to bother.',
    'The button has since been promoted.',
    'Touched every part of the screen that did not matter.',
    'Survived by the button.',
  ],

  // Never finished the colour words. Nothing here about seeing colours.
  stroop: [
    'Two questions. No survivors.',
    'Given one word. It was too many.',
    'Killed by a word of six letters or fewer.',
    'Spent {time} on a quiz with two questions.',
    'Answer pending at time of death. Still pending.',
    'The answer was on the screen, in large letters.',
    'Final answer not received. Nobody was waiting for it.',
    'Guessing was free. {name} chose to think.',
    'The correct answer will be buried separately.',
    'Outwitted by one word on a plain background.',
  ],

  // Never found "I agree" in the Terms and Conditions.
  terms: [
    'Read the Terms and Conditions. Accepted death.',
    'By dying, {name} has accepted the terms.',
    'Did not agree to the terms. They applied anyway.',
    'First person to read the terms. Not recommended.',
    'Scrolled for {time}. Arrived nowhere.',
    'Died in the small print. Buried there to save time.',
    'The button was small. So was the effort.',
    'The terms were nonsense. The deadline was not.',
    'Everyone else just scrolls to the bottom.',
    'Raised no objections. Tapped nothing either.',
    'This outcome is covered in full by clause four.',
    'Our lawyers are delighted.',
  ],

  // No lines of their own yet, so these use the general ones.
  balloon: [], popups: [], wires: [], feed: [], fly: [],

  // Did the task, then never picked anyone.
  choosing: [
    'Finished the task. Kept the bomb.',
    'Any name would have done. Any.',
    'Could not choose a victim. The bomb could.',
    'Had a full list of victims. Became the shortlist.',
    'The hard part was over. This was the easy part.',
    'Too polite to choose. Nobody has said thank you.',
    'Spared everyone else, entirely by accident.',
    'Died thinking of others. They did not ask.',
    'Needed one tap. Wanted to sleep on it.',
    'Everyone on that list would have thrown it.',
    'Read the names like a menu. The kitchen closed.',
    'Completed the paperwork. Forgot the explosive.',
    '{from} did not hesitate. Worth noting.',
  ],

  // Disconnected, with or without the bomb.
  left: [
    'Left early. Died anyway.',
    'Was not present at own death.',
    'Request to leave: approved.',
    'Last seen reconnecting.',
    'Blamed the connection. The connection denies it.',
    'Died elsewhere, which saved on cleaning.',
    'Body not found. Search lasted one minute.',
    'No remains. No signal. No further questions.',
    'The explosion went ahead without {name}.',
    'Walked out. The outside was also dangerous.',
    'Declared dead because it was quicker than waiting.',
    'Exit interview was conducted with an empty chair.',
  ],

  // The fuse had already ended and the bomb was only waiting for them.
  overtime: [
    'The bomb waited. It did not have to.',
    'The fuse had finished. {name} had not.',
    'Given extra time. Used it to die slower.',
    'Should have died sooner. We apologise for the delay.',
    'Died after closing time. No overtime will be paid.',
    'Received every courtesy. Wasted them in order.',
    'Extra seconds were supplied. They want them back.',
    'Was given a fair chance. The chance has complained.',
    'Time was extended. Results were not.',
    'The explosion was held for {name}. Nobody else was.',
    'The fuse ran out. Then our patience did.',
    'Even the bomb thought this was taking a while.',
  ],

  // True of anybody.
  any: [
    'Cause of death: confidence.',
    'Remains will be returned in a small envelope.',
    'Funeral attendance: one, and they were lost.',
    'Witnesses describe the performance as avoidable.',
    'Autopsy result: yes.',
    'Filed under routine.',
    'Death approved on the first application.',
    'This form took longer than the career.',
    'Nobody was surprised. We checked.',
    'No investigation is planned. Nobody asked for one.',
    'Boots in good condition. Issued to the next worker.',
    'Replacement hired before the smoke cleared.',
    'The minute of silence was cut to nine seconds.',
    'Legacy: a mark on the floor.',
    'Ashes swept. Bin goes out Thursday.',
    'Compensation was discussed. Then it was lunch.',
    'Locker emptied. Sandwich already eaten.',
    'Pronounced dead by a passing accountant.',
    'Mourned briefly by the vending machine.',
    'Flowers went to the wrong address. Left there.',
    'Loss to the company: one pair of gloves.',
    'Safety poster updated to include this.',
    'The bomb was unharmed and returns to work today.',
    'Eyebrows recovered. Nothing to attach them to.',
    'Obituary was two words. One was the name.',
    'Final performance review: see ceiling.',
    'A statue was proposed, then laughed at.',
    'Last words were not worth the ink.',
  ],
};
