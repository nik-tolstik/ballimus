import { useRef } from 'react'
import { createIdempotencyKey } from '@football/api-client'

// Keep retries of the same draft idempotent if the server response was lost.
export function useSubmissionKey() {
  const last = useRef<{ payload: string; key: string } | null>(null)
  return (data: object) => {
    const payload = JSON.stringify(data)
    if (last.current?.payload !== payload) {
      last.current = { payload, key: createIdempotencyKey() }
    }
    return last.current.key
  }
}
