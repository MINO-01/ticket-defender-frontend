import { describe, expect, it } from 'vitest'
import {
  multiEventAvailableModelsPath, multiEventAvailablePerformancesPath, multiEventCandidatesPath, multiEventMembersPath,
  multiEventAcceptedSchema, multiEventCandidateSchema, multiEventModelOptionsSchema, multiEventRelationshipsPath, multiEventRunListSchema, multiEventRetryPath, safeDetail,
} from '../features/admin-multi-event/multiEventInvestigationApi'

const eventId = '00000000-0000-4000-8000-000000000001'
const runId = '00000000-0000-4000-8000-000000000002'

describe('multi-event investigation API contract', () => {
  it('uses only validated UUID scope paths and bounded pages', () => {
    expect(multiEventAvailablePerformancesPath(eventId)).toBe(`/api/v1/admin/multi-event-investigations/events/${eventId}/performances?page=0&pageSize=100`)
    expect(multiEventAvailableModelsPath(eventId)).toBe(`/api/v1/admin/multi-event-investigations/events/${eventId}/models`)
    expect(multiEventCandidatesPath(eventId, runId, 0)).toContain('page=0&pageSize=20')
    expect(multiEventRetryPath(eventId, runId)).toBe(`/api/v1/admin/multi-event-investigations/events/${eventId}/${runId}/retry`)
    expect(multiEventMembersPath(eventId, runId, '../candidate', 0)).toBeNull()
    expect(multiEventMembersPath(eventId, runId, `multi-${'a'.repeat(64)}`, -1)).toBeNull()
    expect(multiEventRelationshipsPath(eventId, runId, `multi-${'a'.repeat(64)}`, Number.MAX_SAFE_INTEGER + 1)).toBeNull()
  })

  it('does not accept an incomplete completed run response', () => {
    expect(multiEventRunListSchema.safeParse([{ id: runId, status: 'COMPLETED', failureCode: null, ledgerVersionSetDigest: 'a'.repeat(64), scoreVersion: 'score-v2-exp2-multi-event-recurrence', projectionVersion: 'projection-v2.2-exp2-ipwindow-softhub', algorithmVersion: null, analysisAsOf: '2026-01-01T00:00:00Z', analysisStartAt: '2025-12-01T00:00:00Z', analysisEndAt: '2026-01-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', completedAt: null }]).success).toBe(false)
  })

  it('accepts the asynchronous Data processing state in run and idempotent acceptance responses', () => {
    const run = {
      id: runId, status: 'DATA_PENDING', failureCode: null, ledgerVersionSetDigest: 'a'.repeat(64),
      scoreVersion: 'score-v2-exp2-multi-event-recurrence', projectionVersion: 'projection-v2.2-exp2-ipwindow-softhub',
      algorithmVersion: null, analysisAsOf: '2026-01-01T00:00:00Z',
      analysisStartAt: '2025-12-01T00:00:00Z', analysisEndAt: '2026-01-01T00:00:00Z',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', completedAt: null,
    }
    expect(multiEventRunListSchema.safeParse({ items: [run], page: 0, pageSize: 20, hasNext: false }).success).toBe(true)
    expect(multiEventAcceptedSchema.parse({ runId, existing: true, status: 'DATA_PENDING' }).status).toBe('DATA_PENDING')
  })

  it('accepts the multi-performance score version, keeps retired runs readable and rejects unknown versions', () => {
    const run = (scoreVersion: string) => ({
      id: runId, status: 'DATA_PENDING', failureCode: null, ledgerVersionSetDigest: 'a'.repeat(64),
      scoreVersion, projectionVersion: 'projection-v2.2-exp2-ipwindow-softhub', algorithmVersion: null,
      analysisAsOf: '2026-01-01T00:00:00Z', analysisStartAt: '2025-12-01T00:00:00Z', analysisEndAt: '2026-01-01T00:00:00Z',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', completedAt: null,
    })
    const parse = (scoreVersion: string) => multiEventRunListSchema.safeParse({ items: [run(scoreVersion)], page: 0, pageSize: 20, hasNext: false }).success
    expect(parse('score-v2-exp2-multi-performance-recurrence')).toBe(true)
    expect(parse('score-v2-exp2-multi-event-recurrence')).toBe(true)
    expect(parse('score-v2-exp2-unknown')).toBe(false)
  })

  it('accepts the registered exp3 model pair and a one-performance E1 candidate', () => {
    const exp3Run = {
      id: runId, status: 'COMPLETED', failureCode: null, ledgerVersionSetDigest: 'a'.repeat(64),
      scoreVersion: 'score-v3-exp3-continuity', projectionVersion: 'projection-v3-exp3-continuity-ipwindow-2offset',
      algorithmVersion: 'synthetic', analysisAsOf: '2026-01-01T00:00:00Z',
      analysisStartAt: '2025-12-01T00:00:00Z', analysisEndAt: '2026-01-01T00:00:00Z',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:00Z',
    }
    expect(multiEventRunListSchema.safeParse({ items: [exp3Run], page: 0, pageSize: 20, hasNext: false }).success).toBe(true)
    expect(multiEventModelOptionsSchema.safeParse([
      { scoreVersion: 'score-v2-exp2-multi-performance-recurrence', projectionVersion: 'projection-v2.2-exp2-ipwindow-softhub', enabled: true, disabledReason: null },
      { scoreVersion: 'score-v3-exp3-continuity', projectionVersion: 'projection-v3-exp3-continuity-ipwindow-2offset', enabled: false, disabledReason: 'EXP3_ANALYSIS_DISABLED' },
    ]).success).toBe(true)
    expect(multiEventCandidateSchema.safeParse({
      candidateId: `multi-${'a'.repeat(64)}`, priorityBand: 'LOW', investigationScore: 0.051, baselineMaxScore: null,
      distinctAccountCount: 2, distinctEventCount: 1, distinctPerformanceCount: 1, verifiedRelationshipCount: 0,
      scoreBreakdown: '{}', availableSignals: '["REBOOK_CHAIN"]', excludedSignals: '[]', unavailableSignals: '[]', normalSharingPossibilities: '[]',
      reasons: [{ code: 'REBOOK_CHAIN', count: 2, performances: ['00000000-0000-4000-8000-000000000041'], strengthRank: 1 }],
    }).success).toBe(true)
  })

  it('only exposes object-shaped score details', () => {
    expect(safeDetail('{"L":0.8,"R":0.5}')).toEqual({ L: 0.8, R: 0.5 })
    expect(safeDetail('["unexpected"]')).toBeNull()
  })
})
