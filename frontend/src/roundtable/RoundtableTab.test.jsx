import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import RoundtableTab, { parseSessionIndex, fetchSessionList } from './RoundtableTab.jsx'
import { layoutMap, transcriptLines, resolveSeats } from './layout.js'
import fixtureSession from './fixtures/session-full.json'

function jsonResp(body, status = 200) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}

function emptySession(id = 2) {
  return {
    session: {
      id,
      question: 'What should the empty room measure first?',
      status: 'running',
      seats: ['bob', 'chief', 'iris'],
      round: 1,
    },
    messages: [],
    ideas: [],
  }
}

describe('layoutMap', () => {
  it('places stations at (round, seat) without hand-placed coordinates', () => {
    const model = layoutMap(fixtureSession)
    const i1 = model.stations.find((s) => s.idea_id === 'I-1')
    const i4 = model.stations.find((s) => s.idea_id === 'I-4')
    expect(i1.x).toBeLessThan(i4.x)
    expect(i1.seat).toBe('chief')
    expect(i1.isYellow).toBe(true)
    expect(i4.isYellow).toBe(false)
    // I-1 has extensions → reaches the wall (short list)
    expect(i1.reachesWall).toBe(true)
    expect(i4.reachesWall).toBe(false)
    expect(model.shortList.map((s) => s.idea_id)).toEqual(['I-1', 'I-3'])
    // yellow appears once
    expect(model.stations.filter((s) => s.isYellow)).toHaveLength(1)
  })

  it('draws extension seats through the parent station (interchange)', () => {
    const model = layoutMap(fixtureSession)
    const coachLine = model.lines.find((l) => l.seat === 'coach')
    const i1 = model.stations.find((s) => s.idea_id === 'I-1')
    expect(coachLine.points.some((p) => p.t === 'interchange' && p.x === i1.x && p.y === i1.y)).toBe(true)
  })

  it('renders a zero-idea session without throwing', () => {
    const model = layoutMap({ session: { id: 2, status: 'running', round: 2 }, messages: [], ideas: [] })
    expect(model.stations).toHaveLength(0)
    expect(model.lines.length).toBeGreaterThan(0)
    expect(model.shortList).toHaveLength(0)
    expect(model.stalled).toBe(true)
  })

  it('flag a still-in-round-1 session', () => {
    const model = layoutMap(emptySession())
    expect(model.inRoundOne).toBe(true)
    expect(model.stations).toHaveLength(0)
    expect(() => transcriptLines(emptySession())).not.toThrow()
    expect(resolveSeats(emptySession())).toEqual(['bob', 'chief', 'iris'])
  })
})

describe('parseSessionIndex', () => {
  it('sorts nginx autoindex rows newest id first', () => {
    const rows = parseSessionIndex([
      { name: '42.json', type: 'file', size: 10 },
      { name: '7.json', type: 'file', size: 10 },
    ])
    expect(rows.map((r) => r.id)).toEqual([42, 7])
    expect(rows[0].filename).toBe('42.json')
  })

  it('accepts a bare list of filenames', () => {
    expect(parseSessionIndex(['9.json', 'nope.txt']).map((r) => r.id)).toEqual([9])
  })
})

describe('RoundtableTab', () => {
  let fetchMock

  beforeEach(() => {
    fetchMock = vi.fn()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  function stubFetch(handler) {
    fetchMock.mockImplementation(handler)
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('renders the fixture session map, station detail, and transcript', async () => {
    stubFetch(async () => {
      throw new Error('offline')
    })

    const user = userEvent.setup()
    render(<RoundtableTab />)

    await waitFor(() => {
      expect(screen.getByText(/synthetic fixture/i)).toBeTruthy()
    })

    expect(screen.getByRole('img', { name: /transit map/i })).toBeTruthy()
    expect(screen.getAllByText('I-1').length).toBeGreaterThan(0)
    expect(screen.getByText(/IDEAS CROSS/i)).toBeTruthy()

    // transcript follows the map
    expect(screen.getByRole('heading', { name: 'Transcript' })).toBeTruthy()
    expect(screen.getByText(/Publish a quarterly carton budget/i)).toBeTruthy()

    // selecting a station shows idea text, seat, critiques and extensions
    const station = screen.getByRole('button', { name: /Idea I-1/i })
    await user.click(station)
    await waitFor(() => {
      expect(screen.getByRole('complementary', { name: 'Idea detail' })).toBeTruthy()
    })
    const detail = screen.getByRole('complementary', { name: 'Idea detail' })
    expect(within(detail).getByText(/Publish a quarterly carton budget/i)).toBeTruthy()
    expect(within(detail).getByText(/chief/i)).toBeTruthy()
    expect(within(detail).getByText('Critiques')).toBeTruthy()
    expect(within(detail).getByText('Extensions')).toBeTruthy()
    expect(within(detail).getByText(/Name who publishes the number/i)).toBeTruthy()
    expect(within(detail).getByText(/weekly desk card/i)).toBeTruthy()
  })

  it('shows the failure, never the sample session, in production', async () => {
    vi.stubEnv('DEV', false)
    stubFetch(async () => jsonResp({}, 401))
    render(<RoundtableTab />)
    await waitFor(() => {
      expect(screen.getByText(/Could not load sessions: session list HTTP 401/)).toBeTruthy()
    })
    expect(screen.queryByText(/synthetic fixture/i)).toBeNull()
    expect(screen.queryByText(/Loading session/i)).toBeNull()
  })

  it('says so when there are no exports yet', async () => {
    stubFetch(async () => jsonResp([]))
    render(<RoundtableTab />)
    await waitFor(() => {
      expect(screen.getByText(/No roundtable exports yet/i)).toBeTruthy()
    })
    expect(screen.queryByText(/synthetic fixture/i)).toBeNull()
  })

  it('renders a zero-idea session without errors', async () => {
    const empty = emptySession(11)
    stubFetch(async (url) => {
      if (url === '/api/roundtable/' || url.endsWith('/api/roundtable/')) {
        return jsonResp([{ name: '11.json', type: 'file' }])
      }
      return jsonResp(empty)
    })

    render(<RoundtableTab />)
    await waitFor(() => {
      expect(screen.getByText(/What should the empty room measure first/i)).toBeTruthy()
    })
    expect(screen.getByText(/No ideas yet/i)).toBeTruthy()
    expect(screen.getByText(/No messages yet/i)).toBeTruthy()
  })

  it('renders a session still in round 1 without errors', async () => {
    const r1 = {
      session: {
        id: 12,
        question: 'Early private ideas only',
        status: 'running',
        seats: ['bob', 'chief'],
        round: 1,
      },
      messages: [
        {
          id: 1,
          session_id: 12,
          round: 1,
          seat: 'bob',
          kind: 'idea',
          idea_id: 'I-1',
          body: 'A private idea waiting for the chair.',
          created_at: '2026-12-02T09:00:00Z',
        },
      ],
      ideas: [
        {
          idea_id: 'I-1',
          seat: 'bob',
          round: 1,
          body: 'A private idea waiting for the chair.',
          critiques: [],
          extensions: [],
        },
      ],
    }
    stubFetch(async (url) => {
      if (String(url).endsWith('/api/roundtable/')) {
        return jsonResp([{ name: '12.json', type: 'file' }])
      }
      return jsonResp(r1)
    })

    render(<RoundtableTab />)
    await waitFor(() => {
      expect(screen.getByText(/Early private ideas only/i)).toBeTruthy()
    })
    expect(screen.getByText(/private-idea round/i)).toBeTruthy()
    expect(screen.getAllByText(/A private idea waiting for the chair/i).length).toBeGreaterThan(0)
  })

  it('lists extra sessions newest first in the picker', async () => {
    stubFetch(async (url) => {
      const u = String(url)
      if (u.endsWith('/api/roundtable/')) {
        return jsonResp([
          { name: '3.json', type: 'file' },
          { name: '9.json', type: 'file' },
        ])
      }
      if (u.endsWith('9.json')) {
        return jsonResp({
          session: { id: 9, question: 'Newer question', status: 'done', round: 3 },
          messages: [],
          ideas: [],
        })
      }
      return jsonResp({
        session: { id: 3, question: 'Older question', status: 'done', round: 2 },
        messages: [],
        ideas: [],
      })
    })

    render(<RoundtableTab />)
    await waitFor(() => {
      expect(screen.getByText('Newer question')).toBeTruthy()
    })
    const picker = screen.getByRole('region', { name: 'Sessions' })
    const buttons = within(picker).getAllByRole('button')
    expect(buttons[0].textContent).toContain('Newer question')
    expect(buttons[1].textContent).toContain('Older question')
  })
})

describe('fetchSessionList', () => {
  it('reads the export directory listing (same shape as job heartbeats)', async () => {
    const impl = vi.fn(async () => jsonResp([{ name: '5.json', type: 'file', mtime: 'x' }]))
    const rows = await fetchSessionList(impl)
    expect(rows).toEqual([{ id: 5, filename: '5.json', mtime: 'x', size: null }])
    expect(impl.mock.calls[0][0]).toBe('/api/roundtable/')
  })
})