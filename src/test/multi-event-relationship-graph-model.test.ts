import { describe, expect, it } from 'vitest'
import type { MultiEventRelationship } from '../features/admin-multi-event/multiEventInvestigationApi'
import { buildMultiEventRelationshipGraphModel, MULTI_EVENT_GRAPH_ACCOUNT_LIMIT } from '../features/admin-multi-event/multiEventRelationshipGraphModel'

const eventId = '11111111-1111-4111-8111-111111111111'
const performanceId = '22222222-2222-4222-8222-222222222222'
const ledgerVersionId = '33333333-3333-4333-8333-333333333333'
const scope = { eventId, performanceId, ledgerVersionId, eventReference: 'SYNTH-EVENT', sourceBatchId: 'SYNTH-BATCH' }

function relationship(overrides: Partial<MultiEventRelationship> = {}): MultiEventRelationship {
  return {
    relationshipId: '44444444-4444-4444-8444-444444444444',
    signalType: 'device_id_hash',
    accountCount: 2,
    sourceScopeCount: 1,
    memberIds: ['aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb'],
    membersTruncated: false,
    sourceScopes: [scope],
    ...overrides,
  }
}

describe('다공연 관계 그래프 모델', () => {
  it('세 계정과 두 관계를 관계별 계정 참조에 따라 연결한다', () => {
    const first = relationship({ memberIds: ['aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb'] })
    const second = relationship({
      relationshipId: '55555555-5555-4555-8555-555555555555',
      signalType: 'stable_account_cocluster',
      memberIds: ['bbbbbbbbbbbbbbbbbbbbbbbb', 'cccccccccccccccccccccccc'],
    })

    const model = buildMultiEventRelationshipGraphModel([first, second])

    expect(model.nodes.filter((node) => node.kind === 'account')).toHaveLength(3)
    expect(model.nodes.filter((node) => node.kind === 'relationship')).toHaveLength(2)
    expect(model.edges).toHaveLength(4)
    expect(model.edges.every((edge) => edge.relationshipId === first.relationshipId || edge.relationshipId === second.relationshipId)).toBe(true)
    expect(model.nodes.filter((node) => node.kind === 'relationship').map((node) => node.label)).toEqual(['기기', '같은 계정 반복 동시 군집'])
  })

  it('중복 구성원과 중복 응답 행으로 계정 노드나 연결선을 중복 생성하지 않는다', () => {
    const duplicated = relationship({ memberIds: ['aaaaaaaaaaaaaaaaaaaaaaaa', 'aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb'] })
    const model = buildMultiEventRelationshipGraphModel([duplicated, duplicated])

    expect(model.nodes.filter((node) => node.kind === 'account')).toHaveLength(2)
    expect(model.nodes.filter((node) => node.kind === 'relationship')).toHaveLength(1)
    expect(model.edges).toHaveLength(2)
  })

  it('같은 신호 유형의 서로 다른 관계를 독립 노드와 관계별 연결로 유지한다', () => {
    const first = relationship({ memberIds: ['aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb'] })
    const second = relationship({
      relationshipId: '55555555-5555-4555-8555-555555555555',
      memberIds: ['aaaaaaaaaaaaaaaaaaaaaaaa', 'cccccccccccccccccccccccc'],
    })
    const model = buildMultiEventRelationshipGraphModel([first, second])

    expect(model.nodes.filter((node) => node.kind === 'relationship').map((node) => node.relationship.relationshipId)).toEqual([
      first.relationshipId, second.relationshipId,
    ])
    expect(model.nodes.filter((node) => node.kind === 'relationship').map((node) => node.label)).toEqual(['기기 1', '기기 2'])
    expect(model.edges.filter((edge) => edge.relationshipId === first.relationshipId).map((edge) => edge.memberId)).toEqual([
      'aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb',
    ])
    expect(model.edges.filter((edge) => edge.relationshipId === second.relationshipId).map((edge) => edge.memberId)).toEqual([
      'aaaaaaaaaaaaaaaaaaaaaaaa', 'cccccccccccccccccccccccc',
    ])
  })

  it('응답 memberIds에 없는 계정 간 또는 관계 간 연결을 만들지 않는다', () => {
    const first = relationship({ memberIds: ['aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb'] })
    const second = relationship({
      relationshipId: '55555555-5555-4555-8555-555555555555',
      memberIds: ['cccccccccccccccccccccccc', 'dddddddddddddddddddddddd'],
    })
    const model = buildMultiEventRelationshipGraphModel([first, second])

    expect(model.edges.every((edge) => edge.source.startsWith('account-') && edge.target.startsWith('relationship-'))).toBe(true)
    expect(model.edges).toHaveLength(4)
    expect(model.edges.some((edge) => edge.source === edge.target)).toBe(false)
  })

  it('20개 계정 제한을 유지하면서 제공 및 생략 범위를 계산한다', () => {
    const many = Array.from({ length: MULTI_EVENT_GRAPH_ACCOUNT_LIMIT + 2 }, (_, index) => index.toString(16).padStart(24, '0'))
    const model = buildMultiEventRelationshipGraphModel([
      relationship({ accountCount: MULTI_EVENT_GRAPH_ACCOUNT_LIMIT, memberIds: many.slice(0, MULTI_EVENT_GRAPH_ACCOUNT_LIMIT) }),
      relationship({ relationshipId: '55555555-5555-4555-8555-555555555555', accountCount: 2, memberIds: many.slice(MULTI_EVENT_GRAPH_ACCOUNT_LIMIT) }),
    ])

    expect(model.pageMemberIdCount).toBe(22)
    expect(model.filteredMemberIdCount).toBe(22)
    expect(model.displayedAccountCount).toBe(20)
    expect(model.omittedAccountCount).toBe(2)
    expect(model.edges).toHaveLength(20)
    expect(model.partialRelationshipCount).toBe(1)
  })

  it('membersTruncated와 accountCount를 표시 범위 계산에 반영한다', () => {
    const model = buildMultiEventRelationshipGraphModel([relationship({
      accountCount: 4,
      memberIds: ['aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb'],
      membersTruncated: true,
    })])

    expect(model.pageMemberIdCount).toBe(2)
    expect(model.partialRelationshipCount).toBe(1)
    expect(model.nodes.find((node) => node.kind === 'relationship')?.kind === 'relationship' &&
      model.nodes.find((node) => node.kind === 'relationship')?.isPartial).toBe(true)
  })

  it('긴 계정 참조는 축약하고 같은 접두부가 충돌하면 구분 가능한 길이로 늘린다', () => {
    const first = 'abcdef1234567890abcdef12'
    const second = 'abcdef2234567890abcdef12'
    const model = buildMultiEventRelationshipGraphModel([relationship({ memberIds: [first, second] })])
    const labels = model.nodes.filter((node) => node.kind === 'account').map((node) => node.label)

    expect(labels).toEqual(['계정 abcdef1…', '계정 abcdef2…'])
    expect(labels.every((label) => label.length < 24)).toBe(true)
  })

  it('알 수 없는 신호는 한국어 대체 라벨을 쓰고 관계 노드 자체는 유지한다', () => {
    const model = buildMultiEventRelationshipGraphModel([relationship({ signalType: 'future_signal_v9' })])
    const relationNode = model.nodes.find((node) => node.kind === 'relationship')

    expect(relationNode?.kind === 'relationship' && relationNode.label).toBe('알 수 없는 신호')
    expect(model.edges).toHaveLength(2)
  })

  it('빈 관계와 구성원 없는 관계를 임의 계정 없이 처리한다', () => {
    expect(buildMultiEventRelationshipGraphModel([])).toMatchObject({ nodes: [], edges: [], pageRelationshipCount: 0, pageMemberIdCount: 0 })
    const model = buildMultiEventRelationshipGraphModel([relationship({ memberIds: [], accountCount: 2, membersTruncated: true })])
    expect(model.nodes.filter((node) => node.kind === 'account')).toHaveLength(0)
    expect(model.nodes.filter((node) => node.kind === 'relationship')).toHaveLength(1)
    expect(model.edges).toHaveLength(0)
    expect(model.partialRelationshipCount).toBe(1)
  })

  it('관계 유형 필터는 현재 전달받은 관계만 남긴다', () => {
    const first = relationship()
    const second = relationship({ relationshipId: '55555555-5555-4555-8555-555555555555', signalType: 'refund_account_hash' })
    const model = buildMultiEventRelationshipGraphModel([first, second], new Set(['refund_account_hash']))

    expect(model.pageRelationshipCount).toBe(2)
    expect(model.filteredRelationshipCount).toBe(1)
    expect(model.nodes.filter((node) => node.kind === 'relationship').map((node) => node.relationship.relationshipId)).toEqual([second.relationshipId])
    expect(model.edges.every((edge) => edge.relationshipId === second.relationshipId)).toBe(true)
  })
})
