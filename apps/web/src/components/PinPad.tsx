import { Keypad, cx } from './ui';
/** Four dots and the keypad. */
export function PinPad({ value, onChange, wrong }: { value: string; onChange: (v: string) => void; wrong?: boolean }) {
  return (
    <>
      <div className={cx('my-6 flex justify-center gap-5', wrong && 'nm-shake')} aria-live="polite" aria-label={`${value.length}/4`}>
        {[0, 1, 2, 3].map((i) => <span key={i} className={cx('h-4 w-4 rounded-full border-2 transition-[background-color,transform] duration-200', wrong ? 'border-rot bg-rot' : i < value.length ? 'scale-110 border-orange bg-orange' : 'border-edge')} />)}
      </div>
      <Keypad value={value} onChange={onChange} max={4} />
    </>
  );
}
