import { useCallback, useEffect, useMemo, useState } from 'react'
import fixtureSession from './fixtures/session-full.json'
import {
  COLORS,
  layoutMap,
  resolveSeats,
  seatColor,
  seatStyle,
  transcriptLines,
} from './layout.js'
import './RoundtableTab.css'

const LIST_URL = '/api/roundtable/'

function parseIdFromName(name) {
  const m = String(name).match(/(\d+)\.json$/)
  return m ? Number(m[1]) : null
}

/** nginx autoindex_format json, plus a tolerant fallback for a bare list of names. */
export function parseSessionIndex(payload) {
  if (!payload) return []
  const rows = Array.isArray(payload) ? payload : payload.sessions || payload.items || []
  const out = []
  for (const row of rows) {
    if (typeof row === 'string') {
      const id = parseIdFromName(row)
      if (id != null) out.push({ id, filename: row })
      continue
    }
    const name = row.name || row.filename || row.file || ''
    const id = row.id != null ? Number(row.id) : parseIdFromName(name)
    if (id == null) continue
    out.push({
      id,
      filename: name || `${id}.json`,
      mtime: row.mtime || row.modified_at || null,
      size: row.size != null ? Number(row.size) : null,
    })
  }
  return out.sort((a, b) => b.id - a.id)
}

export async function fetchSessionList(fetchImpl = fetch) {
  const res = await fetchImpl(LIST_URL, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`session list HTTP ${res.status}`)
  return parseSessionIndex(await res.json())
}

export async function fetchSession(id, fetchImpl = fetch) {
  const res = await fetchImpl(`${LIST_URL}${id}.json`, {
    signal: AbortSignal.timeout(5000),
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`session ${id} HTTP ${res.status}`)
  return res.json()
}

function StationDetail({ station, onClose }) {
  if (!station) return null
  return (
    <aside className="rt-detail" aria-label="Idea detail">
      <div className="rt-detail-head">
        <div className="rt-detail-id">
          <span className="rt-detail-idea">{station.idea_id}</span>
          <span className="rt-detail-seat" style={{ color: seatColor(station.seat) }}>
            {seatStyle(station.seat).letter} {station.seat}
          </span>
          <span className="rt-detail-round">round {station.round}</span>
        </div>
        <button type="button" className="rt-detail-close" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="rt-detail-body">{station.body}</p>
      <div className="rt-detail-block">
        <div className="rt-block-label">Critiques</div>
        {station.critiques.length === 0 ? (
          <div className="rt-block-empty">None</div>
        ) : (
          <ul>
            {station.critiques.map((c) => (
              <li key={c.id}>
                <strong>{c.seat}</strong> — hollow mark beside this station
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="rt-detail-block">
        <div className="rt-block-label">Extensions</div>
        {station.extensions.length === 0 ? (
          <div className="rt-block-empty">None</div>
        ) : (
          <ul>
            {station.extensions.map((x) => (
              <li key={x.id}>
                <strong>{x.seat}</strong> — {x.seat}’s line runs through this station
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  )
}

function MapSvg({ model, selectedId, onSelect }) {
  return (
    <svg
      className="rt-map-svg"
      viewBox={`0 0 ${model.width} ${model.height}`}
      width={model.width}
      height={model.height}
      role="img"
      aria-label="Roundtable session transit map"
    >
      {model.zones.map((z) => (
        <g key={z.round}>
          <rect x={z.x0} y={28} width={z.x1 - z.x0} height={model.height - 40} fill={z.tint} />
          <text x={z.x0 + 12} y={52} className="rt-zone-label">
            {z.label}
          </text>
          <line x1={z.x0} y1={60} x2={z.x0} y2={model.height - 16} stroke={COLORS.rule} strokeWidth="1" />
        </g>
      ))}

      {model.lines.map((line) => (
        <polyline
          key={line.seat}
          className="rt-line"
          points={line.points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={line.color}
          strokeWidth="8"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}

      {model.stations.map((st) => {
        const selected = selectedId === st.idea_id
        const fill = st.isYellow ? COLORS.yellow : COLORS.paper
        return (
          <g
            key={st.idea_id}
            className={`rt-station${selected ? ' selected' : ''}${st.reachesWall ? ' reaches-wall' : ''}`}
            onClick={() => onSelect(selected ? null : st)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(selected ? null : st)
              }
            }}
            tabIndex={0}
            role="button"
            aria-label={`Idea ${st.idea_id} from ${st.seat}, round ${st.round}`}
          >
            <circle cx={st.x} cy={st.y} r={selected ? 9 : 7} fill={fill} stroke={COLORS.ink} strokeWidth="2.5" />
            <text x={st.x} y={st.y + 22} className="rt-station-label">
              {st.idea_id}
            </text>
            {st.critiques.map((c) => (
              <circle
                key={c.id}
                cx={c.x}
                cy={c.y}
                r="5"
                fill="none"
                stroke={COLORS.ink}
                strokeWidth="2"
                className="rt-critique"
              />
            ))}
          </g>
        )
      })}

      {/* Ink wall: room edge, ideas that were built on run into it */}
      <rect
        x={model.wallX}
        y={28}
        width={model.wallW}
        height={model.height - 44}
        fill={COLORS.ink}
        className="rt-wall"
      />
      <text
        className="rt-wall-words"
        x={model.wallX + model.wallW / 2}
        y={model.height / 2}
        transform={`rotate(-90 ${model.wallX + model.wallW / 2} ${model.height / 2})`}
      >
        IDEAS CROSS / ACTIONS WAIT FOR PIERRE
      </text>

      <g className="rt-shortlist">
        <text x={model.wallX + model.wallW + 18} y={52} className="rt-zone-label">
          CHIEF’S SHORT LIST
        </text>
        {model.shortList.length === 0 ? (
          <text x={model.wallX + model.wallW + 18} y={80} className="rt-short-empty">
            none this session
          </text>
        ) : (
          model.shortList.map((st, i) => (
            <text
              key={st.idea_id}
              x={model.wallX + model.wallW + 18}
              y={80 + i * 22}
              className="rt-short-item"
              onClick={() => onSelect(st)}
            >
              {st.idea_id} · {st.seat}
            </text>
          ))
        )}
      </g>
    </svg>
  )
}

function SessionPicker({ sessions, loading, selectedId, onSelect, error, usingFixture }) {
  return (
    <section className="rt-picker" aria-label="Sessions">
      <div className="rt-picker-head">
        <h2 className="rt-picker-title">Sessions</h2>
        <span className="rt-picker-note">
          {usingFixture ? 'fixture · export JSON only' : 'newest first'}
        </span>
      </div>
      {loading && <div className="rt-picker-empty">Loading sessions…</div>}
      {error && <div className="rt-picker-empty rt-picker-error">{error}</div>}
      {!loading && !error && sessions.length === 0 && (
        <div className="rt-picker-empty">No roundtable exports yet</div>
      )}
      <ul className="rt-picker-list">
        {sessions.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              className={`rt-picker-item${selectedId === s.id ? ' selected' : ''}`}
              onClick={() => onSelect(s.id)}
            >
              <span className="rt-picker-id">#{s.id}</span>
              <span className="rt-picker-q">{s.question}</span>
              <span className="rt-picker-meta">
                {s.status} · round {s.round ?? '—'}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function RoundtableTab() {
  const [sessions, setSessions] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState(null)
  const [usingFixture, setUsingFixture] = useState(false)
  const [selectedSessionId, setSelectedSessionId] = useState(null)
  const [data, setData] = useState(null)
  const [sessionError, setSessionError] = useState(null)
  const [selected, setSelected] = useState(null)

  const loadList = useCallback(async () => {
    setListLoading(true)
    setListError(null)
    try {
      const list = await fetchSessionList()
      if (!list.length) throw new Error('empty export directory')
      const rows = await Promise.all(
        list.slice(0, 30).map(async (row) => {
          try {
            const sess = await fetchSession(row.id)
            return {
              id: row.id,
              question: sess.session?.question || `Session ${row.id}`,
              status: sess.session?.status || 'unknown',
              round: sess.session?.round,
              data: sess,
            }
          } catch {
            return null
          }
        })
      )
      const ok = rows.filter(Boolean)
      if (!ok.length) throw new Error('no readable export JSON')
      setSessions(ok)
      setUsingFixture(false)
      setSelectedSessionId(ok[0].id)
      setData(ok[0].data)
    } catch {
      // Local / test path: the fixture is a real export JSON, rendered from that file alone.
      setUsingFixture(true)
      setSessions([
        {
          id: fixtureSession.session.id,
          question: fixtureSession.session.question,
          status: fixtureSession.session.status,
          round: fixtureSession.session.round,
          data: fixtureSession,
        },
      ])
      setSelectedSessionId(fixtureSession.session.id)
      setData(fixtureSession)
      setListError(null)
    } finally {
      setListLoading(false)
    }
  }, [])

  useEffect(() => {
    loadList()
  }, [loadList])

  const onPick = useCallback((id) => {
    setSelected(null)
    setSelectedSessionId(id)
    setData((prev) => {
      const found = sessions.find((s) => s.id === id)
      return found?.data || prev
    })
    if (usingFixture && id === fixtureSession.session.id) {
      setData(fixtureSession)
    }
  }, [sessions, usingFixture])

  const model = useMemo(() => (data ? layoutMap(data) : null), [data])
  const transcript = useMemo(() => (data ? transcriptLines(data) : []), [data])
  const seats = useMemo(() => (data ? resolveSeats(data) : []), [data])

  return (
    <div className="roundtable">
      <header className="rt-masthead">
        <h1 className="rt-title">Roundtable</h1>
        <p className="rt-thesis">
          One session as a transit map. Three rounds are the zones. Each seat is a line.
          Each idea is a station. Extensions make interchanges. Critiques ring the stop hollow.
        </p>
      </header>

      <div className="rt-layout">
        <SessionPicker
          sessions={sessions}
          loading={listLoading}
          error={listError}
          selectedId={selectedSessionId}
          onSelect={onPick}
          usingFixture={usingFixture}
        />

        <div className="rt-main">
          {sessionError && <div className="rt-banner">{sessionError}</div>}
          {model ? (
            <>
              <div className="rt-map-scroll">
                <MapSvg model={model} selectedId={selected?.idea_id} onSelect={setSelected} />
              </div>

              {model.stalled && (
                <p className="rt-banner">
                  No ideas yet — the room is still opening. The map holds the seat lines so
                  stations can land without a redraw.
                </p>
              )}

              {model.inRoundOne && (
                <p className="rt-banner">
                  Round 1 is the private-idea round. Critiques and cross-seat extensions
                  appear once the chair advances the session.
                </p>
              )}

              <StationDetail station={selected} onClose={() => setSelected(null)} />

              <div className="rt-key">
                {seats.map((seat) => (
                  <span key={seat} className="rt-key-item">
                    <span
                      className="rt-key-swatch"
                      style={{ background: seatColor(seat) }}
                    />
                    <span className="rt-key-letter">{seatStyle(seat).letter}</span>
                    {seat}
                  </span>
                ))}
                <span className="rt-key-item">
                  <span className="rt-key-hollow" />
                  critique
                </span>
                <span className="rt-key-item">
                  <span className="rt-key-yellow" />
                  I-1 (once)
                </span>
              </div>

              <section className="rt-transcript" aria-label="Transcript">
                <h2 className="rt-section-label">Transcript</h2>
                {transcript.length === 0 ? (
                  <p className="rt-block-empty">No messages yet.</p>
                ) : (
                  <ol className="rt-transcript-list">
                    {transcript.map((line) => (
                      <li key={line.id}>{line.text}</li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          ) : (
            !sessionError && <div className="rt-picker-empty">Loading session…</div>
          )}
        </div>
      </div>
    </div>
  )
}