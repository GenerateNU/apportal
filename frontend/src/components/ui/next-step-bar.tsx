import { Card } from '@/components/ui/card'

export function NextStepBar({
  children,
  action,
}: {
  children: React.ReactNode
  action: React.ReactNode
}) {
  return (
    <Card className="border-l-ink flex w-full flex-wrap items-center justify-between gap-3 border-l-4">
      <div className="text-ink flex min-w-0 flex-wrap items-center gap-2 text-sm">
        {children}
      </div>
      <div className="flex flex-wrap items-center gap-3">{action}</div>
    </Card>
  )
}
