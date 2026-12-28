import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ChangeEvent, type ReactNode, type RefObject } from 'react';
import { Capacitor } from '@capacitor/core';
import { guess, phrase, startTalk, typed, type Talk } from '../core/dictation.ts';
import { voice, type Problem, type VoiceState, type Way } from '../platform/speech.ts';
import { MicIcon, StopIcon } from './icons.tsx';
import { SoundLines } from './SoundLines.tsx';

export const useVoice = (): VoiceState => useSyncExternalStore(voice.subscribe, () => voice.state);

/** Guesses change many times a second. The draft is saved this often meanwhile. */
const KEEP_EVERY = 700;

interface TalkOptions {
  text: string;
  /** Shows the new text. */
  onText: (text: string) => void;
  /** Saves it as a draft. */
  onKeep: (text: string) => void;
  most?: number;
  onFull?: () => void;
}

/** A text field that can also be talked to. What was said and what is typed end up in the same text. */
export function useTalk(options: TalkOptions) {
  const field = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(options);
  latest.current = options;
  const talk = useRef<Talk | null>(null);
  /** Where the user last put the cursor. Without one, words go to the end. */
  const cursor = useRef<number | null>(null);
  const caret = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const unkept = useRef<string | null>(null);
  const listened = useRef(voice.active);
  const { on } = useVoice();

  function keep(): void {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (unkept.current !== null) latest.current.onKeep(unkept.current);
    unkept.current = null;
  }
  function show(next: Talk, settled: boolean): void {
    const { most = Infinity, onFull, onText } = latest.current;
    if (next.text.length > most) {
      void voice.stop();
      return onFull?.();
    }
    const before = talk.current!;
    talk.current = next;
    if (next.text === before.text && !settled) return;
    const place = field.current?.selectionEnd ?? 0;
    // The cursor stays where the user has it, or moves along behind the words.
    caret.current = place < before.from ? place : place > before.to ? place + next.text.length - before.text.length : next.to;
    unkept.current = next.text;
    onText(next.text);
    if (settled) keep();
    else timer.current ??= setTimeout(keep, KEEP_EVERY);
  }

  useEffect(() => {
    // After a page was put back, the text on the screen may be newer than this effect.
    const now = () => (talk.current ??= startTalk(latest.current.text, cursor.current ?? undefined));
    const leave = voice.take({
      guess: (heard) => show(guess(now(), heard), false),
      phrase: (heard) => show(phrase(now(), heard), true),
    });
    // An app in the background can be closed at any time.
    const onHide = () => document.hidden && keep();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      leave();
      keep();
    };
  }, []);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element || caret.current === null) return;
    const end = caret.current === options.text.length;
    if (document.activeElement === element) element.setSelectionRange(caret.current, caret.current);
    if (end) element.scrollTop = element.scrollHeight;
    caret.current = null;
  }, [options.text]);
  // A page that opened with the microphone gives its field to the keyboard when that did not work.
  useEffect(() => {
    if (on !== 'idle') return void (listened.current = true);
    if (talk.current) cursor.current = talk.current.to;
    talk.current = null;
    if (listened.current && voice.state.problem) field.current?.focus({ preventScroll: true });
  }, [on]);

  const remember = () => (cursor.current = field.current?.selectionEnd ?? null);
  return {
    /** For the text field. */
    field: {
      ref: field as RefObject<HTMLTextAreaElement>,
      // With the microphone on, the keyboard would only be in the way.
      autoFocus: !voice.active,
      onKeyUp: remember,
      onPointerUp: remember,
      onChange: ({ target }: ChangeEvent<HTMLTextAreaElement>) => {
        cursor.current = target.selectionEnd;
        if (talk.current) talk.current = typed(talk.current, target.value);
        unkept.current = target.value;
        latest.current.onText(target.value);
        keep();
      },
    },
    /** Before the text is saved for good: nothing may be added or kept as a draft after this. */
    close: () => {
      voice.cut();
      clearTimeout(timer.current);
      timer.current = undefined;
      unkept.current = null;
    },
  };
}

const PLACE = 'Open this page in Chrome or in the Claude app on a computer';
const native = Capacitor.isNativePlatform();
const PROBLEMS: Record<Exclude<Problem, 'ask-server'>, string> = {
  none: native ? 'This iPhone cannot turn speech into text right now.' : 'This browser cannot turn speech into text. Chrome and Safari can.',
  soon: 'The microphone is almost ready. Try again in a moment.',
  denied: native ? 'The microphone is off. Turn it on in the iPhone’s Settings, under this app.' : 'The microphone is off for this page. Your browser’s settings for this page can turn it on.',
  dismissed: 'The microphone is still off. Press Talk and choose Allow.',
  frame: `The microphone does not work here. ${PLACE}.`,
  offline: 'Speech needs a connection in this browser, and there is none.',
  'no-microphone': 'No microphone was found.',
  busy: 'Something else is using the microphone. Try again in a moment.',
  slow: 'The microphone did not start. You can type instead.',
  lost: 'The microphone stopped. What you said is kept.',
};
/** Who turns the sound into text. */
const SERVICE: Record<Way, () => string> = {
  phone: () => (voice.allowServer ? 'Apple’s servers turn this into text.' : 'This stays on your iPhone.'),
  claude: () => 'Claude turns this into text.',
  browser: () => 'Your browser may send the sound to its maker.',
};

const Again = () => (
  <button className="soft-link" onClick={() => voice.again()}>
    Try again
  </button>
);

/** The microphone below a text field: one press starts, one press stops. `children` stand beside it while it is off. */
export function TalkBar({ children }: { children?: ReactNode }) {
  const { way, on, problem, asks, late } = useVoice();
  const button = useRef<HTMLButtonElement>(null);
  // A page that opened with the microphone starts with its button, for the keyboard and VoiceOver.
  useLayoutEffect(() => {
    if (voice.active) button.current?.focus({ preventScroll: true });
    return () => voice.forget();
  }, []);
  const live = on !== 'idle';
  const agree = () => {
    voice.allowServer = true;
    voice.start();
  };
  return (
    <div className="talk-bar">
      {way && (
        <div className={live ? 'talk-glass is-live' : 'talk-glass'}>
          {live && <SoundLines shape="row" />}
          <button ref={button} disabled={on === 'finishing'} onClick={() => (live ? void voice.stop() : voice.start())}>
            {live ? <StopIcon /> : <MicIcon />}
            {live ? 'Stop' : 'Talk'}
          </button>
          {!live && children}
        </div>
      )}
      <div className="talk-note" role="status">
        {live && way ? (
          <>
            <p>
              <span className="hidden">{on === 'listening' ? 'Listening. ' : ''}</span>
              {on !== 'starting' ? SERVICE[way]() : late ? 'The microphone has not started. Allow it if you are asked, or type instead.' : asks ? 'Allow the microphone if you are asked.' : 'Starting the microphone…'}
            </p>
            {late && <Again />}
          </>
        ) : problem === 'ask-server' ? (
          <>
            <p>This iPhone needs Apple’s servers to turn speech into text. The sound of your voice would go to Apple.</p>
            <button className="soft-link" onClick={agree}>
              Use Apple’s servers
            </button>
            <button className="soft-link" onClick={() => voice.forget()}>
              No, I’ll type
            </button>
          </>
        ) : (
          <>
            {(problem || !way) && <p>{PROBLEMS[problem ?? 'none']}</p>}
            {problem === 'slow' && <Again />}
          </>
        )}
      </div>
    </div>
  );
}
