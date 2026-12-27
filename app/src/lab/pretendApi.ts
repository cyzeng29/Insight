import type { PlanItem } from '../../../shared/contracts.ts';
import type { InsightApi } from '../platform/api.ts';

const QUESTIONS = [
  'You said no to one extra shift and felt tall. Where else is a yes waiting to be looked at twice?',
  'Your runs keep showing up next to your clearest days. What usually talks you out of the first ten minutes?',
  'You wrote that the midterm went fine after all that worry. What are you worrying about now that might go the same way?',
  'You want one evening that belongs to nobody. What would you have to move to keep it?',
];

/** Stands in for the server and its AI. The replies are written in advance, and nothing leaves the device. */
export function pretendApi(): InsightApi {
  let asked = 0;
  const think = () => new Promise((resolve) => setTimeout(resolve, 500));
  const base = { sourceText: '', date: null, weekday: null, endTime: null, allDay: false, repeatDays: [], repeatUntil: null, resolution: null, unclear: [] };
  const items: PlanItem[] = [
    { ...base, title: 'Pottery class', kind: 'life', weekday: 'thu', startTime: '19:00', endTime: '21:00', sourceText: 'pottery Thursday at 7' },
    { ...base, title: 'Dentist', kind: 'life', weekday: 'tue', startTime: '15:00', endTime: '15:45', sourceText: 'dentist Tuesday at 3' },
  ];
  return {
    async question() {
      await think();
      return { kind: 'question', text: QUESTIONS[asked++ % QUESTIONS.length]! };
    },
    async plan() {
      await think();
      return { items };
    },
    async forget() {},
    async finishForgetting() {},
  };
}
