import { CheckCircle2, Circle, Clock3, Eye, Lightbulb } from 'lucide-react'
import type { RelationEvidenceState } from '@/features/teaching/relations'

const SPEC: Record<RelationEvidenceState, {
  icon: typeof Circle
  className: string
}> = {
  none: { icon: Circle, className: 'border-teach-outline text-teach-ink-3' },
  touched: { icon: Eye, className: 'border-teach-outline text-teach-ink-2' },
  assisted: { icon: Lightbulb, className: 'border-teach-outline text-teach-ink-2' },
  independent: { icon: CheckCircle2, className: 'border-teach-success/45 text-teach-success' },
  due: { icon: Clock3, className: 'border-warning/45 text-warning' },
}

/**
 * Evidence state is carried by icon + label + border, never by colour alone.
 * Labels come from `deriveRelationEvidence`; this component never re-derives.
 */
export default function EvidenceStatusBadge({ state, label }: { state: RelationEvidenceState; label: string }) {
  const { icon: Icon, className } = SPEC[state]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium leading-4 ${className}`}>
      <Icon size={12} aria-hidden="true" />
      {label}
    </span>
  )
}
