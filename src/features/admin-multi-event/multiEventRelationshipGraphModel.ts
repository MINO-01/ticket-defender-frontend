import type { MultiEventRelationship } from './multiEventInvestigationApi'
import { signalLabel } from './multiEventSignals'

export const MULTI_EVENT_GRAPH_ACCOUNT_LIMIT = 20

const signalColors = ['#d97706', '#2563eb', '#0f766e', '#9333a8', '#be123c', '#4d7c0f', '#475569']

export type MultiEventAccountGraphNode = {
  id: string
  kind: 'account'
  label: string
  memberId: string
}

export type MultiEventRelationshipGraphNode = {
  id: string
  kind: 'relationship'
  label: string
  relationship: MultiEventRelationship
  signalType: string
  color: string
  connectedAccountCount: number
  isPartial: boolean
}

export type MultiEventGraphNode = MultiEventAccountGraphNode | MultiEventRelationshipGraphNode

export type MultiEventGraphEdge = {
  id: string
  source: string
  target: string
  memberId: string
  relationshipId: string
}

export type MultiEventRelationshipGraphModel = {
  nodes: MultiEventGraphNode[]
  edges: MultiEventGraphEdge[]
  pageRelationshipCount: number
  filteredRelationshipCount: number
  pageMemberIdCount: number
  filteredMemberIdCount: number
  displayedAccountCount: number
  omittedAccountCount: number
  partialRelationshipCount: number
}

export function accountGraphNodeId(memberId: string): string {
  return `account-${memberId}`
}

export function relationshipGraphNodeId(relationshipId: string): string {
  return `relationship-${relationshipId}`
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right))
}

function shortAccountLabels(memberIds: string[]): Map<string, string> {
  return new Map(memberIds.map((memberId) => {
    let prefixLength = Math.min(6, memberId.length)
    while (prefixLength < memberId.length && memberIds.some((other) => other !== memberId && other.slice(0, prefixLength) === memberId.slice(0, prefixLength))) {
      prefixLength += 1
    }
    const prefix = memberId.slice(0, prefixLength)
    return [memberId, `계정 ${prefix}${prefixLength < memberId.length ? '…' : ''}`]
  }))
}

function uniqueRelationships(relationships: MultiEventRelationship[]): MultiEventRelationship[] {
  const byId = new Map<string, MultiEventRelationship>()
  for (const relationship of relationships) {
    if (!byId.has(relationship.relationshipId)) byId.set(relationship.relationshipId, relationship)
  }
  return [...byId.values()].sort((left, right) => left.relationshipId.localeCompare(right.relationshipId))
}

export function buildMultiEventRelationshipGraphModel(
  relationships: MultiEventRelationship[],
  visibleSignalTypes: ReadonlySet<string> | null = null,
): MultiEventRelationshipGraphModel {
  const pageRelationships = uniqueRelationships(relationships)
  const filteredRelationships = pageRelationships.filter((relationship) => visibleSignalTypes === null || visibleSignalTypes.has(relationship.signalType))
  const pageMemberIds = uniqueSorted(pageRelationships.flatMap((relationship) => relationship.memberIds))
  const filteredMemberIds = uniqueSorted(filteredRelationships.flatMap((relationship) => relationship.memberIds))
  const displayedMemberIds = filteredMemberIds.slice(0, MULTI_EVENT_GRAPH_ACCOUNT_LIMIT)
  const displayedMemberIdSet = new Set(displayedMemberIds)
  const accountLabels = shortAccountLabels(displayedMemberIds)
  const signalTypes = [...new Set(pageRelationships.map((relationship) => relationship.signalType))].sort((left, right) => left.localeCompare(right))
  const signalColorByType = new Map(signalTypes.map((signalType, index) => [signalType, signalColors[index % signalColors.length]]))
  const relationshipCountsByType = new Map<string, number>()
  for (const relationship of filteredRelationships) {
    relationshipCountsByType.set(relationship.signalType, (relationshipCountsByType.get(relationship.signalType) ?? 0) + 1)
  }
  const relationshipOrdinalsByType = new Map<string, number>()
  const connectionsByRelationship = new Map<string, number>()
  const nodes: MultiEventGraphNode[] = displayedMemberIds.map((memberId) => ({
    id: accountGraphNodeId(memberId),
    kind: 'account',
    label: accountLabels.get(memberId) ?? '계정',
    memberId,
  }))
  const edges: MultiEventGraphEdge[] = []
  const edgeIds = new Set<string>()

  for (const relationship of filteredRelationships) {
    const ordinal = (relationshipOrdinalsByType.get(relationship.signalType) ?? 0) + 1
    relationshipOrdinalsByType.set(relationship.signalType, ordinal)
    const uniqueMemberIds = uniqueSorted(relationship.memberIds)
    const connectedMemberIds = uniqueMemberIds.filter((memberId) => displayedMemberIdSet.has(memberId))
    const connectedAccountCount = connectedMemberIds.length
    const hasIncompleteApiMembers = relationship.membersTruncated || relationship.accountCount > uniqueMemberIds.length
    const isPartial = hasIncompleteApiMembers || connectedAccountCount < relationship.accountCount
    const baseLabel = signalLabel(relationship.signalType)
    nodes.push({
      id: relationshipGraphNodeId(relationship.relationshipId),
      kind: 'relationship',
      label: (relationshipCountsByType.get(relationship.signalType) ?? 0) > 1 ? `${baseLabel} ${ordinal}` : baseLabel,
      relationship,
      signalType: relationship.signalType,
      color: signalColorByType.get(relationship.signalType) ?? signalColors[0],
      connectedAccountCount,
      isPartial,
    })
    connectionsByRelationship.set(relationship.relationshipId, connectedAccountCount)
    for (const memberId of connectedMemberIds) {
      const edgeId = `${relationship.relationshipId}-${memberId}`
      if (edgeIds.has(edgeId)) continue
      edgeIds.add(edgeId)
      edges.push({
        id: `edge-${edgeId}`,
        source: accountGraphNodeId(memberId),
        target: relationshipGraphNodeId(relationship.relationshipId),
        memberId,
        relationshipId: relationship.relationshipId,
      })
    }
  }

  const partialRelationshipCount = filteredRelationships.filter((relationship) => {
    const uniqueMemberCount = new Set(relationship.memberIds).size
    return relationship.membersTruncated || relationship.accountCount > uniqueMemberCount ||
      (connectionsByRelationship.get(relationship.relationshipId) ?? 0) < relationship.accountCount
  }).length

  return {
    nodes,
    edges,
    pageRelationshipCount: pageRelationships.length,
    filteredRelationshipCount: filteredRelationships.length,
    pageMemberIdCount: pageMemberIds.length,
    filteredMemberIdCount: filteredMemberIds.length,
    displayedAccountCount: displayedMemberIds.length,
    omittedAccountCount: Math.max(0, filteredMemberIds.length - displayedMemberIds.length),
    partialRelationshipCount,
  }
}
