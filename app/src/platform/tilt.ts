/** Feels when the phone lies on its face. Without a sensor, `works` is false and nothing else happens. */
export interface Tilt {
  /** Known within about a second. */
  works: Promise<boolean>;
  isDown(): boolean;
  stop(): void;
}

/** A turn counts when the phone has stayed like that for so long. */
const HOLD = 350;

/** Which side is up: 1 on its back, 0 on an edge, -1 on its face. The angles are in degrees. */
export const facing = (beta: number, gamma: number): number => Math.cos((beta * Math.PI) / 180) * Math.cos((gamma * Math.PI) / 180);

/** Between the two there is a gap, so that a wobble changes nothing. */
export const turned = (down: boolean, up: number): boolean => (down ? up < -0.35 : up < -0.85);

/** Call it straight from a tap: an iPhone only then asks whether the page may feel movement. */
export function watchTilt(onTurn: (down: boolean) => void): Tilt {
  let down = false;
  let since: number | null = null;
  let answer: (works: boolean) => void;
  const works = new Promise<boolean>((resolve) => (answer = resolve));
  const listen = ({ beta, gamma }: DeviceOrientationEvent) => {
    if (beta === null || gamma === null) return;
    answer(true);
    const next = turned(down, facing(beta, gamma));
    if (next === down) return void (since = null);
    since ??= performance.now();
    if (performance.now() - since < HOLD) return;
    [down, since] = [next, null];
    onTurn(down);
  };
  const begin = () => {
    window.addEventListener('deviceorientation', listen);
    setTimeout(() => answer(false), 900);
  };
  const Sensor = typeof DeviceOrientationEvent === 'undefined' ? null : (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> });
  if (!Sensor) answer!(false);
  else if (Sensor.requestPermission) Sensor.requestPermission().then((said) => (said === 'granted' ? begin() : answer(false)), () => answer(false));
  else begin();
  return { works, isDown: () => down, stop: () => window.removeEventListener('deviceorientation', listen) };
}
