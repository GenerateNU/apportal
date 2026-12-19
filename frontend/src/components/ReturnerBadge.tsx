import Image from 'next/image'
import { Tooltip } from '@/components/Tooltip'
import { RETURNER_DOT, RETURNER_LABEL, toReturnerKind } from '@/lib/returner'

// Logo for a Generate returner (or history with no kind set), a colored dot for a
// previous branch; a same-role returner also gets a short label.
export function ReturnerBadge({
  kind,
  sameRole = false,
  showLabel = false,
}: {
  kind?: string | null
  sameRole?: boolean
  showLabel?: boolean
}) {
  const k = toReturnerKind(kind)
  const label = sameRole
    ? 'Same-role returner'
    : RETURNER_LABEL[k ?? 'generate']
  const tooltip = sameRole
    ? 'Accepted to this role in an earlier cycle'
    : k && k !== 'generate'
      ? RETURNER_LABEL[k]
      : 'Been in Generate previously'
  return (
    <Tooltip label={tooltip}>
      <span className="inline-flex w-fit shrink-0 items-center gap-1">
        {k && k !== 'generate' ? (
          <span
            aria-hidden
            className={`size-2.5 rounded-full ${RETURNER_DOT[k]}`}
          />
        ) : (
          <Image
            src="/GenerateNU Logo.png"
            alt=""
            width={12}
            height={12}
            className="object-contain"
          />
        )}
        {sameRole && !showLabel && (
          <span className="text-ink text-[10px] font-medium">Same role</span>
        )}
        <span
          className={showLabel ? 'text-ink text-xs font-medium' : 'sr-only'}
        >
          {label}
        </span>
      </span>
    </Tooltip>
  )
}
