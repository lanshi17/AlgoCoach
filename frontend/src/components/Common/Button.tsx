import React from 'react'

type Variant = 'primary' | 'secondary' | 'ghost'
type Size = 'sm' | 'md'

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium tracking-cn ' +
  'transition-[background-color,border-color,color,opacity] duration-150 disabled:cursor-not-allowed disabled:opacity-40'

const VARIANT: Record<Variant, string> = {
  primary: 'bg-ink-950 text-white hover:opacity-90',
  secondary:
    'border border-line-300 bg-surface text-ink-900 hover:border-ink-450',
  ghost: 'text-text-secondary hover:bg-surface-muted hover:text-text-primary',
}

// 36px is the console action height; touch layouts get a 44px target.
const SIZE: Record<Size, string> = {
  sm: 'h-11 px-[18px] text-sm md:h-9',
  md: 'h-11 px-[18px] text-sm md:h-9',
}

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: Size
}

/** The single button primitive: every page action uses one of these variants. */
export default function Button({ variant = 'secondary', size = 'md', className = '', type = 'button', ...rest }: Props) {
  return <button type={type} className={`${BASE} ${VARIANT[variant]} ${SIZE[size]} ${className}`} {...rest} />
}
