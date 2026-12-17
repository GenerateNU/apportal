import Image from 'next/image'
import { Tooltip } from '@/components/Tooltip'

// The club's logo reads faster in a dense row than another word-pill; a
// same-role returner also gets a short label so the two are told apart at a glance.
export function ReturnerBadge({
  sameRole = false,
  showLabel = false,
}: {
  sameRole?: boolean
  showLabel?: boolean
}) {
  return (
    <Tooltip
      label={
        sameRole
          ? 'Accepted to this role in an earlier cycle'
          : 'Been in Generate previously'
      }
    >
      <span className="inline-flex w-fit shrink-0 items-center gap-1">
        <Image
          src="/GenerateNU Logo.png"
          alt=""
          width={12}
          height={12}
          className="object-contain"
        />
        {sameRole && !showLabel && (
          <span className="text-ink text-[10px] font-medium">Same role</span>
        )}
        <span
          className={showLabel ? 'text-ink text-xs font-medium' : 'sr-only'}
        >
          {sameRole ? 'Same-role returner' : 'Returner'}
        </span>
      </span>
    </Tooltip>
  )
}
