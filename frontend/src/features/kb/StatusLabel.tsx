import { Badge } from '@/components/ui/badge'
import type { ArticleStatus } from './api'

export function StatusLabel({ status }: { status: ArticleStatus }) {
  return (
    <Badge variant={status === 'published' ? 'default' : 'secondary'}>
      {status === 'published' ? 'Published' : 'Draft'}
    </Badge>
  )
}
