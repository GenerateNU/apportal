import { cn } from '@/lib/utils'

export function SectionDots({
  titles,
  current,
  reachableThrough,
  onSelect,
}: {
  titles: string[]
  current: number
  reachableThrough: number
  onSelect: (page: number) => void
}) {
  return (
    <nav
      aria-label={`Section ${current + 1} of ${titles.length}`}
      className="flex items-center gap-1"
    >
      {titles.map((title, i) => (
        <button
          key={i}
          type="button"
          title={title}
          aria-label={`Go to ${title}`}
          aria-current={i === current ? 'step' : undefined}
          disabled={i > reachableThrough}
          onClick={() => onSelect(i)}
          className="group p-1 disabled:cursor-not-allowed"
        >
          <span
            className={cn(
              'block h-2 rounded-full transition-all',
              i === current ? 'bg-ink w-5' : 'w-2',
              i < current && 'bg-ink',
              i > current && 'bg-gray-300 group-enabled:group-hover:bg-gray-400'
            )}
          />
        </button>
      ))}
    </nav>
  )
}
