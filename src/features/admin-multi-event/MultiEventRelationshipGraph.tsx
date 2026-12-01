import { useEffect, useMemo, useRef, useState } from 'react'
import cytoscape from 'cytoscape'
import type { Core, ElementDefinition, EventObject, StylesheetJson } from 'cytoscape'
import type { MultiEventCandidate, MultiEventRelationship } from './multiEventInvestigationApi'
import { signalLabel } from './multiEventSignals'
import {
  buildMultiEventRelationshipGraphModel,
  MULTI_EVENT_GRAPH_ACCOUNT_LIMIT,
  type MultiEventAccountGraphNode,
  type MultiEventGraphNode,
  type MultiEventRelationshipGraphNode,
} from './multiEventRelationshipGraphModel'
import styles from './MultiEventRelationshipGraph.module.css'

type Props = {
  candidate: MultiEventCandidate
  relationships: MultiEventRelationship[]
  pageNumber: number
}

function sourceScopeLabel(scope: MultiEventRelationship['sourceScopes'][number]): string {
  return `${scope.eventReference} / ${scope.performanceId} / source batch ${scope.sourceBatchId}`
}

function graphElements(nodes: MultiEventGraphNode[], edges: ReturnType<typeof buildMultiEventRelationshipGraphModel>['edges']): ElementDefinition[] {
  return [
    ...nodes.map((node) => ({
      data: {
        id: node.id,
        label: node.label,
        kind: node.kind,
        color: node.kind === 'relationship' ? node.color : undefined,
      },
    })),
    ...edges.map((edge) => ({ data: { id: edge.id, source: edge.source, target: edge.target } })),
  ]
}

export const multiEventRelationshipGraphStyles: StylesheetJson = [
  { selector: 'node', style: { label: 'data(label)', color: '#15243a', 'font-size': 12, 'font-family': 'system-ui, sans-serif', 'text-wrap': 'wrap', 'text-max-width': '132px', 'text-halign': 'center', 'text-valign': 'center', 'text-background-color': '#ffffff', 'text-background-opacity': 0.86, 'text-background-padding': '2px', 'overlay-opacity': 0, 'min-zoomed-font-size': 9 } },
  { selector: 'node[kind = "account"]', style: { shape: 'ellipse', width: 56, height: 56, 'background-color': '#dcecff', 'border-color': '#2563a5', 'border-width': 2, 'text-valign': 'bottom', 'text-margin-y': 9 } },
  { selector: 'node[kind = "relationship"]', style: { shape: 'round-rectangle', width: 184, height: 76, padding: '8px', 'background-color': '#ffffff', 'border-color': 'data(color)', 'border-width': 3, 'font-weight': 700 } },
  { selector: 'edge', style: { width: 2, 'line-color': '#92a2b8', 'curve-style': 'bezier', opacity: 0.75, 'line-cap': 'round' } },
  { selector: '.dimmed', style: { opacity: 0.16 } },
  { selector: 'node.related', style: { opacity: 1, 'border-color': '#123f70', 'border-width': 4 } },
  { selector: 'edge.related', style: { opacity: 1, 'line-color': '#123f70', width: 4 } },
  { selector: ':selected', style: { 'border-color': '#123f70', 'border-width': 4, 'overlay-opacity': 0.12, 'overlay-color': '#3b82f6' } },
]

function selectedAccount(modelNodes: MultiEventGraphNode[], id: string | null): MultiEventAccountGraphNode | null {
  const node = modelNodes.find((item) => item.id === id)
  return node?.kind === 'account' ? node : null
}

function selectedRelationship(modelNodes: MultiEventGraphNode[], id: string | null): MultiEventRelationshipGraphNode | null {
  const node = modelNodes.find((item) => item.id === id)
  return node?.kind === 'relationship' ? node : null
}

export function MultiEventRelationshipGraph({ candidate, relationships, pageNumber }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const instanceRef = useRef<Core | null>(null)
  const signalTypes = useMemo(() => [...new Set(relationships.map((relationship) => relationship.signalType))].sort((a, b) => a.localeCompare(b)), [relationships])
  const [visibleSignalTypes, setVisibleSignalTypes] = useState<Set<string>>(() => new Set(signalTypes))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const graph = useMemo(() => buildMultiEventRelationshipGraphModel(relationships, visibleSignalTypes), [relationships, visibleSignalTypes])
  const currentAccount = selectedAccount(graph.nodes, selectedId)
  const currentRelationship = selectedRelationship(graph.nodes, selectedId)
  const accountRelationships = currentAccount === null ? [] : graph.nodes.filter((node): node is MultiEventRelationshipGraphNode =>
    node.kind === 'relationship' && node.relationship.memberIds.includes(currentAccount.memberId),
  )

  useEffect(() => {
    if (!containerRef.current || graph.nodes.length === 0) return
    const elements = graphElements(graph.nodes, graph.edges)
    const cy = cytoscape({
      container: containerRef.current,
      elements,
      layout: {
        name: 'concentric',
        concentric: (node) => node.data('kind') === 'relationship' ? 2 : 1,
        levelWidth: () => 1,
        minNodeSpacing: 90,
        startAngle: 3 * Math.PI / 2,
        clockwise: true,
        avoidOverlap: true,
        nodeDimensionsIncludeLabels: true,
        animate: false,
        fit: true,
        padding: 44,
        sort: (left, right) => left.id().localeCompare(right.id()),
      },
      userZoomingEnabled: true,
      userPanningEnabled: true,
      boxSelectionEnabled: false,
      style: multiEventRelationshipGraphStyles,
    })
    const selectNode = (event: EventObject) => setSelectedId(event.target.id())
    const clearOnBackground = (event: EventObject) => {
      if (event.target === cy) setSelectedId(null)
    }
    cy.on('tap', 'node', selectNode)
    cy.on('tap', clearOnBackground)
    const resize = () => {
      if (cy.destroyed()) return
      cy.resize()
      cy.fit(undefined, 44)
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(containerRef.current)
    window.addEventListener('resize', resize)
    instanceRef.current = cy
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', resize)
      cy.off('tap', 'node', selectNode)
      cy.off('tap', clearOnBackground)
      cy.destroy()
      if (instanceRef.current === cy) instanceRef.current = null
    }
  }, [graph])

  useEffect(() => {
    const cy = instanceRef.current
    if (!cy) return
    cy.elements().unselect().removeClass('related').removeClass('dimmed')
    if (selectedId === null) return
    const selected = cy.$id(selectedId)
    if (selected.empty()) return
    cy.elements().addClass('dimmed')
    selected.removeClass('dimmed').select()
    selected.neighborhood().removeClass('dimmed').addClass('related')
  }, [selectedId, graph])

  const setAllSignalTypes = () => {
    setSelectedId(null)
    setVisibleSignalTypes(new Set(signalTypes))
  }
  const toggleSignalType = (signalType: string) => setVisibleSignalTypes((current) => {
    const next = new Set(current)
    if (next.has(signalType)) next.delete(signalType)
    else next.add(signalType)
    setSelectedId(null)
    return next
  })
  const zoom = (factor: number) => {
    const cy = instanceRef.current
    if (cy) cy.zoom(Math.max(0.25, Math.min(3, cy.zoom() * factor)))
  }
  const fit = () => instanceRef.current?.fit(undefined, 44)
  const selectedOption = selectedId ?? ''
  const allPageHasIncompleteMembers = relationships.some((relationship) =>
    relationship.membersTruncated || relationship.accountCount > new Set(relationship.memberIds).size,
  )

  return <section className={styles.graphPanel} aria-label="검증된 관계 그래프">
    <div className={styles.heading}>
      <div>
        <h4>관계 그래프</h4>
        <p>현재 관계 페이지의 검증된 관계와 불투명 구성원만 연결합니다. 연결선에 방향 의미는 없습니다.</p>
      </div>
      <label className={styles.nodePicker}>키보드로 노드 선택
        <select aria-label="그래프 노드 선택" value={selectedOption} onChange={(event) => setSelectedId(event.target.value || null)}>
          <option value="">선택 안 함</option>
          {graph.nodes.map((node) => <option key={node.id} value={node.id}>{node.kind === 'account' ? node.label : `관계: ${node.label}`}</option>)}
        </select>
      </label>
    </div>

    <dl className={styles.rangeList} aria-label="그래프 표시 범위">
      <div><dt>후보 전체 계정</dt><dd>{candidate.distinctAccountCount}개</dd></div>
      <div><dt>현재 관계 페이지의 계정 참조</dt><dd>{graph.pageMemberIdCount}개</dd></div>
      <div><dt>현재 그래프 표시 계정</dt><dd>{graph.displayedAccountCount}개 / 최대 {MULTI_EVENT_GRAPH_ACCOUNT_LIMIT}개</dd></div>
      <div><dt>후보 전체 검증 관계</dt><dd>{candidate.verifiedRelationshipCount}개</dd></div>
      <div><dt>현재 관계 페이지</dt><dd>{graph.pageRelationshipCount}개, 페이지 {pageNumber + 1}</dd></div>
      <div><dt>필터 적용 후 관계</dt><dd>{graph.filteredRelationshipCount}개 표시</dd></div>
    </dl>
    {(graph.omittedAccountCount > 0 || graph.partialRelationshipCount > 0 || allPageHasIncompleteMembers) && <p className={styles.rangeWarning} role="status">
      {graph.omittedAccountCount > 0 && <>현재 필터에서 구성원 ID {graph.omittedAccountCount}개는 화면 제한으로 그래프에 표시하지 않았습니다. </>}
      {(graph.partialRelationshipCount > 0 || allPageHasIncompleteMembers) && <>일부 관계의 구성원 목록이 부분 제공되었거나 현재 그래프 표시 범위보다 큽니다. 그래프가 후보 전체를 완전하게 나타내지 않습니다.</>}
    </p>}

    <fieldset className={styles.filters}>
      <legend>관계 유형 필터, 현재 페이지에 받은 관계에만 적용</legend>
      <button type="button" className={styles.textButton} onClick={setAllSignalTypes} disabled={visibleSignalTypes.size === signalTypes.length}>전체 유형 표시</button>
      {signalTypes.map((signalType) => <label key={signalType}>
        <input type="checkbox" checked={visibleSignalTypes.has(signalType)} onChange={() => toggleSignalType(signalType)} />
        <span>{signalLabel(signalType)}</span>
      </label>)}
    </fieldset>

    <div className={styles.toolbar} aria-label="그래프 탐색 도구">
      <button type="button" aria-label="그래프 확대" onClick={() => zoom(1.2)} disabled={graph.nodes.length === 0}>＋</button>
      <button type="button" aria-label="그래프 축소" onClick={() => zoom(1 / 1.2)} disabled={graph.nodes.length === 0}>−</button>
      <button type="button" onClick={fit} disabled={graph.nodes.length === 0}>전체 보기</button>
      <button type="button" onClick={() => setSelectedId(null)} disabled={selectedId === null}>선택 해제</button>
    </div>
    {graph.nodes.length === 0
      ? <p className={styles.emptyGraph}>선택한 관계 유형이 없습니다. 유형 필터를 확인해 주세요.</p>
      : <div ref={containerRef} className={styles.canvas} role="img" aria-label="계정과 검증된 관계 그래프. 배경 드래그로 이동하고 노드를 드래그해 위치를 조정할 수 있습니다." />}
    <ul className={styles.legend} aria-label="그래프 범례">
      <li><span className={styles.accountSwatch} aria-hidden="true" />원형: 불투명 계정 참조</li>
      {signalTypes.filter((signalType) => visibleSignalTypes.has(signalType)).map((signalType) => {
        const node = graph.nodes.find((item): item is MultiEventRelationshipGraphNode => item.kind === 'relationship' && item.signalType === signalType)
        return <li key={signalType}><span className={styles.relationshipSwatch} style={{ borderColor: node?.color ?? '#475569' }} aria-hidden="true" />테두리 색: {signalLabel(signalType)}</li>
      })}
    </ul>
    <p className={styles.help}>기본 배치는 검증된 관계를 가운데에 두고 연결 계정을 주변에 배치합니다. 드래그로 노드와 화면을 이동하고 휠 또는 버튼으로 확대할 수 있습니다.</p>

    {currentAccount !== null && <div className={styles.selection} role="region" aria-live="polite" aria-label="선택한 계정 상세">
      <h5>계정 선택 상세</h5>
      <p><strong>불투명 구성원 참조:</strong> <code>{currentAccount.memberId}</code></p>
      <p><strong>현재 페이지와 필터에서 연결된 관계:</strong> {accountRelationships.length}개</p>
      {accountRelationships.length === 0 ? <p>현재 필터에서 연결 관계가 없습니다.</p> : <ul>{accountRelationships.map((node) => <li key={node.id}>{node.label}, 관계 참조 {node.relationship.relationshipId}</li>)}</ul>}
      <p className={styles.muted}>표시 범위는 현재 관계 페이지와 선택한 유형 필터입니다. 후보 전체 연결을 뜻하지 않습니다.</p>
    </div>}
    {currentRelationship !== null && <div className={styles.selection} role="region" aria-live="polite" aria-label="선택한 관계 상세">
      <h5>관계 선택 상세</h5>
      <dl className={styles.detailList}>
        <div><dt>신호 유형</dt><dd>{signalLabel(currentRelationship.signalType)}</dd></div>
        <div><dt>관계 참조</dt><dd><code>{currentRelationship.relationship.relationshipId}</code></dd></div>
        <div><dt>전체 연결 계정 수</dt><dd>{currentRelationship.relationship.accountCount}개</dd></div>
        <div><dt>현재 그래프 연결 계정</dt><dd>{currentRelationship.connectedAccountCount}개</dd></div>
        <div><dt>관련 공연 및 회차</dt><dd>{currentRelationship.relationship.sourceScopeCount}개</dd></div>
      </dl>
      {currentRelationship.isPartial && <p className={styles.rangeWarning}>이 관계의 구성원 일부가 API에서 생략되었거나 그래프 표시 제한으로 빠졌습니다. 아래 목록은 현재 그래프에서 확인되는 계정입니다.</p>}
      <ul className={styles.scopeList}>{currentRelationship.relationship.sourceScopes.map((scope, index) => <li key={`${scope.eventId}-${scope.performanceId}-${scope.ledgerVersionId}-${index}`}>{sourceScopeLabel(scope)}</li>)}</ul>
      {currentRelationship.relationship.memberIds.length > 0 && <details>
        <summary>현재 페이지에서 제공한 불투명 구성원 참조 {currentRelationship.relationship.memberIds.length}개</summary>
        <ul>{[...new Set(currentRelationship.relationship.memberIds)].sort((a, b) => a.localeCompare(b)).map((memberId) => <li key={memberId}><code>{memberId}</code></li>)}</ul>
      </details>}
      {currentRelationship.relationship.membersTruncated && <p className={styles.muted}>API 응답에서 구성원 목록 일부가 생략되었습니다.</p>}
    </div>}
  </section>
}
