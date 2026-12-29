import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { voice } from '../platform/speech.ts';
import { watchTilt, type Tilt } from '../platform/tilt.ts';
import { SoundLines } from './SoundLines.tsx';
import { useVoice } from './Talk.tsx';

/** Starts "Face down" from a tap. The words go where `useTalk` puts them, behind this screen. */
export function layDown(): FaceDownStart {
  let turn: (down: boolean) => void = () => {};
  const tilt = watchTilt((down) => turn(down));
  // Only the iPhone app may open the microphone later, without a tap. After Talk, it simply goes on listening.
  const waits = voice.state.way === 'phone' && !voice.active;
  if (!waits) voice.start();
  return { tilt, waits, onTurn: (action) => (turn = action) };
}
export interface FaceDownStart {
  tilt: Tilt;
  /** Listening starts when the phone is turned over. */
  waits: boolean;
  onTurn(action: (down: boolean) => void): void;
}

/** A dark screen that listens. Turning the phone back, a tap or a key ends it. */
export function FaceDown({ start: { tilt, waits, onTurn }, onClose }: { start: FaceDownStart; onClose: () => void }) {
  const { on, asks, late } = useVoice();
  const [waiting, setWaiting] = useState(waits);
  const [sensor, setSensor] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  function listen(): void {
    setWaiting(false);
    voice.start();
  }
  function finish(): void {
    // The last words still arrive while the page comes back.
    void voice.stop();
    close.current();
  }

  useEffect(() => {
    let current = true;
    void tilt.works.then((works) => {
      if (!current) return;
      setSensor(works);
      if (!works && waits) listen();
    });
    onTurn((down) => {
      if (!down) finish();
      else if (waits) listen();
    });
    const page = document.getElementById('root')!;
    page.inert = true;
    button.current!.focus();
    // The screen stays on, or the phone would lock and stop listening.
    let awake: { release(): Promise<void> } | undefined;
    navigator.wakeLock?.request('screen').then(
      (lock) => (current ? (awake = lock) : void lock.release()),
      () => {},
    );
    return () => {
      current = false;
      page.inert = false;
      void awake?.release().catch(() => {});
    };
  }, []);
  // Stopped by itself, such as by a phone call. What was heard is on the page, with a word about why.
  useEffect(() => {
    if (!waiting && on === 'idle') close.current();
  }, [waiting, on]);

  return createPortal(
    <div className="face-down" role="dialog" aria-modal="true" aria-label="Face down">
      <SoundLines shape="ring" unseen={tilt.isDown} />
      <p role="status">{waiting ? 'Turn the phone face down' : on === 'listening' ? 'Listening' : late ? 'The microphone has not started' : asks ? 'Allow the microphone if you are asked' : 'Starting…'}</p>
      <button ref={button} onClick={() => (waiting ? listen() : finish())} onKeyDown={({ key }) => key === 'Escape' && finish()}>
        {waiting ? 'or tap to start' : sensor ? 'Turn it back or tap to finish' : 'Tap or press space to finish'}
      </button>
    </div>,
    document.body,
  );
}
