// Simple room state API using Vercel KV-like in-memory store
// Since we don't have a real DB, we'll use a JSON file approach via /tmp
// Rooms auto-expire after 1 hour

import { readFileSync, writeFileSync, existsSync } from 'fs';

const ROOMS_FILE = '/tmp/rr_rooms.json';

function getRooms() {
  try {
    if (existsSync(ROOMS_FILE)) {
      const data = JSON.parse(readFileSync(ROOMS_FILE, 'utf8'));
      // Clean expired rooms (1 hour)
      const now = Date.now();
      const cleaned = {};
      for (const [k, v] of Object.entries(data)) {
        if (now - v.created < 3600000) cleaned[k] = v;
      }
      return cleaned;
    }
  } catch (e) {}
  return {};
}

function saveRooms(rooms) {
  writeFileSync(ROOMS_FILE, JSON.stringify(rooms));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { action, room, player, data } = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || req.query);
  const rooms = getRooms();

  // CREATE room
  if (action === 'create') {
    const code = Math.random().toString(36).substring(2, 6).toUpperCase();
    rooms[code] = {
      created: Date.now(),
      host: player || 'Host',
      guest: null,
      hostScore: 0,
      guestScore: 0,
      hostStreak: 0,
      guestStreak: 0,
      round: 0,
      totalRounds: data?.rounds || 10,
      songs: data?.songs || [],
      diff: data?.diff || 'medium',
      hostAnswer: null,
      guestAnswer: null,
      hostReady: false,
      guestReady: false,
      status: 'waiting', // waiting, playing, reveal, over
    };
    saveRooms(rooms);
    return res.json({ ok: true, code });
  }

  // JOIN room
  if (action === 'join') {
    if (!rooms[room]) return res.json({ ok: false, error: 'Room not found' });
    if (rooms[room].guest && rooms[room].guest !== player) return res.json({ ok: false, error: 'Room full' });
    rooms[room].guest = player || 'Guest';
    rooms[room].status = 'playing';
    saveRooms(rooms);
    return res.json({ ok: true, room: rooms[room] });
  }

  // GET room state (polling)
  if (action === 'poll') {
    if (!rooms[room]) return res.json({ ok: false, error: 'Room not found' });
    return res.json({ ok: true, room: rooms[room] });
  }

  // ANSWER
  if (action === 'answer') {
    if (!rooms[room]) return res.json({ ok: false, error: 'Room not found' });
    const r = rooms[room];
    const isHost = player === r.host;
    if (isHost) {
      r.hostAnswer = { correct: data.correct, time: data.time, ts: Date.now() };
    } else {
      r.guestAnswer = { correct: data.correct, time: data.time, ts: Date.now() };
    }

    // Both answered? Calculate scores
    if (r.hostAnswer && r.guestAnswer) {
      const hOk = r.hostAnswer.correct;
      const gOk = r.guestAnswer.correct;
      const hFaster = r.hostAnswer.ts <= r.guestAnswer.ts;

      // Base points + time bonus + speed bonus if both correct
      if (hOk) {
        const bonus = hFaster && gOk ? 150 : 0;
        r.hostScore += 300 + Math.floor(r.hostAnswer.time * 10) + bonus;
        r.hostStreak++;
      } else { r.hostStreak = 0; }

      if (gOk) {
        const bonus = !hFaster && hOk ? 150 : 0;
        r.guestScore += 300 + Math.floor(r.guestAnswer.time * 10) + bonus;
        r.guestStreak++;
      } else { r.guestStreak = 0; }

      r.status = 'reveal';
    }
    saveRooms(rooms);
    return res.json({ ok: true, room: r });
  }

  // NEXT round
  if (action === 'next') {
    if (!rooms[room]) return res.json({ ok: false, error: 'Room not found' });
    const r = rooms[room];
    const isHost = player === r.host;
    if (isHost) r.hostReady = true; else r.guestReady = true;

    if (r.hostReady && r.guestReady) {
      r.round++;
      r.hostAnswer = null;
      r.guestAnswer = null;
      r.hostReady = false;
      r.guestReady = false;
      if (r.round >= r.totalRounds) {
        r.status = 'over';
      } else {
        r.status = 'playing';
      }
    }
    saveRooms(rooms);
    return res.json({ ok: true, room: r });
  }

  return res.status(400).json({ error: 'Unknown action' });
}
