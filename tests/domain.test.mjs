import test from 'node:test'
import assert from 'node:assert/strict'
import {
  change,
  createEmptyState,
  ensureAdmins,
  visibleState,
} from '../shared/domain.mjs'

test('admin bootstrap, project creation, invites, blind responses, research notes, and approval', () => {
  const state = createEmptyState()
  assert.equal(ensureAdmins(state, 'Luke Kenney <luke@kelp.agency>, stefen@kelp.agency'), true)
  assert.equal(state.people.length, 2)
  const luke = state.people.find((p) => p.email === 'luke@kelp.agency')
  assert.equal(luke.name, 'Luke Kenney')
  assert.equal(luke.role, 'Kelp')

  // Create two separate client projects to verify strict tenant isolation
  change(state, luke.id, { op: 'create', key: 'proj-a', name: 'Acme Bakery', logoKind: 'new', logos: [] })
  change(state, luke.id, { op: 'create', key: 'proj-b', name: 'Secret Client', logoKind: 'one', logos: [] })

  // Invite a Stakeholder and Decision Maker to Acme Bakery
  change(state, luke.id, {
    op: 'invite',
    p: 'proj-a',
    key: 'u-stake',
    name: 'Sam Stakeholder',
    email: 'sam@acme.com',
    role: 'Stakeholder',
  })
  change(state, luke.id, {
    op: 'invite',
    p: 'proj-a',
    key: 'u-dm',
    name: 'Dana Decision',
    email: 'dana@acme.com',
    role: 'Decision Maker',
  })

  // Only one Decision Maker per project
  assert.throws(
    () =>
      change(state, luke.id, {
        op: 'invite',
        p: 'proj-a',
        key: 'u-dm2',
        name: 'Other DM',
        email: 'other@acme.com',
        role: 'Decision Maker',
      }),
    /decision maker is already assigned/i
  )

  // Kelp adds an editable research note to exercise 0
  change(state, luke.id, {
    op: 'research',
    p: 'proj-a',
    i: 0,
    note: 'Confirm wholesale expansion plans.',
    links: [{ label: 'Acme Home', url: 'https://acme.example.com' }],
  })
  assert.equal(state.projects[0].research[0].note, 'Confirm wholesale expansion plans.')

  // Luke shares a recommendation on exercise 0 (hidden until Sam responds unless guide is on)
  change(state, luke.id, {
    op: 'save',
    p: 'proj-a',
    i: 0,
    v: ['Acme Bakery makes sourdough.', 'Expanding to cafes.', 'Warm neighborhood bakery.'],
  })

  // Sam shouldn't see Secret Client or Luke's unguided response yet
  let samView = visibleState(state, 'sam@acme.com')
  assert.equal(samView.projects.length, 1)
  assert.equal(samView.projects[0].id, 'proj-a')
  assert.equal(Object.keys(samView.projects[0].entries[0]).length, 0)
  assert.equal(samView.projects[0].research[0].note, 'Confirm wholesale expansion plans.')

  // Luke toggles early visibility ("Show my suggestion before others respond")
  change(state, luke.id, { op: 'guide', p: 'proj-a', i: 0, on: true })
  samView = visibleState(state, 'sam@acme.com')
  assert.ok(samView.projects[0].entries[0][luke.id])

  // Sam submits their own answer
  change(state, 'u-stake', {
    op: 'save',
    p: 'proj-a',
    i: 0,
    v: ['Acme makes fresh bread daily.', 'Wholesale launch.', 'Best bread in town.'],
  })

  // Dana shares and approves exercise 0
  change(state, 'u-dm', {
    op: 'save',
    p: 'proj-a',
    i: 0,
    v: ['Acme Bakery.', 'Wholesale growth.', 'Trusted local baker.'],
  })
  change(state, 'u-dm', {
    op: 'approve',
    p: 'proj-a',
    i: 0,
    v: ['Acme Bakery makes fresh sourdough.', 'Wholesale expansion.', 'Trusted neighborhood baker.'],
  })
  assert.ok(state.projects[0].final[0])

  // Further saves on approved step are blocked until Decision Maker reopens
  assert.throws(
    () =>
      change(state, 'u-stake', {
        op: 'save',
        p: 'proj-a',
        i: 0,
        v: ['Late edit', 'x', 'y'],
      }),
    /Already approved/i
  )

  // Kelp-only Identity checklist is hidden from non-Kelp users
  change(state, luke.id, {
    op: 'production',
    p: 'proj-a',
    v: ['All vector files ready', true, true, false, false, false, false, false, false],
  })
  const lukeView = visibleState(state, 'luke@kelp.agency', 'proj-a')
  assert.ok(lukeView.projects[0].production)
  samView = visibleState(state, 'sam@acme.com', 'proj-a')
  assert.equal(samView.projects[0].production, undefined)
})
