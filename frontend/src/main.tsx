import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ensureConfig } from '@/features/auth/session'
import { reloadOnStaleChunk } from '@/lib/preload'
import { queryClient } from '@/lib/query'
import { routes } from './router'
import './index.css'

reloadOnStaleChunk()
const router = createBrowserRouter(routes)

// Fetches the feature flags and the CSRF cookie; a failure is retried before the next write.
ensureConfig(queryClient).catch(() => {})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
)
