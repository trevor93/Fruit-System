import type { ReactNode, FC } from 'react';
export const GoldLeaf: FC<{ play: number; count?: number }>;
export const VoiceOrb: FC<{ state?: 'idle' | 'listening' | 'thinking' | 'speaking'; level?: number | (() => number); size?: number; label?: string; onPress?: () => void; children?: ReactNode; className?: string }>;
export const RouteTrack: FC<{ progress: number; from: string; to: string; eta?: string; state?: string; children?: ReactNode }>;
