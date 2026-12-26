// The Naim liquid bar for React 18 and 19 (Vite or Next). It keeps the app's own tabs, icons, words, badges and links;
// liquid-bar.css draws it and liquid-bar.ts moves it.
import { useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from 'react'
import { liquidBar, type LiquidBarOptions } from '@/lib/liquid-bar'

export type LiquidBarItem<T extends string = string> = {
  id: T
  label: string
  /** The app's own icon, drawn at 23 px (28 px when raised). */
  icon: ReactNode
  /** A count, shown on the icon. Say what it counts in the label the app already uses for screen readers, if it has one. */
  badge?: ReactNode
  /** The app's main action, raised in the middle. At most one, and only where the app already has it. */
  raised?: boolean
  /** A link instead of a button: `as={Link}` with `href` (Next) or `to` (React Router) in `props`. */
  as?: ElementType
  /** Anything the element needs: href, to, data-testid, aria-label, disabled. */
  props?: Record<string, unknown>
}

export type LiquidBarProps<T extends string> = LiquidBarOptions & {
  items: readonly LiquidBarItem<T>[]
  /** The tab to light. None of the items: nothing is lit. */
  current: T | null
  onSelect?: (id: T) => void
  /** The bar's name for screen readers. */
  label: string
  className?: string
  tone?: 'light' | 'dark'
}

export function LiquidBar<T extends string>({ items, current, onSelect, label, className, tone, when, bend }: LiquidBarProps<T>) {
  const nav = useRef<HTMLElement>(null)
  useEffect(() => (nav.current ? liquidBar(nav.current, { when, bend }) : undefined), [when, bend])
  const at = items.findIndex((i) => i.id === current)
  return (
    <nav
      ref={nav}
      className={className ? `lbar ${className}` : 'lbar'}
      aria-label={label}
      data-tone={tone}
      data-noswipe="" // the apps' own page swipe leaves the bar alone
      data-none={at < 0 || items[at]?.raised ? '' : undefined}
      style={{ '--lb-n': items.length, '--lb-i': Math.max(0, at) } as CSSProperties}
    >
      <div className="lbar-frame">
        <span className="lbar-glass" aria-hidden="true" />
        <div className="lbar-row">
          <span className="lbar-pill" aria-hidden="true" />
          {items.map(({ id, label: words, icon, badge, raised, as, props }) => {
            const El: ElementType = as ?? 'button'
            return (
              <El
                key={id}
                {...(as ? {} : { type: 'button' })}
                className="lbar-item"
                data-raised={raised ? '' : undefined}
                aria-current={id === current ? 'page' : undefined}
                onClick={() => onSelect?.(id)}
                {...props}
              >
                <span className="lbar-ic">
                  {icon}
                  {badge ? <span className="lbar-badge">{badge}</span> : null}
                </span>
                <span className="lbar-tx">{words}</span>
              </El>
            )
          })}
          <span className="lbar-drop" aria-hidden="true" />
        </div>
      </div>
    </nav>
  )
}
