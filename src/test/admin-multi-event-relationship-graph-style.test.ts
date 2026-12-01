import cytoscape from 'cytoscape'
import { describe, expect, it } from 'vitest'
import { multiEventRelationshipGraphStyles } from '../features/admin-multi-event/MultiEventRelationshipGraph'

describe('다공연 관계 그래프 강조 스타일', () => {
  it('계정 및 관계 노드 너비를 유지하고 연결선만 두껍게 한다', () => {
    const cy = cytoscape({
      headless: true,
      styleEnabled: true,
      elements: [
        { data: { id: 'account:a', kind: 'account', label: '계정 a' } },
        { data: { id: 'relationship:r', kind: 'relationship', label: '기기', color: '#e2a100' } },
        { data: { id: 'edge:a:r', source: 'account:a', target: 'relationship:r' } },
      ],
      style: multiEventRelationshipGraphStyles,
    })

    const account = cy.$id('account:a')
    const relationship = cy.$id('relationship:r')
    const edge = cy.$id('edge:a:r')

    expect(account.width()).toBe(56)
    expect(relationship.width()).toBe(184)
    expect(edge.width()).toBe(2)

    account.neighborhood().addClass('related')
    expect(account.width()).toBe(56)
    expect(relationship.width()).toBe(184)
    expect(edge.width()).toBe(4)

    cy.elements().removeClass('related')
    relationship.neighborhood().addClass('related')
    expect(account.width()).toBe(56)
    expect(relationship.width()).toBe(184)
    expect(edge.width()).toBe(4)

    cy.destroy()
  })
})
