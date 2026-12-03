import React from 'react'

type Variant = 'primary' | 'secondary' | 'ghost'
type Size = 'sm' | 'md'
type Shape = 'default' | 'pill'

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap font-medium tracking-cn ' +
  'transition-[background-color,border-color,color,opacity] duration-150 disabled:cursor-not-allowed disabled:opacity-40'

const VARIANT: Record<Variant, string> = {
  primary: 'bg-ink-950 text-canvas hover:bg-accent',
  secondary:
    'border border-line-300 bg-surface text-text-primary hover:border-ink-450 hover:bg-surface-soft',
  ghost: 'text-text-secondary hover:bg-surface-muted hover:text-text-primary',
}

// 36px is the console action height; touch layouts get a 44px target.
const SIZE: Record<Size, string> = {
  sm: 'h-11 px-4 text-meta md:h-8 md:px-3',
  md: 'h-11 px-4 text-body md:h-9',
}

// Teaching actions are pills; workspace controls keep the 8px control radius.
const SHAPE: Record<Shape, string> = {
  default: 'rounded-md',
  pill: 'rounded-full',
}

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
  shape?: Shape
}

/** The single button primitive: every page action uses one of these variants. */
export default function Button({ variant = 'secondary', size = 'md', shape = 'default', className = '', type = 'button', ...rest }: Props) {
  return <button type={type} className={`${BASE} ${VARIANT[variant]} ${SIZE[size]} ${SHAPE[shape]} ${className}`} {...rest} />
}
