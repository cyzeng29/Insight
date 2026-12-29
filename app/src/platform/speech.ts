import { Capacitor } from '@capacitor/core';
import { startsAgain } from '../core/dictation.ts';
import { phoneSpeech, type PhoneSpeech } from './device.ts';

/**
 * Turns speech into words. There are three ways, and the first one that works is used: the iPhone itself, the
 * dictation of a page published on claude.ai, and the recognition that is built into the browser.
 */
export type Way = 'phone' | 'claude' | 'browser';

export type Problem =
  /** No way to listen here at all. */
  | 'none'
  /** The page around the lab has not answered yet. */
  | 'soon'
  | 'denied'
  | 'dismissed'
  /** The page around the lab does not let it listen. */
  | 'frame'
  /** This iPhone can only do it with Apple's servers, and nobody agreed to that yet. */
  | 'ask-server'
  | 'offline'
  | 'no-microphone'
  | 'busy'
  /** It never began to listen. */
  | 'slow'
  /** It was listening and stopped by itself. */
  | 'lost';

export interface VoiceState {
  way: Way | null;
  on: 'idle' | 'starting' | 'listening' | 'finishing';
  problem?: Problem;
  /** While it starts: a question about the microphone may be open, and only the user can go on. */
  asks?: boolean;
  /** While it starts: it takes too long. */
  late?: boolean;
}

/** What a way to listen reports. Nothing counts after `end`. */
export interface Ears {
  ready(): void;
  /** Replaces the last guess. */
  guess(text: string): void;
  phrase(text: string): void;
  level(value: number): void;
  end(problem?: Problem): void;
}
/** Starts at once, inside the tap. Returns how to stop: `end` follows when the last words are there. */
type Listen = (ears: Ears) => () => void;
interface Found {
  way: Way;
  listen: Listen;
  /** Whether the user may be asked about the microphone first. That takes as long as they need. */
  asks?: () => boolean;
}

export interface Taker {
  guess(text: string): void;
  phrase(text: string): void;
}

/** How long the last words may take after a stop. */
const LAST_WORDS = 4000;
/** A microphone that has not started by now will not. */
const TOO_LONG = 8000;
/** With a question open, it may still be answered. */
const FAR_TOO_LONG = 60_000;
/** Words are not kept for longer than this if no page wants them. */
const UNCLAIMED = 10_000;

export class Voice {
  state: VoiceState;
  /** The user agreed to Apple's servers. Asked again after a restart of the app. */
  allowServer = false;
  private readonly find: () => Found | Problem;
  private readonly watchers = new Set<() => void>();
  private taker: Taker | null = null;
  /** What was heard before a page was there to take it. */
  private early: string[] = [];
  private lastGuess = '';
  /** Counts the starts. The words of one turn belong together. */
  turn = 0;
  /** Asked for while the last words were still on their way. */
  private next = false;
  /** Goes up with every start and end, so that late words of an old one are not heard. */
  private run = 0;
  private stopWay: (() => void) | null = null;
  private ended: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private patience: ReturnType<typeof setTimeout> | undefined;
  private loud = { value: 0, at: 0, measured: false };

  constructor(find: () => Found | Problem) {
    this.find = find;
    this.state = { way: null, on: 'idle' };
    this.look();
  }

  get active(): boolean {
    return this.state.on !== 'idle';
  }

  /** Whether there is a way to listen may change while the app runs. */
  look(): void {
    if (this.active) return;
    const found = this.find();
    const way = typeof found === 'string' ? null : found.way;
    const { problem } = this.state;
    this.set({ way, on: 'idle', problem: way && (problem === 'soon' || problem === 'frame') ? undefined : problem });
  }

  subscribe = (watcher: () => void): (() => void) => {
    this.watchers.add(watcher);
    return () => this.watchers.delete(watcher);
  };

  /** Call it straight from a tap: browsers only open the microphone for one. */
  start(): void {
    // One ends before the next begins, and nothing of it is lost.
    if (this.state.on === 'finishing') this.next = true;
    if (this.active) return;
    const found = this.find();
    if (typeof found === 'string') return this.set({ way: this.state.way, on: 'idle', problem: found });
    const run = ++this.run;
    this.turn++;
    const live =
      <T extends unknown[]>(action: (...args: T) => void) =>
      (...args: T) => {
        if (run === this.run) action(...args);
      };
    this.early = [];
    this.lastGuess = '';
    this.loud = { value: 0, at: 0, measured: false };
    const asks = found.asks?.() ?? false;
    this.set({ way: found.way, on: 'starting', asks });
    this.patience = setTimeout(() => {
      if (!asks) return this.giveUp();
      this.set({ ...this.state, late: true });
      this.patience = setTimeout(() => this.giveUp(), FAR_TOO_LONG - TOO_LONG);
    }, TOO_LONG);
    if (!this.taker) this.wait(UNCLAIMED, () => this.taker || this.cut());
    this.stopWay = found.listen({
      ready: live(() => this.begun()),
      guess: live((text) => this.hear(text)),
      phrase: live((text) => this.settle(text)),
      level: live((value) => (this.loud = { value: Math.min(1, Math.max(0, value)), at: performance.now(), measured: true })),
      end: live((problem) => this.finish(problem)),
    });
  }

  /** Ends when the last words have arrived, or after a few seconds without them. */
  stop(): Promise<void> {
    if (!this.active) return Promise.resolve();
    this.next = false;
    // Nothing was heard yet, so there are no last words to wait for.
    if (this.state.on === 'starting') {
      this.cut();
      return Promise.resolve();
    }
    const done = new Promise<void>((resolve) => this.ended.push(resolve));
    if (this.state.on !== 'finishing') {
      this.set({ ...this.state, on: 'finishing' });
      this.wait(LAST_WORDS, () => this.finish());
      this.stopWay?.();
    }
    return done;
  }

  /** Ends at once. What was heard so far is already in the text. */
  cut(): void {
    if (!this.active) return;
    const stop = this.stopWay;
    this.lastGuess = '';
    this.next = false;
    this.finish();
    stop?.();
  }

  /** Starts over, for when it hangs. */
  again(): void {
    this.cut();
    this.start();
  }

  private giveUp(): void {
    const stop = this.stopWay;
    this.finish('slow');
    stop?.();
  }

  private begun(): void {
    if (this.state.on !== 'starting') return;
    clearTimeout(this.patience);
    this.set({ way: this.state.way, on: 'listening' });
  }

  /** The page that gets the words. Leaving it ends the listening. */
  take(taker: Taker): () => void {
    this.taker = taker;
    for (const text of this.early.splice(0)) taker.phrase(text);
    if (this.lastGuess) taker.guess(this.lastGuess);
    return () => {
      if (this.taker !== taker) return;
      this.taker = null;
      // React may only be putting the same page back.
      setTimeout(() => this.taker ?? this.cut());
    };
  }

  forget(): void {
    if (this.state.problem) this.set({ ...this.state, problem: undefined });
  }

  /** How loud it is now, from 0 to 1. Where nothing measures it, every new word is a small wave. */
  level(now = performance.now()): number {
    if (this.state.on !== 'listening') return 0;
    const { value, at, measured } = this.loud;
    return measured ? value : 0.12 + 0.06 * Math.sin(now / 520) + value * Math.exp(-(now - at) / 420);
  }

  private hear(text: string): void {
    this.begun();
    if (text && !this.loud.measured) this.loud = { value: 0.45 + ((text.length * 7) % 10) / 25, at: performance.now(), measured: false };
    this.lastGuess = text;
    this.taker?.guess(text);
  }

  private settle(text: string): void {
    this.lastGuess = '';
    if (!text.trim()) return this.taker?.guess('');
    if (this.taker) this.taker.phrase(text);
    else this.early.push(text);
  }

  private finish(problem?: Problem): void {
    // The last guess was never confirmed. It is still what was heard.
    if (this.lastGuess) this.settle(this.lastGuess);
    clearTimeout(this.timer);
    clearTimeout(this.patience);
    this.run++;
    this.stopWay = null;
    this.set({ way: this.state.way, on: 'idle', problem });
    this.look();
    for (const done of this.ended.splice(0)) done();
    const { next } = this;
    this.next = false;
    if (next) this.start();
  }

  private wait(time: number, action: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(action, time);
  }

  private set(next: VoiceState): void {
    this.state = next;
    for (const watcher of this.watchers) watcher();
  }
}

// The browser's own recognition

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
export type RecognitionClass = new () => Recognition;

const FAULTS: Record<string, Problem> = {
  'not-allowed': 'denied',
  'service-not-allowed': 'denied',
  'audio-capture': 'no-microphone',
  network: 'offline',
  'language-not-supported': 'none',
};
/** A browser ends it after every silence. After this long without a word, that is fine. */
const SILENCE = 180_000;

export function browserWay(Recognizer: RecognitionClass, { android = false, framed = false, onBlocked = () => {} } = {}): Listen {
  return (ears) => {
    let stopping = false;
    let fault: Problem | undefined;
    let quick = 0;
    let heardAt = Date.now();
    let heardAny = false;
    let one: Recognition | null = null;
    let again: ReturnType<typeof setTimeout> | undefined;

    function begin(): void {
      again = undefined;
      const startedAt = Date.now();
      let settled = 0;
      let open = '';
      one = new Recognizer();
      one.lang = navigator.language;
      // Android repeats itself when it goes on by itself, so there every phrase is a start of its own.
      one.continuous = !android;
      one.interimResults = true;
      // A yes that comes after the stop: then it must not stay on.
      one.onstart = () => (stopping ? one?.stop() : ears.ready());
      one.onresult = ({ results }) => {
        heardAt = Date.now();
        heardAny = true;
        open = '';
        for (let i = settled; i < results.length; i++) {
          const text = results[i]![0]!.transcript;
          if (results[i]!.isFinal) {
            ears.phrase(text);
            settled = i + 1;
          } else open += text;
        }
        ears.guess(open);
      };
      one.onerror = ({ error }) => {
        // Once it has worked, a refusal is only a hiccup of starting again.
        if (error === 'no-speech' || error === 'aborted') return;
        fault = FAULTS[error] ?? 'lost';
        if (fault === 'denied') fault = heardAny ? 'lost' : framed ? 'frame' : 'denied';
      };
      one.onend = () => {
        // Safari can end without settling the last words.
        if (open) ears.phrase(open);
        if (fault === 'frame') onBlocked();
        if (stopping || fault) return ears.end(stopping ? undefined : fault);
        quick = Date.now() - startedAt < 1000 ? quick + 1 : 0;
        if (quick >= 3) return ears.end('lost');
        if (Date.now() - heardAt > SILENCE) return ears.end();
        again = setTimeout(begin, quick * 300);
      };
      try {
        one.start();
      } catch {
        ears.end('busy');
      }
    }
    begin();
    return () => {
      stopping = true;
      // Between two phrases nothing is running that could say that it ended.
      if (again === undefined) return one?.stop();
      clearTimeout(again);
      ears.end();
    };
  };
}

// The dictation of claude.ai

export interface Dictation {
  start(): Promise<void>;
  stop(): Promise<void>;
  onPartial(handler: (event: { text: string }) => void): () => void;
  onFinal(handler: (event: { text: string }) => void): () => void;
  onState(handler: (event: { state: string; reason?: string }) => void): () => void;
}
const REASONS: Record<string, Problem | undefined> = {
  stopped: undefined,
  viewer_stopped: undefined,
  hidden: undefined,
  time_limit: undefined,
  not_granted: 'denied',
  dismissed: 'dismissed',
  no_gesture: 'dismissed',
  unavailable: 'frame',
  rate_limited: 'busy',
};

export function claudeWay(dictation: Dictation, onRefused: () => void): Listen {
  return (ears) => {
    const offs = [
      dictation.onPartial(({ text }) => ears.guess(text)),
      dictation.onFinal(({ text }) => ears.phrase(text)),
      dictation.onState(({ state, reason }) => {
        if (state === 'listening') ears.ready();
        if (state === 'idle' && reason) end(reason);
      }),
    ];
    let over = false;
    function end(reason: string): void {
      if (over) return;
      over = true;
      for (const off of offs) off?.();
      if (reason === 'not_granted') onRefused();
      ears.end(reason in REASONS ? REASONS[reason] : 'lost');
    }
    let left = false;
    // Nothing may be awaited before this.
    dictation.start().then(
      () => {
        // A yes to a question that nobody waited for any more: the microphone must not stay on.
        if (left) void dictation.stop().catch(() => {});
        else if (!over) ears.ready();
      },
      (error: { code?: string } | undefined) => end(error?.code ?? 'upstream_error'),
    );
    return () => {
      left = true;
      void dictation.stop().then(() => end('stopped'), () => end('stopped'));
    };
  };
}

// The iPhone. The Swift part is in ios/App/App/DevicePlugin.swift.

const PHONE_PROBLEMS: Record<string, Problem> = {
  denied: 'denied',
  'needs-server': 'ask-server',
  unavailable: 'none',
  'no-microphone': 'no-microphone',
  interrupted: 'lost',
  lost: 'lost',
};
let phoneRuns = 0;

export function phoneWay(phone: PhoneSpeech, allowServer: () => boolean): Listen {
  return (ears) => {
    const id = ++phoneRuns;
    let last = '';
    let paused = false;
    const keep = (next: string) => startsAgain(last, next, paused) && ears.phrase(last);
    const listener = phone.addListener('speech', (event) => {
      if (event.id !== id) return;
      if (event.kind === 'level') ears.level(event.level ?? 0);
      if (event.kind === 'guess' && event.text) {
        keep(event.text);
        [last, paused] = [event.text, !!event.pause];
        ears.guess(last);
      }
      if (event.kind === 'phrase') {
        // A final text can be empty although words were heard.
        const text = event.text || last;
        keep(text);
        [last, paused] = ['', false];
        ears.phrase(text);
      }
      if (event.kind === 'end') end(event.reason);
    });
    function end(reason?: string): void {
      void listener.then((one) => one.remove());
      ears.end(reason ? (PHONE_PROBLEMS[reason] ?? 'lost') : undefined);
    }
    // The words must not come before there is somebody to hear them.
    void listener
      .then(() => phone.startListening({ id, server: allowServer() }))
      .then(() => ears.ready())
      .catch((error: { code?: string }) => end(error.code ?? 'lost'));
    return () => void listener.then(() => phone.stopListening({ id })).catch(() => end());
  };
}

// The one that the app uses

type Claude = { use?: (name: string) => Promise<unknown> };

let dictation: Dictation | null | undefined;
let refused = false;
let blocked = false;
const openedAt = Date.now();
const inBrowser = typeof window !== 'undefined';
/** The browser has said that it will not ask. Safari never says so. */
let settled = false;
const claude = () => (window as { claude?: Claude }).claude;

export const voice: Voice = new Voice(() => {
  if (!inBrowser) return 'none';
  if (phoneSpeech) return { way: 'phone', listen: phoneWay(phoneSpeech, () => voice.allowServer), asks: () => !worked };
  if (Capacitor.isNativePlatform()) return 'none';
  if (refused) return 'denied';
  if (dictation) return { way: 'claude', listen: claudeWay(dictation, () => (refused = true)), asks: () => !worked };
  if (claude()?.use && dictation === undefined && Date.now() - openedAt < 6000) return 'soon';
  if (blocked) return 'frame';
  const { SpeechRecognition, webkitSpeechRecognition } = window as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  const Recognizer = SpeechRecognition ?? webkitSpeechRecognition;
  if (!Recognizer) return claude()?.use ? 'frame' : 'none';
  const [android, framed] = [/Android/.test(navigator.userAgent), window.parent !== window];
  return { way: 'browser', listen: browserWay(Recognizer, { android, framed, onBlocked: () => (blocked = true) }), asks: () => !worked && !settled };
});
/** It has listened before, so nobody is asked again. */
let worked = false;
voice.subscribe(() => (worked ||= voice.state.on === 'listening'));

/** Asks the page around the lab for its dictation. It can take a minute to say no, so nothing waits for this. */
export function prepareVoice(): void {
  document.addEventListener('visibilitychange', () => document.hidden && void voice.stop());
  void navigator.permissions
    ?.query({ name: 'microphone' as PermissionName })
    .then((status) => {
      const look = () => (settled = status.state !== 'prompt');
      look();
      status.onchange = look;
    })
    .catch(() => {});
  const use = claude()?.use;
  if (!use) return;
  setTimeout(() => voice.look(), 6100);
  Promise.resolve(use('dictation'))
    .catch(() => null)
    .then((found) => {
      dictation = (found as Dictation | null) ?? null;
      voice.look();
    });
}
