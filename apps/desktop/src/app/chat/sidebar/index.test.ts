import { describe, expect, it } from 'vitest'

import type { SessionInfo } from '@/types/hermes'

import { workspaceGroupsFor } from './index'

function session(overrides: Partial<SessionInfo> = {}): SessionInfo {
  return {
    cwd: null,
    ended_at: null,
    id: 'id',
    input_tokens: 0,
    is_active: false,
    last_active: 0,
    message_count: 0,
    model: null,
    output_tokens: 0,
    preview: null,
    source: null,
    started_at: 0,
    title: null,
    tool_call_count: 0,
    ...overrides
  }
}

describe('workspaceGroupsFor', () => {
  it('sorts rows within a group by last activity, most recent first (#42707)', () => {
    // `old` was created later but `recent` just received a message — `recent`
    // must float to the top.
    const old = session({ id: 'old', cwd: '/work/proj', started_at: 200, last_active: 200 })
    const recent = session({ id: 'recent', cwd: '/work/proj', started_at: 100, last_active: 500 })

    const [group] = workspaceGroupsFor([old, recent], 'No workspace')

    expect(group.sessions.map(s => s.id)).toEqual(['recent', 'old'])
  })

  it('falls back to started_at when last_active is unset', () => {
    const a = session({ id: 'a', cwd: '/work/proj', started_at: 100, last_active: 0 })
    const b = session({ id: 'b', cwd: '/work/proj', started_at: 300, last_active: 0 })

    const [group] = workspaceGroupsFor([a, b], 'No workspace')

    expect(group.sessions.map(s => s.id)).toEqual(['b', 'a'])
  })

  // Characterization test (temporary): documents the input setup the sort
  // tests rely on — the grouped view currently keys groups on raw cwd. This
  // pins CURRENT behavior, not desired behavior; the cwd-scatter problem is a
  // separate UX change tracked as a follow-up, and this case should be removed
  // when cwd grouping is replaced. It does not validate the reported issue.
  it('keys workspace groups on raw cwd (characterization, remove when grouping changes)', () => {
    const groups = workspaceGroupsFor(
      [
        session({ id: 'p1', cwd: '/work/proj' }),
        session({ id: 'o1', cwd: '/work/other' }),
        session({ id: 'p2', cwd: '/work/proj' })
      ],
      'No workspace'
    )

    const byId = new Map(groups.map(g => [g.id, g.sessions.map(s => s.id).sort()]))
    expect(byId.get('/work/proj')).toEqual(['p1', 'p2'])
    expect(byId.get('/work/other')).toEqual(['o1'])
  })

  it('buckets sessions without a cwd under the no-workspace group', () => {
    const groups = workspaceGroupsFor([session({ id: 's', cwd: null })], 'No workspace')
    expect(groups).toHaveLength(1)
    expect(groups[0].id).toBe('__no_workspace__')
    expect(groups[0].label).toBe('No workspace')
  })

  it('treats a whitespace-only cwd as no workspace', () => {
    const groups = workspaceGroupsFor([session({ id: 'w', cwd: '   ' })], 'No workspace')
    expect(groups).toHaveLength(1)
    expect(groups[0].id).toBe('__no_workspace__')
  })

  it('keeps input order for sessions with equal activity (stable sort)', () => {
    const a = session({ id: 'first', cwd: '/p', last_active: 500 })
    const b = session({ id: 'second', cwd: '/p', last_active: 500 })

    const [group] = workspaceGroupsFor([a, b], 'No workspace')

    expect(group.sessions.map(s => s.id)).toEqual(['first', 'second'])
  })

  it('sorts rows independently within each group', () => {
    const groups = workspaceGroupsFor(
      [
        session({ id: 'a-old', cwd: '/a', last_active: 100 }),
        session({ id: 'b-new', cwd: '/b', last_active: 900 }),
        session({ id: 'a-new', cwd: '/a', last_active: 800 }),
        session({ id: 'b-old', cwd: '/b', last_active: 200 })
      ],
      'No workspace'
    )

    const byId = new Map(groups.map(g => [g.id, g.sessions.map(s => s.id)]))
    expect(byId.get('/a')).toEqual(['a-new', 'a-old'])
    expect(byId.get('/b')).toEqual(['b-new', 'b-old'])
  })

  // preserveSessionOrder is currently exercised only here (no production caller
  // passes it yet — it's a retained opt-out for callers that supply a
  // pre-ordered list). Pins the bypass so the option can't silently regress.
  it('preserves input order when preserveSessionOrder is set', () => {
    const a = session({ id: 'a', cwd: '/work/proj', last_active: 100 })
    const b = session({ id: 'b', cwd: '/work/proj', last_active: 999 })

    const [group] = workspaceGroupsFor([a, b], 'No workspace', { preserveSessionOrder: true })

    expect(group.sessions.map(s => s.id)).toEqual(['a', 'b'])
  })
})
