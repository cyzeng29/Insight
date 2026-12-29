import { useId, useMemo, useRef, type ReactNode, type RefObject } from 'react';

interface Control {
  ref: RefObject<HTMLDialogElement | null>;
  open: () => void;
}

export function useConfirm(): Control {
  const ref = useRef<HTMLDialogElement>(null);
  return useMemo(() => ({ ref, open: () => ref.current?.showModal() }), []);
}

interface Props {
  control: Control;
  title: string;
  action: string;
  onConfirm: () => void;
  children: ReactNode;
}

/** Asks before something that cannot be undone. */
export function Confirm({ control, title, action, onConfirm, children }: Props) {
  const id = useId();
  const close = () => control.ref.current?.close();
  return (
    <dialog ref={control.ref} aria-labelledby={id}>
      <div className="stack">
        <h2 id={id}>{title}</h2>
        <p>{children}</p>
        <button
          className="button danger"
          onClick={() => {
            close();
            onConfirm();
          }}
        >
          {action}
        </button>
        <button className="button quiet" autoFocus onClick={close}>
          Cancel
        </button>
      </div>
    </dialog>
  );
}
