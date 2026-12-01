import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MultiEventRelationshipGraph } from '../features/admin-multi-event/MultiEventRelationshipGraph'
import type { MultiEventCandidate, MultiEventRelationship } from '../features/admin-multi-event/multiEventInvestigationApi'

const graphMock = vi.hoisted(() => ({
  created: 0,
  destroyed: 0,
  registered: 0,
  removed: 0,
  layoutOptions: null as null | { name: string; concentric?: (node: { data: (key: string) => string }) => number },
  layoutRuns: 0,
  fitCalls: 0,
  resizeCalls: 0,
  zoomLevel: 1,
  nodeIds: [] as string[],
  elementIds: [] as string[],
  relatedClass: '',
  selectedId: '',
  lookups: [] as string[],
  emptyChecks: [] as Array<{ id: string; empty: boolean }>,
  handlers: [] as Array<{ type: string; selector: string | null; handler: (event: { target: { id: () => string } | object }) => void }>,
  instance: null as unknown,
}))

vi.mock('cytoscape', () => ({ default: (options: { elements: Array<{ data: { id: string; kind?: string; source?: string } }>; layout: { name: string; concentric?: (node: { data: (key: string) => string }) => number } }) => {
  graphMock.created += 1
  graphMock.layoutOptions = options.layout
  graphMock.layoutRuns += 1
  graphMock.elementIds = options.elements.map((element) => element.data.id)
  graphMock.nodeIds = options.elements.filter((element) => element.data.kind !== undefined).map((element) => element.data.id)
  let destroyed = false
  const collection = {
    empty: () => false,
    unselect: () => collection,
    addClass: (value: string) => { graphMock.relatedClass = value; return collection },
    removeClass: () => collection,
    select: () => collection,
    neighborhood: () => collection,
  }
  const instance = {
    on: (type: string, selectorOrHandler: string | ((event: { target: object }) => void), maybeHandler?: (event: { target: { id: () => string } | object }) => void) => {
      graphMock.registered += 1
      graphMock.handlers.push({ type, selector: typeof selectorOrHandler === 'string' ? selectorOrHandler : null, handler: typeof selectorOrHandler === 'function' ? selectorOrHandler : maybeHandler! })
    },
    off: (type: string, selectorOrHandler: string | ((event: { target: object }) => void), maybeHandler?: (event: { target: { id: () => string } | object }) => void) => {
      graphMock.removed += 1
      const handler = typeof selectorOrHandler === 'function' ? selectorOrHandler : maybeHandler
      graphMock.handlers = graphMock.handlers.filter((item) => item.type !== type || item.handler !== handler)
    },
    destroy: () => { destroyed = true; graphMock.destroyed += 1 },
    destroyed: () => destroyed,
    layout: () => ({ run: () => undefined }),
    elements: () => collection,
    $id: (id: string) => {
      graphMock.lookups.push(id)
      const selected = {
        empty: () => {
          const empty = !graphMock.nodeIds.includes(id)
          graphMock.emptyChecks.push({ id, empty })
          return empty
        },
        removeClass: () => selected,
        select: () => { graphMock.selectedId = id; return selected },
        neighborhood: () => collection,
      }
      return selected
    },
    zoom: (value?: number) => {
      if (value !== undefined) graphMock.zoomLevel = value
      return graphMock.zoomLevel
    },
    fit: () => { graphMock.fitCalls += 1 },
    resize: () => { graphMock.resizeCalls += 1 },
  }
  graphMock.instance = instance
  return instance
} }))

const eventId = '11111111-1111-4111-8111-111111111111'
const performanceA = '22222222-2222-4222-8222-222222222222'
const performanceB = '33333333-3333-4333-8333-333333333333'
const memberA = 'abcdef1234567890abcdef12'
const memberB = 'abcdef2234567890abcdef12'
const memberC = 'cccccccccccccccccccccccc'
const relationshipA = '44444444-4444-4444-8444-444444444444'
const relationshipB = '55555555-5555-4555-8555-555555555555'
const scopeA = { eventId, performanceId: performanceA, ledgerVersionId: '66666666-6666-4666-8666-666666666666', eventReference: 'SYNTH-EVENT-A', sourceBatchId: 'SYNTH-BATCH-A' }
const scopeB = { eventId, performanceId: performanceB, ledgerVersionId: '77777777-7777-4777-8777-777777777777', eventReference: 'SYNTH-EVENT-A', sourceBatchId: 'SYNTH-BATCH-B' }

const candidate: MultiEventCandidate = {
  candidateId: `multi-${'c'.repeat(64)}`,
  priorityBand: 'LOW',
  investigationScore: 0.1514,
  baselineMaxScore: null,
  distinctAccountCount: 3,
  distinctEventCount: 1,
  distinctPerformanceCount: 2,
  verifiedRelationshipCount: 4,
  scoreBreakdown: '{}',
  availableSignals: '[]',
  excludedSignals: '[]',
  unavailableSignals: '[]',
  normalSharingPossibilities: '[]',
}

const relationships: MultiEventRelationship[] = [
  { relationshipId: relationshipA, signalType: 'device_id_hash', accountCount: 2, sourceScopeCount: 2, memberIds: [memberA, memberB], membersTruncated: false, sourceScopes: [scopeA, scopeB] },
  { relationshipId: relationshipB, signalType: 'stable_account_cocluster', accountCount: 2, sourceScopeCount: 2, memberIds: [memberB, memberC], membersTruncated: false, sourceScopes: [scopeA, scopeB] },
]

function resetGraphMock() {
  graphMock.created = 0
  graphMock.destroyed = 0
  graphMock.registered = 0
  graphMock.removed = 0
  graphMock.layoutOptions = null
  graphMock.layoutRuns = 0
  graphMock.fitCalls = 0
  graphMock.resizeCalls = 0
  graphMock.zoomLevel = 1
  graphMock.nodeIds = []
  graphMock.elementIds = []
  graphMock.relatedClass = ''
  graphMock.selectedId = ''
  graphMock.lookups = []
  graphMock.emptyChecks = []
  graphMock.handlers = []
}

function renderGraph(candidateValue = candidate, relationValues = relationships, pageNumber = 0) {
  return render(<MultiEventRelationshipGraph candidate={candidateValue} relationships={relationValues} pageNumber={pageNumber} />)
}

beforeEach(resetGraphMock)

describe('다공연 관계 그래프 UI', () => {
  it('범례, 표시 범위, 두 종류 노드와 관계 페이지 범위의 내장 레이아웃을 표시한다', () => {
    renderGraph()

    expect(screen.getByRole('region', { name: '검증된 관계 그래프' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /계정과 검증된 관계 그래프/ })).toBeInTheDocument()
    expect(screen.getByText('후보 전체 계정').parentElement).toHaveTextContent('3개')
    expect(screen.getByText('현재 관계 페이지의 계정 참조').parentElement).toHaveTextContent('3개')
    expect(screen.getByText('현재 그래프 표시 계정').parentElement).toHaveTextContent('3개 / 최대 20개')
    expect(screen.getByText('후보 전체 검증 관계').parentElement).toHaveTextContent('4개')
    expect(screen.getByText('현재 관계 페이지').parentElement).toHaveTextContent('2개, 페이지 1')
    expect(screen.getByText('원형: 불투명 계정 참조')).toBeInTheDocument()
    expect(screen.getByText('테두리 색: 기기')).toBeInTheDocument()
    expect(screen.getByText('테두리 색: 같은 계정 반복 동시 군집')).toBeInTheDocument()
    expect(graphMock.layoutOptions?.name).toBe('concentric')
    expect(graphMock.layoutOptions?.concentric?.({ data: () => 'relationship' })).toBe(2)
    expect(graphMock.layoutOptions?.concentric?.({ data: () => 'account' })).toBe(1)
    expect(graphMock.elementIds).toHaveLength(9)
  })

  it('키보드 선택과 그래프 탭으로 계정 및 관계 상세와 연결 강조를 제공한다', async () => {
    renderGraph()
    const picker = screen.getByRole('combobox', { name: '그래프 노드 선택' })

    fireEvent.change(picker, { target: { value: `relationship-${relationshipA}` } })
    expect(await screen.findByRole('region', { name: '선택한 관계 상세' })).toHaveTextContent('기기')
    expect(screen.getByRole('region', { name: '선택한 관계 상세' })).toHaveTextContent(/전체 연결 계정 수\s*2개/)
    expect(graphMock.nodeIds).toContain(`relationship-${relationshipA}`)
    await waitFor(() => expect(graphMock.lookups).toContain(`relationship-${relationshipA}`))
    expect(graphMock.emptyChecks).toContainEqual({ id: `relationship-${relationshipA}`, empty: false })
    await waitFor(() => expect(graphMock.selectedId).toBe(`relationship-${relationshipA}`))
    expect(graphMock.relatedClass).toBe('related')

    act(() => {
      const nodeHandler = graphMock.handlers.find((handler) => handler.selector === 'node')?.handler
      nodeHandler?.({ target: { id: () => `account-${memberA}` } })
    })
    expect(await screen.findByRole('region', { name: '선택한 계정 상세' })).toHaveTextContent(memberA)
    await waitFor(() => expect(graphMock.selectedId).toBe(`account-${memberA}`))
    expect(screen.getByRole('region', { name: '선택한 계정 상세' })).toHaveTextContent('현재 페이지와 필터에서 연결된 관계: 1개')
    fireEvent.click(screen.getByRole('button', { name: '선택 해제' }))
    expect(screen.queryByRole('region', { name: '선택한 계정 상세' })).toBeNull()
  })

  it('관계 유형 필터는 현재 페이지 그래프만 좁히고 전체 보기로 복구한다', () => {
    renderGraph()
    fireEvent.click(screen.getByRole('checkbox', { name: '기기' }))

    expect(screen.getByText('필터 적용 후 관계').parentElement).toHaveTextContent('1개 표시')
    expect(graphMock.elementIds).toContain(`relationship-${relationshipB}`)
    expect(graphMock.elementIds).not.toContain(`relationship-${relationshipA}`)
    expect(graphMock.created).toBe(2)
    expect(graphMock.destroyed).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: '전체 유형 표시' }))
    expect(screen.getByText('필터 적용 후 관계').parentElement).toHaveTextContent('2개 표시')
  })

  it('확대, 축소, 전체 보기, 크기 변경과 이벤트 정리를 지원한다', () => {
    const view = renderGraph()
    fireEvent.click(screen.getByRole('button', { name: '그래프 확대' }))
    expect(graphMock.zoomLevel).toBeCloseTo(1.2)
    fireEvent.click(screen.getByRole('button', { name: '그래프 축소' }))
    expect(graphMock.zoomLevel).toBeCloseTo(1)
    fireEvent.click(screen.getByRole('button', { name: '전체 보기' }))
    expect(graphMock.fitCalls).toBe(1)
    fireEvent(window, new Event('resize'))
    expect(graphMock.resizeCalls).toBe(1)
    expect(graphMock.registered).toBe(2)

    view.unmount()
    expect(graphMock.created).toBe(graphMock.destroyed)
    expect(graphMock.registered).toBe(graphMock.removed)
    fireEvent(window, new Event('resize'))
    expect(graphMock.resizeCalls).toBe(1)
  })

  it('구성원 일부 제공과 20개 제한을 전체 범위와 분리해 안내한다', () => {
    const partial = relationships.map((relationship) => relationship.relationshipId === relationshipA
      ? { ...relationship, accountCount: 4, membersTruncated: true }
      : relationship)
    const partialView = renderGraph(candidate, partial)

    expect(screen.getByRole('status')).toHaveTextContent('일부 관계의 구성원 목록이 부분 제공')
    fireEvent.change(screen.getByRole('combobox', { name: '그래프 노드 선택' }), { target: { value: `relationship-${relationshipA}` } })
    expect(screen.getByRole('region', { name: '선택한 관계 상세' })).toHaveTextContent(/전체 연결 계정 수\s*4개/)
    expect(screen.getByRole('region', { name: '선택한 관계 상세' })).toHaveTextContent('API 응답에서 구성원 목록 일부가 생략되었습니다.')
    partialView.unmount()

    const manyMembers = Array.from({ length: 23 }, (_, index) => index.toString(16).padStart(24, '0'))
    const manyRelation = [
      { ...relationships[0], accountCount: 20, memberIds: manyMembers.slice(0, 20), membersTruncated: false },
      { ...relationships[1], accountCount: 3, memberIds: manyMembers.slice(20), membersTruncated: false },
    ]
    const view = renderGraph({ ...candidate, distinctAccountCount: 23 }, manyRelation)
    expect(screen.getByText('현재 그래프 표시 계정').parentElement).toHaveTextContent('20개 / 최대 20개')
    expect(screen.getByRole('status')).toHaveTextContent('구성원 ID 3개는 화면 제한으로 그래프에 표시하지 않았습니다.')
    view.unmount()
  })

  it('페이지 또는 후보가 바뀌어 그래프가 다시 마운트되면 선택을 초기화한다', async () => {
    const view = render(<MultiEventRelationshipGraph key="candidate-a-page-0" candidate={candidate} relationships={relationships} pageNumber={0} />)
    fireEvent.change(screen.getByRole('combobox', { name: '그래프 노드 선택' }), { target: { value: `relationship-${relationshipA}` } })
    expect(await screen.findByRole('region', { name: '선택한 관계 상세' })).toBeInTheDocument()

    view.rerender(<MultiEventRelationshipGraph key="candidate-a-page-1" candidate={candidate} relationships={[relationships[1]]} pageNumber={1} />)
    expect(screen.queryByRole('region', { name: '선택한 관계 상세' })).toBeNull()
    expect(screen.getByText('현재 관계 페이지').parentElement).toHaveTextContent('1개, 페이지 2')
    expect(graphMock.created - graphMock.destroyed).toBe(1)

    const otherCandidate = { ...candidate, candidateId: `multi-${'d'.repeat(64)}` }
    view.rerender(<MultiEventRelationshipGraph key="candidate-b-page-0" candidate={otherCandidate} relationships={relationships} pageNumber={0} />)
    expect(screen.queryByRole('region', { name: '선택한 관계 상세' })).toBeNull()
    view.unmount()
    expect(graphMock.created).toBe(graphMock.destroyed)
  })

  it('현재 페이지 관계가 없거나 필터가 모두 꺼지면 빈 상태를 보여 준다', () => {
    const empty = renderGraph(candidate, [])
    expect(screen.getByText('선택한 관계 유형이 없습니다. 유형 필터를 확인해 주세요.')).toBeInTheDocument()
    expect(graphMock.created).toBe(0)
    empty.unmount()

    renderGraph()
    fireEvent.click(screen.getByRole('checkbox', { name: '기기' }))
    fireEvent.click(screen.getByRole('checkbox', { name: '같은 계정 반복 동시 군집' }))
    expect(screen.getByText('선택한 관계 유형이 없습니다. 유형 필터를 확인해 주세요.')).toBeInTheDocument()
  })
})
