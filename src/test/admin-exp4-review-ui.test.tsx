import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAdminApiClient } from '../api/adminApiClient'
import { MultiEventInvestigationRoute } from '../features/admin-multi-event/MultiEventInvestigationPage'
import { exp3ProjectionVersion, exp3ScoreVersion } from '../features/admin-multi-event/multiEventInvestigationApi'
import { Exp4ReviewPanel } from '../features/admin-multi-event/Exp4ReviewPanel'
import type { MultiEventRun } from '../features/admin-multi-event/multiEventInvestigationApi'
import type { AdminApiClient } from '../api/adminApiClient'

const state = vi.hoisted(() => ({ client: null as AdminApiClient | null }))
vi.mock('../features/admin-auth/AdminAuthProvider', () => ({ useAdminApiClient: () => state.client }))
vi.mock('../features/admin-multi-event/MultiEventRelationshipGraph', () => ({ MultiEventRelationshipGraph: ({ candidate }: { candidate: { candidateId: string } }) => <div data-testid="existing-graph">{candidate.candidateId}</div> }))
const event = '11111111-1111-4111-8111-111111111111', runId = '22222222-2222-4222-8222-222222222222'
const review = `review-${'a'.repeat(64)}`, original = `multi-${'b'.repeat(64)}`
const digest = 'd'.repeat(64), opaque = 'a'.repeat(24)
const run: MultiEventRun = { id: runId, status: 'COMPLETED', failureCode: null, ledgerVersionSetDigest: digest,
  scoreVersion: exp3ScoreVersion, projectionVersion: exp3ProjectionVersion, algorithmVersion: 'gds-2.6.6',
  analysisAsOf: '2026-01-01T00:00:00Z', analysisStartAt: '2025-12-01T00:00:00Z', analysisEndAt: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:00:00Z' }
const source = { candidateId: original, priorityBand: 'HIGH', scoreVersion: exp3ScoreVersion, projectionVersion: exp3ProjectionVersion,
  distinctAccountCount: 2, distinctEventCount: 1, distinctPerformanceCount: 2, verifiedRelationshipCount: 1,
  scoreBreakdown: { L: .8, G: .6, B: .5, Q: .5, R: .5, score: .24, quantityStatus: 'VERIFIED', quantityReason: null },
  availableSignals: ['phone_hash'], excludedSignals: [], unavailableSignals: [], normalSharingPossibilities: [] }
function unit(status = 'COMPLETE_SOURCE_SCOPE_EVIDENCE', rank = 8) {
  return { rank, candidateId: review, score: .3, v1Score: .6, priorityBand: 'HIGH', representativeCandidateId: original,
    sourceCandidateIds: [original], sourceScores: [{ candidateId: original, score: .6 }], kind: 'SINGLE_CANDIDATE_REVIEW_SCOPE',
    scoreMeaning: 'RESEARCH_RANK_MEAN_V1_MAX_SCORE_AND_VERIFIED_EXCESS_ACCOUNT_FRACTION', scoreVersion: 'exp4-v2-verified-excess-rank',
    priorityBandMeaning: 'INHERITED_V1_SOURCE_BAND_NOT_V2_BAND', scoreBreakdownV2: { sourceScore: .6, verifiedExcessAccountFraction: .5,
      memberCount: 2, accountsWithVerifiedQuantity: 2, accountsWithVerifiedExcess: 1, accountsWithRepeatedVerifiedExcess: 0,
      verifiedActiveAccountScopePairs: 4, verifiedExcessAccountScopePairs: 1, sourceScopeCount: 2, verifiedScopeCount: 2, quantityEvidenceStatus: status } }
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
function envelope(records: unknown[], cursor: string | null = null, nextCursor: string | null = null, candidateId: string | null = null) {
  return { runId, ledgerVersionSetDigest: digest, scoreVersion: 'exp4-v2-verified-excess-rank', groupingVersion: 'exp4-minimal-review-v1', cursor, nextCursor, totalCount: records.length, candidateId, records }
}
function client(options: { evidence?: string; result?: 'error' | 'empty' | 'wrongScope'; paging?: boolean; status?: MultiEventRun['status'] } = {}) {
  const calls: string[] = []
  const fetchImpl = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input), window.location.origin)
    calls.push(`${init?.method ?? 'GET'} ${url.pathname}${url.search}`)
    const current = url.searchParams.get('cursor')
    if (url.pathname === '/api/v1/admin/events') return json({ items: [{ id: event, externalEventId: 'synthetic-event', name: '공연 A' }], page: 0, pageSize: 100, totalItems: 1, hasNext: false })
    if (url.pathname.endsWith('/performances')) return json({ items: [], page: 0, pageSize: 100, hasNext: false })
    if (url.pathname === `/api/v1/admin/multi-event-investigations/events/${event}`) return json({ items: [{ ...run, status: options.status ?? run.status, completedAt: options.status === 'RUNNING' ? null : run.completedAt }], page: 0, pageSize: 20, hasNext: false })
    if (url.pathname.endsWith('/exp4/review-units')) {
      if (options.result === 'error') return json({ code: 'EXP4_DATA_UNAVAILABLE' }, 503)
      if (options.result === 'empty') return json(envelope([]))
      const row = unit(options.evidence, current === null ? 8 : 99)
      if (options.evidence === 'UNAVAILABLE') { row.scoreBreakdownV2.accountsWithVerifiedExcess = 0; row.scoreBreakdownV2.verifiedExcessAccountFraction = 0 }
      return json({ ...envelope([row], current, options.paging && current === null ? '17' : null), runId: options.result === 'wrongScope' ? event : runId })
    }
    if (url.pathname.includes('/exp4/review-units/') && url.pathname.endsWith('/members')) return json(envelope([{ memberId: opaque }], current, null, review))
    if (url.pathname.includes('/exp4/review-units/') && url.pathname.endsWith('/sources')) return json(envelope([source], current, null, review))
    if (url.pathname.endsWith(`/${runId}/sources`)) return json([])
    if (url.pathname.endsWith(`/${runId}/candidates`)) return json({ items: [], page: 0, pageSize: 20, hasNext: false })
    if (url.pathname.endsWith(`/candidates/${original}/members`)) return json({ items: [{ memberId: opaque }], page: 0, pageSize: 100, hasNext: false })
    if (url.pathname.endsWith(`/candidates/${original}/relationships`)) return json({ items: [{ relationshipId: '33333333-3333-4333-8333-333333333333', signalType: 'phone_hash', accountCount: 2, sourceScopeCount: 1, memberIds: [opaque], membersTruncated: false, sourceScopes: [] }], page: 0, pageSize: 20, hasNext: false })
    return new Response(null, { status: 404 })
  })
  // Synthetic compact JWS, accepted only by this mocked client fixture.
  state.client = createAdminApiClient({ getAccessToken: () => 'e30.eyJzdWIiOiJzeW50aGV0aWMtYWRtaW4ifQ.c3ludGhldGljLXNpZ25hdHVyZQ', onUnauthorized: () => {}, fetchImpl })
  return { calls, fetchImpl }
}
afterEach(() => vi.clearAllMocks())
async function openPanel() { fireEvent.click(screen.getByRole('button', { name: 'exp4 조사 목록 보기' })); await screen.findByRole('table', { name: 'exp4 조사 우선순위' }) }

describe('exp4 minimal read UI', () => {
  it('opens an existing completed run and reuses original detail and graph without creating a job', async () => {
    const { calls } = client()
    render(<MemoryRouter><MultiEventInvestigationRoute /></MemoryRouter>)
    fireEvent.click(await screen.findByLabelText('공연 A'))
    fireEvent.click(screen.getByRole('button', { name: '기존 분석 작업 조회' }))
    fireEvent.click(await screen.findByRole('button', { name: '열기' }))
    await screen.findByRole('button', { name: 'exp4 조사 목록 보기' })
    await openPanel()
    const table = screen.getByRole('table', { name: 'exp4 조사 우선순위' })
    expect(within(table).getByText('8')).toBeInTheDocument()
    expect(within(table).getByText('0.3000')).toBeInTheDocument()
    expect(within(table).getByText('0.6000')).toBeInTheDocument()
    expect(within(table).queryByText('HIGH')).not.toBeInTheDocument()
    expect(within(table).getByText(/50.0%/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '조사 단위 열기' }))
    await screen.findByRole('table', { name: 'exp4 불투명 구성원' })
    fireEvent.click(await screen.findByRole('button', { name: '원본 후보 상세 열기' }))
    expect(await screen.findByTestId('existing-graph')).toHaveTextContent(original)
    fireEvent.click(screen.getByRole('button', { name: '조사 단위 열기' }))
    expect(screen.queryByTestId('existing-graph')).not.toBeInTheDocument()
    expect(calls).toContain(`GET /api/v1/admin/multi-event-investigations/events/${event}/${runId}/exp4/review-units/${review}/members?limit=100`)
    expect(calls.some((value) => value.includes(`/candidates/${original}/relationships`))).toBe(true)
    expect(calls.some((value) => value.includes(`/candidates/${review}`))).toBe(false)
    expect(calls.every((value) => value.startsWith('GET '))).toBe(true)
  })
  it('keeps server rank and cursor instead of calculating pages', async () => {
    const { calls } = client({ paging: true })
    render(<Exp4ReviewPanel eventId={event} run={run} onOpenSource={() => {}} />)
    await openPanel()
    fireEvent.click(screen.getByRole('button', { name: 'exp4 목록 다음' }))
    await waitFor(() => expect(screen.getByRole('table', { name: 'exp4 조사 우선순위' })).toHaveTextContent('99'))
    expect(calls.some((value) => value.endsWith('?cursor=17&limit=100'))).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'exp4 목록 이전' }))
    await waitFor(() => expect(screen.getByRole('table', { name: 'exp4 조사 우선순위' })).toHaveTextContent('8'))
  })
  it.each(['UNAVAILABLE', 'PARTIAL_OBSERVED_LOWER_BOUND'])('labels evidence status %s without declaring no excess', async (evidence) => {
    client({ evidence })
    render(<Exp4ReviewPanel eventId={event} run={run} onOpenSource={() => {}} />)
    await openPanel()
    const table = screen.getByRole('table', { name: 'exp4 조사 우선순위' })
    expect(table).toHaveTextContent(evidence === 'UNAVAILABLE' ? '수량 근거 확인 불가' : '관측 하한')
    expect(table).not.toHaveTextContent('초과 없음')
    if (evidence === 'UNAVAILABLE') expect(table).not.toHaveTextContent('0.0%')
  })
  it.each(['error', 'empty', 'wrongScope'] as const)('distinguishes response state %s', async (result) => {
    client({ result })
    render(<Exp4ReviewPanel eventId={event} run={run} onOpenSource={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'exp4 조사 목록 보기' }))
    if (result === 'empty') expect(await screen.findByText('exp4 조사 결과가 없습니다.')).toBeInTheDocument()
    else {
      await screen.findByRole('alert')
      expect(screen.queryByText('exp4 조사 결과가 없습니다.')).not.toBeInTheDocument()
    }
  })
  it('never queries exp4 for unfinished or exp2 runs and resets when the run changes', async () => {
    const { calls } = client()
    const view = render(<Exp4ReviewPanel key="first" eventId={event} run={{ ...run, status: 'RUNNING' }} onOpenSource={() => {}} />)
    expect(screen.queryByRole('button', { name: 'exp4 조사 목록 보기' })).not.toBeInTheDocument()
    view.rerender(<Exp4ReviewPanel key="second" eventId={event} run={{ ...run, scoreVersion: 'score-v2-exp2-multi-performance-recurrence' }} onOpenSource={() => {}} />)
    expect(calls).toHaveLength(0)
    view.rerender(<Exp4ReviewPanel key="third" eventId={event} run={run} onOpenSource={() => {}} />)
    await openPanel()
    view.rerender(<Exp4ReviewPanel key="fourth" eventId={event} run={{ ...run, id: event }} onOpenSource={() => {}} />)
    expect(screen.queryByRole('table', { name: 'exp4 조사 우선순위' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'exp4 조사 목록 보기' })).toBeInTheDocument()
  })
})
