/**
 * Runtime map geometry for one Roundtable export.
 * Coordinates are computed from the JSON — never hand-placed per session.
 *
 * Token system 28 (child of 18/19/20, delusional audacity): white paper, ink wall,
 * four trunk colors with lettered seat bullets (system 20's lettered-lines precedent)
 * because eight seats cannot each keep a hue from a four-line family.
 */
export const COLORS = {
  paper: '#FFFFFF',
  ink: '#111111',
  mute: '#555555',
  rule: '#C9C9C9',
  zoneA: '#F6F6F6',
  zoneB: '#EBEBEB',
  magenta: '#E20074',
  orange: '#FF9900',
  blue: '#1F4FE0',
  green: '#00965E',
  yellow: '#FFD100',
}

export const TRUNK_HEX = {
  magenta: COLORS.magenta,
  orange: COLORS.orange,
  blue: COLORS.blue,
  green: COLORS.green,
}

/** Seat → letter bullet + trunk color. Reason is stated in token system 28. */
export const SEAT_STYLE = {
  chief: { letter: 'C', trunk: 'magenta' },
  bob: { letter: 'B', trunk: 'magenta' },
  coach: { letter: 'K', trunk: 'orange' },
  cycleforge: { letter: 'X', trunk: 'orange' },
  scribe: { letter: 'S', trunk: 'blue' },
  ifeoma: { letter: 'F', trunk: 'blue' },
  iris: { letter: 'I', trunk: 'green' },
  susan: { letter: 'U', trunk: 'green' },
}

export const DEFAULT_SEATS = [
  'bob', 'chief', 'coach', 'cycleforge', 'ifeoma', 'iris', 'scribe', 'susan',
]

export function seatStyle(seat) {
  return SEAT_STYLE[seat] || { letter: (seat || '?').slice(0, 1).toUpperCase(), trunk: 'magenta' }
}

export function seatColor(seat) {
  return TRUNK_HEX[seatStyle(seat).trunk] || COLORS.ink
}

function ideaNum(ideaId) {
  const m = String(ideaId || '').match(/I-(\d+)/)
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER
}

/** Seats actually present on the session, falling back to message/idea authors then the default eight. */
export function resolveSeats(data) {
  const listed = data?.session?.seats
  if (Array.isArray(listed) && listed.length) return listed
  const seen = []
  for (const m of data?.messages || []) {
    if (m.seat && !seen.includes(m.seat)) seen.push(m.seat)
  }
  for (const idea of data?.ideas || []) {
    if (idea.seat && !seen.includes(idea.seat)) seen.push(idea.seat)
    for (const ext of idea.extensions || []) {
      if (ext.seat && !seen.includes(ext.seat)) seen.push(ext.seat)
    }
    for (const c of idea.critiques || []) {
      if (c.seat && !seen.includes(c.seat)) seen.push(c.seat)
    }
  }
  if (seen.length) {
    return [...DEFAULT_SEATS, ...seen].filter((s, i, a) => a.indexOf(s) === i)
  }
  return DEFAULT_SEATS.slice()
}

/**
 * Layout one export. Pure: same JSON in → same geometry out.
 *
 * Zones: rounds 1–3 left to right. Each seat is a horizontal line.
 * Stations sit at (round, seat). An extension from another seat draws that
 * seat's line through the station (interchange). Critiques are hollow marks
 * beside the station. Stations with extensions reach the ink wall (short list).
 * Yellow is I-1 only.
 */
export function layoutMap(data) {
  const seats = resolveSeats(data)
  const ideas = Array.isArray(data?.ideas) ? data.ideas : []
  const messages = Array.isArray(data?.messages) ? data.messages : []

  const PAD_L = 64
  const PAD_T = 72
  const PAD_B = 28
  const ZONE_W = 190
  const ROW_H = 54
  const WALL_W = 24
  const LIST_W = 210
  const WALL_GAP = 40

  const wallX = PAD_L + 3 * ZONE_W + WALL_GAP
  const width = wallX + WALL_W + LIST_W
  const height = PAD_T + Math.max(seats.length, 1) * ROW_H + PAD_B

  const seatY = {}
  seats.forEach((seat, i) => {
    seatY[seat] = PAD_T + i * ROW_H + ROW_H / 2
  })

  const roundX = (round) => {
    const r = Math.min(3, Math.max(1, Number(round) || 1))
    return PAD_L + (r - 1) * ZONE_W + ZONE_W / 2
  }

  const bodyById = new Map(messages.map((m) => [m.id, m.body || '']))

  const stack = {}
  const stations = ideas.map((idea) => {
    const key = `${idea.seat}:${idea.round}`
    const n = stack[key] || 0
    stack[key] = n + 1
    const x = roundX(idea.round)
    const baseY = seatY[idea.seat] != null ? seatY[idea.seat] : PAD_T
    const y = baseY + n * 16
    const critiques = (idea.critiques || []).map((c, ci) => ({
      id: c.id,
      seat: c.seat,
      kind: c.kind || 'critique',
      body: bodyById.get(c.id) || '',
      x: x + 16 + (ci % 2) * 10,
      y: y - 14 - Math.floor(ci / 2) * 10,
    }))
    const extensions = (idea.extensions || []).map((x) => ({ ...x, body: bodyById.get(x.id) || '' }))
    return {
      idea_id: idea.idea_id,
      seat: idea.seat,
      round: Number(idea.round) || 1,
      body: idea.body || '',
      x,
      y,
      isYellow: ideaNum(idea.idea_id) === 1,
      critiques,
      extensions,
      reachesWall: extensions.length > 0,
    }
  })

  const lines = seats.map((seat) => {
    const y0 = seatY[seat]
    const own = stations
      .filter((s) => s.seat === seat)
      .sort((a, b) => a.x - b.x)
    const via = stations.filter(
      (s) =>
        s.seat !== seat &&
        s.extensions.some((ext) => ext.seat === seat)
    )

    const points = [{ x: PAD_L, y: y0, t: 'home' }]
    for (const st of own) points.push({ x: st.x, y: st.y, t: 'station' })
    for (const st of via) points.push({ x: st.x, y: st.y, t: 'interchange' })
    points.sort((a, b) => a.x - b.x || a.y - b.y)

    const reachesWall = own.some((s) => s.reachesWall) || via.some((s) => s.reachesWall)
    if (reachesWall) points.push({ x: wallX, y: y0, t: 'wall' })

    return {
      seat,
      letter: seatStyle(seat).letter,
      color: seatColor(seat),
      points,
      reachesWall,
    }
  })

  const shortList = stations
    .filter((s) => s.reachesWall)
    .slice()
    .sort((a, b) => ideaNum(a.idea_id) - ideaNum(b.idea_id))

  return {
    width,
    height,
    wallX,
    wallW: WALL_W,
    seats,
    seatY,
    zones: [1, 2, 3].map((round) => ({
      round,
      label: `ROUND ${round}`,
      x0: PAD_L + (round - 1) * ZONE_W,
      x1: PAD_L + round * ZONE_W,
      tint: round % 2 === 1 ? COLORS.zoneA : COLORS.zoneB,
    })),
    stations,
    lines,
    shortList,
    messages,
    messageCount: messages.length,
    stalled: ideas.length === 0,
    inRoundOne: (Number(data?.session?.round) || 0) === 1,
  }
}

/** Plain-text transcript lines, one per message. */
export function transcriptLines(data) {
  const messages = Array.isArray(data?.messages) ? data.messages : []
  return messages.map((m) => {
    const ideaRef = m.idea_id ? ` ${m.idea_id}` : ''
    const parentRef = m.parent_idea_id ? ` → ${m.parent_idea_id}` : ''
    return {
      id: m.id,
      text: `[round ${m.round}] ${m.seat} (${m.kind}${ideaRef}${parentRef}): ${m.body || ''}`,
    }
  })
}