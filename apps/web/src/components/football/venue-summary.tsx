import type { ReactNode } from 'react'
import { MapPin } from 'lucide-react'

import type { NormalizedVenue } from '@/normalize'

export function VenueSummary({ venue, children }: { readonly venue: NormalizedVenue; readonly children?: ReactNode }) {
  return <div className="flex items-center gap-2">
    <div className="min-w-0 flex-1">
      <p className="leading-snug font-semibold wrap-anywhere">{venue.name}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <span>{venue.venueType === 'indoor' ? 'В помещении' : 'На улице'}</span>
        {children}
      </div>
    </div>
    <a className="relative z-10 inline-flex h-11 shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 text-sm font-medium text-primary outline-none hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring"
      href={venue.mapUrl} target="_blank" rel="noreferrer" aria-label={`На карте — ${venue.name}`}>
      <MapPin className="size-4" aria-hidden="true" />Карта
    </a>
  </div>
}
