import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/utils'

// Renders admin-authored Markdown (e.g. application intro/closing text)
// without pulling in @tailwindcss/typography — just enough element styling
// to read well inline with the rest of the app's type scale.
export function MarkdownContent({
  children,
  className,
  variant = 'default',
}: {
  children: string
  className?: string
  variant?: 'default' | 'article'
}) {
  const article = variant === 'article'
  return (
    <div
      className={cn(
        'flex flex-col [overflow-wrap:anywhere]',
        article ? 'text-text-secondary gap-4 text-base leading-7' : 'gap-3',
        className
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children, href }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-ink underline underline-offset-2"
            >
              {children}
            </a>
          ),
          ul: ({ children }) => (
            <ul
              className={cn(
                'list-disc pl-5',
                article && 'flex flex-col gap-1.5'
              )}
            >
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol
              className={cn(
                'list-decimal pl-5',
                article && 'flex flex-col gap-1.5'
              )}
            >
              {children}
            </ol>
          ),
          strong: ({ children }) => (
            <strong className={cn('font-semibold', article && 'text-ink')}>
              {children}
            </strong>
          ),
          h1: ({ children }) => (
            <h1 className="text-lg font-semibold">{children}</h1>
          ),
          h2: ({ children }) =>
            article ? (
              <h2 className="font-display text-ink mt-6 text-lg font-bold tracking-tight uppercase first:mt-0">
                {children}
              </h2>
            ) : (
              <h2 className="text-base font-semibold">{children}</h2>
            ),
          h3: ({ children }) => (
            <h3
              className={cn(
                'font-semibold',
                article ? 'text-ink mt-2 text-base' : 'text-sm'
              )}
            >
              {children}
            </h3>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-gray-300 pl-3 italic">
              {children}
            </blockquote>
          ),
          code: ({ children }) => (
            <code className="rounded bg-gray-100 px-1 py-0.5 text-xs">
              {children}
            </code>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table className="text-sm">{children}</table>
            </div>
          ),
          img: ({ src, alt }) =>
            typeof src === 'string' && src ? (
              <a href={src} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- authored links to any host */}
                <img
                  src={src}
                  alt={alt ?? ''}
                  loading="lazy"
                  className="max-h-96 max-w-full border border-gray-200"
                />
              </a>
            ) : null,
          pre: ({ children }) => (
            <pre className="overflow-x-auto">{children}</pre>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
