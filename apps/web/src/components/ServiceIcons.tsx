// The real marks of the services the app talks about (WhatsApp, M-Pesa, the Hermes agent behind the assistant), from the
// Hotel System's set; sources and owners in public/brand/services/ATTRIBUTION.md. SMS has no single brand, so it is
// a plain message bubble.
import { MessageSquareText } from 'lucide-react';
import { cx } from './ui';

type P = { className?: string; label?: string; size?: number };
function Mark({ src, label, className, size }: P & { src: string }) {
  return <img src={src} alt={label ?? ''} aria-hidden={label ? undefined : true} width={size ?? 32} height={size ?? 32} style={size ? { width: size, height: size } : undefined} className={cx('inline-block h-5 w-5 shrink-0 object-contain', className)} draggable={false} />;
}
export const WhatsAppIcon = (p: P) => <Mark src="/brand/services/whatsapp.svg" {...p} />;
export const MpesaIcon = (p: P) => <Mark src="/brand/services/mpesa.svg" {...p} />;
export const MpesaFull = (p: P) => <Mark src="/brand/services/mpesa-full.svg" {...p} />;
/** The Hermes agent's face, on a light disc so it reads on the dark theme (as in the Hotel System). */
export const HermesIcon = ({ className, label, size }: P) => <Mark src="/brand/services/hermes-agent.svg" label={label} size={size} className={cx('rounded-full bg-white p-0.5', className)} />;
export function SmsIcon({ className }: P) {
  return (
    <span className={cx('inline-grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#1a73e8] text-white', className)} aria-hidden>
      <MessageSquareText className="h-[70%] w-[70%]" strokeWidth={2.2} />
    </span>
  );
}
