import { count } from './format'

/** Horizontal bars for one series. Every value is written at its bar's end. */
export function BarList({ items }: { items: { name: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((item) => item.value))

  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item.name}
          className="grid grid-cols-[minmax(0,8rem)_1fr] items-center gap-3 rounded-sm text-sm hover:bg-muted"
        >
          <span className="truncate text-muted-foreground" title={item.name}>
            {item.name}
          </span>
          <span className="flex items-center gap-2 border-l">
            <span
              aria-hidden
              className="h-4 rounded-r-sm bg-(--viz-1)"
              // Leaves room for the number after the longest bar.
              style={{ width: `calc((100% - 3.5rem) * ${item.value / max})` }}
            />
            <span className="tabular-nums">{count(item.value)}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}
