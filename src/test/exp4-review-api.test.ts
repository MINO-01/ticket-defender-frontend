import { describe, expect, it } from 'vitest'
import { canReadExp4, exp4Path, exp4MemberPageSchema, exp4ReviewPageSchema, exp4SourcePageSchema, originalCandidateDetail } from '../features/admin-multi-event/exp4ReviewApi'
import { exp3ProjectionVersion, exp3ScoreVersion, multiEventMembersPath, multiEventRunSchema } from '../features/admin-multi-event/multiEventInvestigationApi'
const event = '11111111-1111-4111-8111-111111111111', run = '22222222-2222-4222-8222-222222222222'
const review = `review-${'a'.repeat(64)}`, source = `multi-${'b'.repeat(64)}`
const page = { runId: run, ledgerVersionSetDigest: 'd'.repeat(64), scoreVersion: 'exp4-v2-verified-excess-rank', groupingVersion: 'exp4-minimal-review-v1', cursor: null, nextCursor: null, totalCount: 0, candidateId: null, records: [] }

describe('exp4 read contract', () => {
  it('keeps cursor text and limit and separates review IDs from original IDs', () => {
    expect(exp4Path(event, run, '007', 20)).toBe(`/api/v1/admin/multi-event-investigations/events/${event}/${run}/exp4/review-units?cursor=007&limit=20`)
    expect(exp4Path(event, run, null, 100, review, 'members')).toContain(`/${review}/members?limit=100`)
    expect(exp4Path(event, run, null, 100, review, 'sources')).toContain(`/${review}/sources`)
    expect(exp4Path(event, run, null, 100, source, 'members')).toBeNull()
    expect(multiEventMembersPath(event, run, review, 0)).toBeNull()
    for (const invalid of ['../7', '-1', '12345678901']) expect(exp4Path(event, run, invalid)).toBeNull()
    expect(exp4Path(event, run, null, 501)).toBeNull()
    expect(exp4Path('invalid', run)).toBeNull()
  })
  it('accepts the Backend run envelope and opaque members, rejects internal HMAC members', () => {
    expect(exp4ReviewPageSchema.safeParse(page).success).toBe(true)
    expect(exp4ReviewPageSchema.safeParse({ ...page, scoreVersion: exp3ScoreVersion }).success).toBe(false)
    expect(exp4MemberPageSchema.safeParse({ ...page, candidateId: review, totalCount: 1, records: [{ memberId: 'a'.repeat(24) }] }).success).toBe(true)
    expect(exp4MemberPageSchema.safeParse({ ...page, candidateId: review, records: ['a'.repeat(64)] }).success).toBe(false)
    expect(exp4MemberPageSchema.safeParse({ ...page, candidateId: source }).success).toBe(false)
  })
  it('adapts only original candidate fields without assigning an exp4 score or band', () => {
    const data = exp4SourcePageSchema.parse({ ...page, candidateId: review, totalCount: 1, records: [{
      candidateId: source, priorityBand: 'HIGH', scoreVersion: exp3ScoreVersion, projectionVersion: exp3ProjectionVersion,
      distinctAccountCount: 2, distinctEventCount: 1, distinctPerformanceCount: 2, verifiedRelationshipCount: 1,
      scoreBreakdown: { L: .8, G: .6, B: .5, Q: .5, R: .5, score: .24, quantityStatus: 'VERIFIED', quantityReason: null },
      availableSignals: ['phone_hash'], excludedSignals: [], unavailableSignals: [], normalSharingPossibilities: [],
    }] })
    const original = originalCandidateDetail(data.records[0]!)
    expect(original.candidateId).toBe(source)
    expect(original.investigationScore).toBe(.24)
    expect(original.priorityBand).toBe('HIGH')
    expect(JSON.parse(original.scoreBreakdown).score).toBe(.24)
  })
  it('only enables completed full exp3, leaving existing model definitions unchanged', () => {
    const model = multiEventRunSchema.parse({ id: run, status: 'COMPLETED', failureCode: null, ledgerVersionSetDigest: 'd'.repeat(64),
      scoreVersion: exp3ScoreVersion, projectionVersion: exp3ProjectionVersion, algorithmVersion: 'gds-2.6.6',
      analysisAsOf: '2026-01-01T00:00:00Z', analysisStartAt: '2025-12-01T00:00:00Z', analysisEndAt: '2026-01-01T00:00:00Z',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:00Z' })
    expect(canReadExp4(model)).toBe(true)
    expect(canReadExp4({ ...model, status: 'RUNNING' })).toBe(false)
    expect(canReadExp4({ ...model, projectionVersion: 'projection-v2.2-exp2-ipwindow-softhub' })).toBe(false)
    expect(canReadExp4({ ...model, scoreVersion: 'score-v2-exp2-multi-performance-recurrence' })).toBe(false)
  })
})
