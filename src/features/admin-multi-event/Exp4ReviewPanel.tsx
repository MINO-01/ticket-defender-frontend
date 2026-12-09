import { useState } from 'react'
import { Button } from '../../components/common/Button'
import { DataTable } from '../../components/common/DataTable'
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/common/Feedback'
import { describeAdminApiFailure } from '../../api/adminApiFailure'
import { useAdminQuery } from '../admin-auth/useAdminQuery'
import { canReadExp4, exp4MemberPageSchema, exp4Path, exp4ReviewPageSchema, exp4SourcePageSchema, originalCandidateDetail } from './exp4ReviewApi'
import type { Exp4Unit } from './exp4ReviewApi'
import type { MultiEventCandidate, MultiEventRun } from './multiEventInvestigationApi'

function useCursor() {
  const [history, setHistory] = useState<(string | null)[]>([null])
  return { cursor: history[history.length - 1] ?? null, hasPrevious: history.length > 1,
    previous: () => setHistory((values) => values.slice(0, -1)),
    next: (value: string | null) => { if (value !== null) setHistory((values) => [...values, value]) } }
}
function PageButtons({ position, next, label = '목록', onMove = () => {} }: { position: ReturnType<typeof useCursor>; next: string | null; label?: string; onMove?: () => void }) {
  return <p><Button size="small" variant="secondary" disabled={!position.hasPrevious} onClick={() => { position.previous(); onMove() }}>exp4 {label} 이전</Button>{' '}
    <Button size="small" variant="secondary" disabled={next === null} onClick={() => { position.next(next); onMove() }}>exp4 {label} 다음</Button></p>
}
function Failure({ query }: { query: ReturnType<typeof useAdminQuery> }) {
  if (query.result === null || query.result.kind === 'success') return null
  const message = describeAdminApiFailure(query.result, 'exp4 조회에 실패했습니다')
  return <ErrorState title={message.title} description={message.description} onRetry={query.retry} />
}
function Evidence({ unit }: { unit: Exp4Unit }) {
  const b = unit.scoreBreakdownV2
  if (b.quantityEvidenceStatus === 'UNAVAILABLE') return <span>수량 근거 확인 불가. 구매 한도 초과 여부를 확인할 수 없습니다.</span>
  return <span>검증된 구매 한도 초과 {b.accountsWithVerifiedExcess}명 / {(b.verifiedExcessAccountFraction * 100).toFixed(1)}%{' '}
    {b.quantityEvidenceStatus === 'PARTIAL_OBSERVED_LOWER_BOUND' ? '(부분 근거, 확인된 자료 기준의 관측 하한)' : '(출처 범위 근거 확인 완료)'}</span>
}
export function Exp4ReviewPanel({ eventId, run, onOpenSource }: { eventId: string; run: MultiEventRun; onOpenSource: (candidate: MultiEventCandidate | null) => void }) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<Exp4Unit | null>(null)
  const position = useCursor()
  const enabled = canReadExp4(run)
  const query = useAdminQuery(open && enabled ? exp4Path(eventId, run.id, position.cursor) : null, exp4ReviewPageSchema)
  const data = query.result?.kind === 'success' ? query.result.data : null
  const bound = data === null || (data.runId === run.id && data.ledgerVersionSetDigest === run.ledgerVersionSetDigest && data.cursor === position.cursor)
  if (!enabled) return null
  return <section aria-label="exp4 조사 목록"><h3>exp4 조사 우선순위</h3>
    <Button size="small" variant="secondary" onClick={() => setOpen((value) => !value)}>{open ? 'exp4 조사 목록 닫기' : 'exp4 조사 목록 보기'}</Button>
    {open && <><p>원본 후보를 통합한 조사 단위입니다. 점수는 조사 참고값이며 기존 등급을 적용하지 않습니다.</p>
      {!bound ? <ErrorState title="exp4 응답 범위가 일치하지 않습니다" onRetry={query.retry} />
        : query.result === null ? <LoadingSkeleton label="exp4 조사 목록을 불러오는 중" />
          : query.result.kind !== 'success' ? <Failure query={query} />
            : <><DataTable caption="exp4 조사 우선순위" rows={query.result.data.records} getRowKey={(item) => item.candidateId} emptyMessage="exp4 조사 결과가 없습니다." columns={[
              { key: 'rank', header: '조사 순위', render: (item) => item.rank },
              { key: 'score', header: '최종 조사 우선순위', render: (item) => item.score.toFixed(4) },
              { key: 'original', header: '원본 후보 최대 점수', render: (item) => item.v1Score.toFixed(4) },
              { key: 'members', header: '전체 구성원 수', render: (item) => `${item.scoreBreakdownV2.memberCount}명` },
              { key: 'evidence', header: '구매 한도 초과 근거', render: (item) => <Evidence unit={item} /> },
              { key: 'open', header: '원본과 구성원', render: (item) => <Button size="small" variant="secondary" onClick={() => { setSelected(item); onOpenSource(null) }}>조사 단위 열기</Button> },
            ]} /><PageButtons position={position} next={query.result.data.nextCursor} onMove={() => { setSelected(null); onOpenSource(null) }} />
              {selected !== null && <UnitDetail key={`${run.id}:${selected.candidateId}`} eventId={eventId} run={run} unit={selected} onOpenSource={onOpenSource} />}</>}
    </>}
  </section>
}
function UnitDetail({ eventId, run, unit, onOpenSource }: { eventId: string; run: MultiEventRun; unit: Exp4Unit; onOpenSource: (candidate: MultiEventCandidate | null) => void }) {
  const memberPosition = useCursor(), sourcePosition = useCursor()
  const members = useAdminQuery(exp4Path(eventId, run.id, memberPosition.cursor, 100, unit.candidateId, 'members'), exp4MemberPageSchema)
  const sources = useAdminQuery(exp4Path(eventId, run.id, sourcePosition.cursor, 100, unit.candidateId, 'sources'), exp4SourcePageSchema)
  const matches = (data: { runId: string; ledgerVersionSetDigest: string; candidateId: string; cursor: string | null }, cursor: string | null) =>
    data.runId === run.id && data.ledgerVersionSetDigest === run.ledgerVersionSetDigest && data.candidateId === unit.candidateId && data.cursor === cursor
  return <section aria-label="exp4 조사 단위 상세"><h4>원본 후보 목록</h4>
    <p>원본 후보별 상세와 관계 그래프를 조회합니다. 통합 구성원 전체에 관계를 확장하지 않습니다.</p>
    {sources.result === null ? <LoadingSkeleton label="exp4 원본 후보를 불러오는 중" /> : sources.result.kind !== 'success' ? <Failure query={sources} />
      : !matches(sources.result.data, sourcePosition.cursor) ? <ErrorState title="exp4 원본 응답 범위가 일치하지 않습니다" onRetry={sources.retry} />
        : <><DataTable caption="exp4 원본 후보" rows={sources.result.data.records} getRowKey={(item) => item.candidateId} emptyMessage="원본 후보가 없습니다." columns={[
          { key: 'id', header: '원본 후보 ID', render: (item) => item.candidateId },
          { key: 'open', header: '원본 근거', render: (item) => <Button size="small" variant="secondary" onClick={() => onOpenSource(originalCandidateDetail(item))}>원본 후보 상세 열기</Button> },
        ]} /><PageButtons label="원본" position={sourcePosition} next={sources.result.data.nextCursor} /></>}
    <h4>통합 조사 단위 구성원</h4>
    {members.result === null ? <LoadingSkeleton label="exp4 구성원을 불러오는 중" /> : members.result.kind !== 'success' ? <Failure query={members} />
      : !matches(members.result.data, memberPosition.cursor) ? <ErrorState title="exp4 구성원 응답 범위가 일치하지 않습니다" onRetry={members.retry} />
        : members.result.data.records.length === 0 ? <EmptyState title="표시할 exp4 구성원이 없습니다" />
          : <><DataTable caption="exp4 불투명 구성원" rows={members.result.data.records} getRowKey={(item) => item.memberId} columns={[
            { key: 'member', header: '구성원', render: (item) => item.memberId },
          ]} /><PageButtons label="구성원" position={memberPosition} next={members.result.data.nextCursor} /></>}
  </section>
}
