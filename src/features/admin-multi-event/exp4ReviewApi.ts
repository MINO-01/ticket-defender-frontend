import { z } from 'zod'
import { adminApiPath } from '../../api/adminApiClient'
import { isUuid } from '../fan-report/intakeConfig'
import { exp3ProjectionVersion, exp3ScoreVersion, multiEventCandidateSchema, multiEventRunPath } from './multiEventInvestigationApi'
import type { MultiEventRun } from './multiEventInvestigationApi'

const uuid = z.string().refine(isUuid)
const count = z.number().int().nonnegative().refine(Number.isSafeInteger)
const score = z.number().finite().min(0).max(1)
const originalId = z.string().regex(/^multi-[a-f0-9]{64}$/)
const reviewId = z.string().regex(/^review-[a-f0-9]{64}$/)
const cursor = z.string().regex(/^[0-9]{1,10}$/).nullable()
export const exp4ScoreVersion = 'exp4-v2-verified-excess-rank'
export function canReadExp4(run: MultiEventRun) {
  return run.status === 'COMPLETED' && run.scoreVersion === exp3ScoreVersion && run.projectionVersion === exp3ProjectionVersion
}
const breakdown = z.object({
  sourceScore: score, verifiedExcessAccountFraction: score, memberCount: count.min(2),
  accountsWithVerifiedQuantity: count, accountsWithVerifiedExcess: count, accountsWithRepeatedVerifiedExcess: count,
  verifiedActiveAccountScopePairs: count, verifiedExcessAccountScopePairs: count,
  sourceScopeCount: count.min(1), verifiedScopeCount: count,
  quantityEvidenceStatus: z.enum(['UNAVAILABLE', 'PARTIAL_OBSERVED_LOWER_BOUND', 'COMPLETE_SOURCE_SCOPE_EVIDENCE']),
})
export const exp4UnitSchema = z.object({
  rank: count.min(1), candidateId: reviewId, score, v1Score: score,
  priorityBand: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  representativeCandidateId: originalId, sourceCandidateIds: z.array(originalId).min(1),
  sourceScores: z.array(z.object({ candidateId: originalId, score })).min(1),
  kind: z.enum(['COMPOSITE_REVIEW_SCOPE', 'SINGLE_CANDIDATE_REVIEW_SCOPE']),
  scoreMeaning: z.literal('RESEARCH_RANK_MEAN_V1_MAX_SCORE_AND_VERIFIED_EXCESS_ACCOUNT_FRACTION'),
  scoreVersion: z.literal(exp4ScoreVersion), priorityBandMeaning: z.literal('INHERITED_V1_SOURCE_BAND_NOT_V2_BAND'),
  scoreBreakdownV2: breakdown,
})
const envelope = {
  runId: uuid, ledgerVersionSetDigest: z.string().regex(/^[a-f0-9]{64}$/),
  scoreVersion: z.literal(exp4ScoreVersion), groupingVersion: z.literal('exp4-minimal-review-v1'),
  cursor, nextCursor: cursor, totalCount: count,
}
export const exp4ReviewPageSchema = z.object({ ...envelope, candidateId: z.null(), records: z.array(exp4UnitSchema) })
export const exp4MemberPageSchema = z.object({ ...envelope, candidateId: reviewId,
  records: z.array(z.object({ memberId: z.string().regex(/^[a-f0-9]{24}$/) })) })
const sourceSchema = z.object({
  candidateId: originalId, priorityBand: z.enum(['HIGH', 'MEDIUM', 'LOW']), scoreVersion: z.literal(exp3ScoreVersion),
  projectionVersion: z.literal(exp3ProjectionVersion), distinctAccountCount: count.min(2), distinctEventCount: count.min(1),
  distinctPerformanceCount: count.min(1), verifiedRelationshipCount: count,
  scoreBreakdown: z.object({ L: score, G: score, B: score, Q: score, R: score, score,
    quantityStatus: z.string(), quantityReason: z.string().nullable() }),
  availableSignals: z.array(z.string()), excludedSignals: z.array(z.string()), unavailableSignals: z.array(z.string()),
  normalSharingPossibilities: z.array(z.string()),
})
export const exp4SourcePageSchema = z.object({ ...envelope, candidateId: reviewId, records: z.array(sourceSchema) })
export type Exp4Unit = z.infer<typeof exp4UnitSchema>
export type Exp4Source = z.infer<typeof sourceSchema>
/** Adapt only the original candidate's representation; never score or rank a review union. */
export function originalCandidateDetail(source: Exp4Source) {
  return multiEventCandidateSchema.parse({ ...source, investigationScore: source.scoreBreakdown.score, baselineMaxScore: null,
    scoreBreakdown: JSON.stringify(source.scoreBreakdown), availableSignals: JSON.stringify(source.availableSignals),
    excludedSignals: JSON.stringify(source.excludedSignals), unavailableSignals: JSON.stringify(source.unavailableSignals),
    normalSharingPossibilities: JSON.stringify(source.normalSharingPossibilities) })
}
export function exp4Path(eventId: string, runId: string, pageCursor: string | null = null, limit = 100,
  unitId?: string, view?: 'members' | 'sources') {
  const base = multiEventRunPath(eventId, runId)
  if (base === null || !Number.isInteger(limit) || limit < 1 || limit > 500 || (pageCursor !== null && !/^[0-9]{1,10}$/.test(pageCursor))
    || (unitId !== undefined && !reviewId.safeParse(unitId).success) || ((unitId === undefined) !== (view === undefined))) return null
  return adminApiPath(`${base}/exp4/review-units${unitId === undefined ? '' : `/${unitId}/${view}`}`,
    pageCursor === null ? { limit } : { cursor: pageCursor, limit })
}
