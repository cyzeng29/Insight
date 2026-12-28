import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { guess, phrase, startsAgain, startTalk, typed } from '../app/src/core/dictation.ts';
import type { PhoneSpeech, SpeechEvent } from '../app/src/platform/device.ts';
import { browserWay, claudeWay, phoneWay, Voice, type Dictation, type Ears, type RecognitionClass, type Way } from '../app/src/platform/speech.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

// The text

test('words go in at the cursor, and each guess replaces the last', () => {
  let talk = startTalk('I ran. Then home.', 6);
  talk = guess(talk, 'it was');
  expect(talk.text).toBe('I ran. It was Then home.');
  talk = guess(talk, 'it was cold');
  expect(talk.text).toBe('I ran. It was cold Then home.');
  talk = phrase(talk, 'it was cold,');
  talk = phrase(talk, 'and dark.');
  expect(talk.text).toBe('I ran. It was cold, and dark. Then home.');
});

test('a guess that comes to nothing leaves the text as it was', () => {
  const talk = guess(guess(startTalk('One two', 3), 'and'), '');
  expect(talk.text).toBe('One two');
  expect(guess(guess(startTalk('One\n\ntwo', 4), 'and'), '').text).toBe('One\n\ntwo');
});

test('phrases follow each other with one space, and sentences start with a capital', () => {
  const talk = [' hello there', ' how are you?', 'fine'].reduce(phrase, startTalk(''));
  expect(talk.text).toBe('Hello there how are you? Fine');
});

test('what is typed while talking stays', () => {
  // Before the guess
  let talk = guess(startTalk('Today'), 'was good');
  talk = typed(talk, 'Oh, Today was good');
  expect(phrase(talk, 'was very good').text).toBe('Oh, Today was very good');
  // Behind it
  talk = typed(guess(startTalk('Today'), 'was good'), 'Today was good!!');
  expect(phrase(talk, 'was fine').text).toBe('Today was fine!!');
  // In it: these words are settled, and only new ones follow
  talk = typed(guess(startTalk('Today'), 'was god'), 'Today was good');
  expect(phrase(talk, 'was god for me').text).toBe('Today was good for me');
});

test('a new start on the iPhone is noticed, and a better guess is not', () => {
  expect(startsAgain('I went home and slept', 'So', false)).toBe(true);
  expect(startsAgain('Good morning', 'I', true)).toBe(true);
  expect(startsAgain('Good morning', 'Good morning all', true)).toBe(false);
  expect(startsAgain('I want two', 'I want to go', false)).toBe(false);
  expect(startsAgain('', 'Hello', true)).toBe(false);
});

// The ways to listen

function ears() {
  const log: string[] = [];
  const all: Ears = {
    ready: () => log.push('ready'),
    guess: (text) => log.push(`~${text}`),
    phrase: (text) => log.push(text),
    level: (value) => log.push(`level ${value}`),
    end: (problem) => log.push(`end ${problem ?? 'well'}`),
  };
  return { log, all };
}

class FakeRecognition {
  static all: FakeRecognition[] = [];
  static refuse = false;
  lang = '';
  continuous = false;
  interimResults = false;
  onstart: (() => void) | null = null;
  onresult: InstanceType<RecognitionClass>['onresult'] = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  stopped = false;
  constructor() {
    FakeRecognition.all.push(this);
  }
  start() {
    if (FakeRecognition.refuse) throw new Error('already started');
    this.onstart?.();
  }
  stop() {
    this.stopped = true;
    this.onend?.();
  }
  say(...parts: [text: string, final?: boolean][]) {
    this.onresult?.({ results: parts.map(([transcript, isFinal = false]) => Object.assign([{ transcript }], { isFinal })) });
  }
  fail(error: string) {
    this.onerror?.({ error });
    this.onend?.();
  }
}
beforeEach(() => {
  FakeRecognition.all = [];
  FakeRecognition.refuse = false;
  vi.stubGlobal('navigator', { language: 'en-US' });
});
const last = () => FakeRecognition.all.at(-1)!;

test('browser: guesses, phrases, and going on when the browser ends it by itself', async () => {
  const { log, all } = ears();
  const stop = browserWay(FakeRecognition)(all);
  expect(last().continuous).toBe(true);
  last().say(['hel']);
  last().say(['hello', true], ['wor']);
  last().say(['hello', true], ['world', true]);
  await vi.advanceTimersByTimeAsync(5000);
  last().fail('no-speech');
  await vi.advanceTimersByTimeAsync(10);
  expect(FakeRecognition.all).toHaveLength(2);
  last().say(['again']);
  // Safari ends without settling the last words.
  stop();
  expect(log).toEqual(['ready', '~hel', 'hello', '~wor', 'world', '~', 'ready', '~again', 'again', 'end well']);
  await vi.advanceTimersByTimeAsync(5000);
  expect(FakeRecognition.all).toHaveLength(2);
});

test('browser: a stop between two phrases ends it too', async () => {
  const { log, all } = ears();
  const stop = browserWay(FakeRecognition)(all);
  last().onend?.();
  stop();
  await vi.advanceTimersByTimeAsync(1000);
  expect(FakeRecognition.all).toHaveLength(1);
  expect(log).toEqual(['ready', 'end well']);
});

test.each([
  ['not-allowed', false, 'denied'],
  ['service-not-allowed', true, 'frame'],
  ['audio-capture', false, 'no-microphone'],
  ['network', false, 'offline'],
  ['something-new', false, 'lost'],
])('browser: %s', (error, framed, problem) => {
  const { log, all } = ears();
  const onBlocked = vi.fn();
  browserWay(FakeRecognition, { framed, onBlocked })(all);
  last().fail(error);
  expect(log.at(-1)).toBe(`end ${problem}`);
  expect(onBlocked).toHaveBeenCalledTimes(framed ? 1 : 0);
});

test('browser: gives up when it ends at once again and again, or cannot start', async () => {
  const { log, all } = ears();
  browserWay(FakeRecognition)(all);
  for (let i = 0; i < 3; i++) {
    last().onend?.();
    await vi.advanceTimersByTimeAsync(700);
  }
  expect(log.at(-1)).toBe('end lost');
  FakeRecognition.refuse = true;
  const second = ears();
  browserWay(FakeRecognition)(second.all);
  expect(second.log).toEqual(['end busy']);
});

function fakeDictation() {
  const on: Record<string, (event: never) => void> = {};
  let answer: { resolve: () => void; reject: (error: unknown) => void };
  let stopped: () => void;
  const dictation: Dictation = {
    start: () => new Promise((resolve, reject) => (answer = { resolve, reject })),
    stop: () => new Promise((resolve) => (stopped = resolve)),
    onPartial: (handler) => ((on.partial = handler), () => {}),
    onFinal: (handler) => ((on.final = handler), () => {}),
    onState: (handler) => ((on.state = handler), () => {}),
  };
  const send = (name: string, event: object) => on[name]!(event as never);
  return { dictation, send, allow: () => answer.resolve(), refuse: (code: string) => answer.reject({ code }), stopped: () => stopped() };
}

test('claude: the last words still arrive after a stop', async () => {
  const { log, all } = ears();
  const fake = fakeDictation();
  const stop = claudeWay(fake.dictation, () => {})(all);
  fake.send('state', { state: 'starting' });
  fake.allow();
  await vi.advanceTimersByTimeAsync(0);
  fake.send('partial', { text: 'good eve' });
  stop();
  fake.send('final', { text: 'good evening' });
  fake.stopped();
  await vi.advanceTimersByTimeAsync(0);
  fake.send('state', { state: 'idle', reason: 'stopped' });
  expect(log).toEqual(['ready', '~good eve', 'good evening', 'end well']);
});

test.each([
  ['not_granted', 'denied', 1],
  ['dismissed', 'dismissed', 0],
  ['unavailable', 'frame', 0],
  ['rate_limited', 'busy', 0],
  ['upstream_error', 'lost', 0],
])('claude: %s', async (code, problem, refused) => {
  const { log, all } = ears();
  const onRefused = vi.fn();
  const fake = fakeDictation();
  claudeWay(fake.dictation, onRefused)(all);
  fake.refuse(code);
  await vi.advanceTimersByTimeAsync(0);
  fake.send('state', { state: 'idle', reason: code });
  expect(log).toEqual([`end ${problem}`]);
  expect(onRefused).toHaveBeenCalledTimes(refused);
});

function fakePhone(code?: string) {
  let handler: (event: SpeechEvent) => void = () => {};
  const phone = {
    startListening: vi.fn(async () => {
      if (code) throw Object.assign(new Error('no'), { code });
    }),
    stopListening: vi.fn(async () => {}),
    addListener: vi.fn(async (_: 'speech', next: typeof handler) => ((handler = next), { remove: async () => {} })),
  } satisfies PhoneSpeech;
  const id = () => (phone.startListening.mock.calls.at(-1) as unknown as [{ id: number }])[0].id;
  return { phone, send: (event: Omit<SpeechEvent, 'id'>, of = id()) => handler({ ...event, id: of }) };
}

test('phone: a pause does not lose words, and events of another start are ignored', async () => {
  const { log, all } = ears();
  const { phone, send } = fakePhone();
  const stop = phoneWay(phone, () => false)(all);
  await vi.advanceTimersByTimeAsync(0);
  expect(phone.startListening).toHaveBeenCalledWith({ id: expect.any(Number), server: false });
  send({ kind: 'level', level: 0.5 });
  send({ kind: 'guess', text: 'Good morning', pause: true });
  send({ kind: 'guess', text: 'I' });
  send({ kind: 'guess', text: 'not mine' }, -1);
  stop();
  send({ kind: 'phrase', text: '' });
  send({ kind: 'end' });
  expect(log).toEqual(['ready', 'level 0.5', '~Good morning', 'Good morning', '~I', 'I', 'end well']);
});

test.each([['denied', 'denied'], ['needs-server', 'ask-server'], ['unavailable', 'none'], ['no-microphone', 'no-microphone'], ['odd', 'lost']])(
  'phone: %s',
  async (code, problem) => {
    const { log, all } = ears();
    phoneWay(fakePhone(code).phone, () => false)(all);
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual([`end ${problem}`]);
  },
);

// The voice of the app

function fakeVoice(way: Way = 'browser') {
  let heard!: Ears;
  const stopped = vi.fn();
  const voice = new Voice(() => ({ way, listen: (next) => ((heard = next), stopped) }));
  const said: string[] = [];
  const taker = { guess: (text: string) => void said.push(`~${text}`), phrase: (text: string) => void said.push(text) };
  return { voice, ears: () => heard, stopped, said, taker };
}

test('words said before the page is there wait for it', () => {
  const { voice, ears: heard, said, taker } = fakeVoice();
  voice.start();
  heard().ready();
  heard().phrase('Dentist');
  heard().guess('Tues');
  voice.take(taker);
  heard().guess('Tuesday');
  expect(said).toEqual(['Dentist', '~Tues', '~Tuesday']);
});

test('it does not go on listening when no page comes, or when the page goes', async () => {
  const { voice, stopped, taker } = fakeVoice();
  voice.start();
  await vi.advanceTimersByTimeAsync(10_001);
  expect(voice.active).toBe(false);
  expect(stopped).toHaveBeenCalledTimes(1);
  const leave = voice.take(taker);
  voice.start();
  leave();
  // React puts a page back at once in development.
  const again = voice.take(taker);
  await vi.advanceTimersByTimeAsync(1);
  expect(voice.active).toBe(true);
  again();
  await vi.advanceTimersByTimeAsync(1);
  expect(voice.active).toBe(false);
});

test('a stop waits for the last words, but not forever, and keeps the last guess', async () => {
  const { voice, ears: heard, said, taker } = fakeVoice();
  voice.take(taker);
  voice.start();
  heard().guess('and then');
  const done = vi.fn();
  void voice.stop().then(done);
  await vi.advanceTimersByTimeAsync(1000);
  expect(voice.state.on).toBe('finishing');
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(3100);
  expect(done).toHaveBeenCalled();
  expect(said.at(-1)).toBe('and then');
  heard().phrase('too late');
  expect(said.at(-1)).toBe('and then');
});

test('losing the microphone keeps what was heard and says so', () => {
  const { voice, ears: heard, said, taker } = fakeVoice();
  voice.take(taker);
  voice.start();
  heard().guess('it was');
  heard().end('lost');
  expect(said).toEqual(['~it was', 'it was']);
  expect(voice.state).toEqual({ way: 'browser', on: 'idle', problem: 'lost' });
  voice.start();
  expect(voice.state.problem).toBeUndefined();
});

test('without a way to listen nothing starts', () => {
  const voice = new Voice(() => 'none');
  voice.start();
  expect(voice.state).toEqual({ way: null, on: 'idle', problem: 'none' });
});

test('a microphone that never starts is given up after a few seconds, and can be tried again', async () => {
  const { voice, ears: heard, stopped, taker } = fakeVoice();
  voice.take(taker);
  voice.start();
  await vi.advanceTimersByTimeAsync(7900);
  expect(voice.state).toMatchObject({ on: 'starting', asks: false });
  await vi.advanceTimersByTimeAsync(200);
  expect(voice.state).toEqual({ way: 'browser', on: 'idle', problem: 'slow' });
  expect(stopped).toHaveBeenCalledTimes(1);
  voice.again();
  heard().ready();
  await vi.advanceTimersByTimeAsync(100_000);
  expect(voice.state).toEqual({ way: 'browser', on: 'listening' });
});

test('while a question about the microphone may be open it waits longer, and says so', async () => {
  let heard!: Ears;
  const voice = new Voice(() => ({ way: 'claude', listen: (next) => ((heard = next), () => {}), asks: () => true }));
  voice.take({ guess: () => {}, phrase: () => {} });
  voice.start();
  expect(voice.state).toMatchObject({ on: 'starting', asks: true });
  await vi.advanceTimersByTimeAsync(8100);
  expect(voice.state).toMatchObject({ on: 'starting', asks: true, late: true });
  // The answer comes after half a minute.
  await vi.advanceTimersByTimeAsync(30_000);
  heard.ready();
  await vi.advanceTimersByTimeAsync(100_000);
  expect(voice.state).toEqual({ way: 'claude', on: 'listening' });
  voice.cut();
  // Never answered.
  voice.start();
  await vi.advanceTimersByTimeAsync(60_100);
  expect(voice.state).toEqual({ way: 'claude', on: 'idle', problem: 'slow' });
});

test('claude: a yes that comes after giving up does not leave the microphone on', async () => {
  const { log, all } = ears();
  const fake = fakeDictation();
  const stops = vi.spyOn(fake.dictation, 'stop');
  const stop = claudeWay(fake.dictation, () => {})(all);
  stop();
  fake.stopped();
  await vi.advanceTimersByTimeAsync(0);
  fake.allow();
  await vi.advanceTimersByTimeAsync(0);
  expect(stops).toHaveBeenCalledTimes(2);
  expect(log).toEqual(['end well']);
});
