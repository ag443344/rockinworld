import { useState, useEffect, useRef } from 'react';
import { searchTrack } from './deezer';
import { SONGS, shuffle } from './songs';

var G='#1DB954',P='#ff6b9d',Y='#ffd700',B='#6c5ce7';

function Card({children}){return <div style={{background:'rgba(255,255,255,0.06)',backdropFilter:'blur(20px)',borderRadius:20,border:'1px solid rgba(255,255,255,0.1)',padding:32,maxWidth:560,width:'100%',boxShadow:'0 20px 60px rgba(0,0,0,0.4)'}}>{children}</div>}
function Btn({children,onClick,color,disabled,style}){return <button onClick={onClick} disabled={disabled} style={{background:color||G,color:'#fff',border:'none',borderRadius:50,padding:'14px 28px',fontSize:16,fontWeight:700,cursor:disabled?'default':'pointer',opacity:disabled?0.4:1,transition:'all 0.2s',...style}}>{children}</button>}

async function api(body) {
  var r = await fetch('/api/room', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
}

export default function H2H({ onBack }) {
  var [phase, setPhase] = useState('lobby'); // lobby, waiting, playing, reveal, over
  var [name, setName] = useState('');
  var [code, setCode] = useState('');
  var [joinCode, setJoinCode] = useState('');
  var [room, setRoom] = useState(null);
  var [isHost, setIsHost] = useState(false);
  var [error, setError] = useState('');
  var [deezerTrack, setDeezerTrack] = useState(null);
  var [playing, setPlaying] = useState(false);
  var [answered, setAnswered] = useState(false);
  var [options, setOptions] = useState([]);
  var [hover, setHover] = useState(-1);
  var [chosen, setChosen] = useState(-1);
  var [localResult, setLocalResult] = useState(null);
  var [timeLeft, setTimeLeft] = useState(30);
  var [waitingForOther, setWaitingForOther] = useState(false);
  var [loading, setLoading] = useState(false);
  var audioRef = useRef(null);
  var timerRef = useRef(null);
  var pollRef = useRef(null);
  var startTimeRef = useRef(0);
  var roundsVal = 10;

  useEffect(function() {
    return function() {
      if (audioRef.current) audioRef.current.pause();
      if (timerRef.current) clearInterval(timerRef.current);
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  var startPolling = function(roomCode, playerName) {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async function() {
      try {
        var res = await api({ action: 'poll', room: roomCode, player: playerName });
        if (res.ok && res.room) {
          setRoom(res.room);
          // Status transitions
          if (res.room.status === 'playing' && phase === 'waiting') {
            setPhase('playing');
            loadSong(res.room);
          }
          if (res.room.status === 'reveal') {
            setPhase('reveal');
            setWaitingForOther(false);
          }
          if (res.room.status === 'playing' && phase === 'reveal') {
            setPhase('playing');
            setAnswered(false);
            setChosen(-1);
            setLocalResult(null);
            setWaitingForOther(false);
            loadSong(res.room);
          }
          if (res.room.status === 'over') {
            setPhase('over');
          }
        }
      } catch (e) {}
    }, 1500);
  };

  var loadSong = async function(r) {
    setLoading(true);
    setDeezerTrack(null);
    setPlaying(false);
    setAnswered(false);
    setChosen(-1);
    setLocalResult(null);
    setTimeLeft(30);
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }

    var songIdx = r.round;
    if (songIdx >= r.songs.length) return;
    var songData = r.songs[songIdx];

    // Find song from our DB
    var song = SONGS.find(function(s) { return s.title === songData.title; }) || songData;

    // Make options
    var wrong = shuffle(SONGS.filter(function(s) { return s.title !== song.title; })).slice(0, 3);
    setOptions(shuffle([
      { title: song.title, artist: song.artist, correct: true },
    ].concat(wrong.map(function(s) { return { title: s.title, artist: s.artist, correct: false }; }))));

    // Load audio
    try {
      var track = await searchTrack(song.query || (song.title + ' ' + song.artist));
      if (track && track.previewUrl) setDeezerTrack(track);
    } catch (e) {}

    setLoading(false);
    startTimeRef.current = Date.now();
  };

  var handleCreate = async function() {
    if (!name.trim()) { setError('Enter your name'); return; }
    setError('');
    // Pick songs for the game
    var gameSongs = shuffle(SONGS).slice(0, roundsVal).map(function(s) {
      return { title: s.title, artist: s.artist, year: s.year, query: s.query, hint: s.hint };
    });
    var res = await api({ action: 'create', player: name.trim(), data: { rounds: roundsVal, songs: gameSongs } });
    if (res.ok) {
      setCode(res.code);
      setIsHost(true);
      setPhase('waiting');
      startPolling(res.code, name.trim());
    } else {
      setError('Failed to create room');
    }
  };

  var handleJoin = async function() {
    if (!name.trim()) { setError('Enter your name'); return; }
    if (!joinCode.trim() || joinCode.trim().length !== 4) { setError('Enter a 4-letter room code'); return; }
    setError('');
    var res = await api({ action: 'join', room: joinCode.trim().toUpperCase(), player: name.trim() });
    if (res.ok) {
      setCode(joinCode.trim().toUpperCase());
      setRoom(res.room);
      setIsHost(false);
      setPhase('playing');
      loadSong(res.room);
      startPolling(joinCode.trim().toUpperCase(), name.trim());
    } else {
      setError(res.error || 'Failed to join');
    }
  };

  var playAudio = function() {
    if (playing || !deezerTrack || !deezerTrack.previewUrl) return;
    setPlaying(true);
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.src = deezerTrack.previewUrl;
    audioRef.current.volume = 0.6;
    audioRef.current.play().catch(function() {});
    audioRef.current.onended = function() { setPlaying(false); };

    setTimeLeft(30);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(function() {
      setTimeLeft(function(p) {
        if (p <= 1) { clearInterval(timerRef.current); return 0; }
        return p - 1;
      });
    }, 1000);
  };

  var stopAudio = function() {
    if (audioRef.current) audioRef.current.pause();
    if (timerRef.current) clearInterval(timerRef.current);
    setPlaying(false);
  };

  var handleGuess = async function(opt, i) {
    if (answered) return;
    stopAudio();
    setAnswered(true);
    setChosen(i);
    setLocalResult(opt.correct);
    setWaitingForOther(true);

    var elapsed = (Date.now() - startTimeRef.current) / 1000;
    var timeRemaining = Math.max(0, 30 - elapsed);

    await api({
      action: 'answer',
      room: code,
      player: name.trim(),
      data: { correct: opt.correct, time: timeRemaining },
    });
  };

  var handleNext = async function() {
    await api({ action: 'next', room: code, player: name.trim() });
    // Polling will handle the transition
  };

  var wrap = { minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 20 };
  var song = room && room.songs ? room.songs[room.round] : null;

  // ═══ LOBBY ═══
  if (phase === 'lobby') return (
    <div style={wrap}><Card>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div style={{ fontSize: 48 }}>{'\u2694\uFE0F'}</div>
        <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 6, background: 'linear-gradient(135deg,' + B + ',' + P + ')', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Head to Head</h1>
        <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, marginTop: 4 }}>Challenge a friend on another device</p>
      </div>

      <input value={name} onChange={function(e) { setName(e.target.value); setError(''); }}
        placeholder="Your name..."
        style={{ width: '100%', padding: '13px 16px', borderRadius: 14, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 15, outline: 'none', marginBottom: 16, boxSizing: 'border-box' }}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
        <button onClick={handleCreate} style={{
          padding: '20px 12px', borderRadius: 16, border: '2px solid ' + B,
          background: 'rgba(108,92,231,0.1)', cursor: 'pointer', textAlign: 'center',
        }}>
          <div style={{ fontSize: 28 }}>{'\u{1F3E0}'}</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#fff', marginTop: 6 }}>Create Room</div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginTop: 3 }}>Host a new game</div>
        </button>
        <div style={{ padding: '12px', borderRadius: 16, border: '2px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)' }}>
          <input value={joinCode} onChange={function(e) { setJoinCode(e.target.value.toUpperCase().slice(0, 4)); setError(''); }}
            placeholder="CODE"
            maxLength={4}
            style={{ width: '100%', padding: '10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 22, textAlign: 'center', fontWeight: 800, letterSpacing: 6, outline: 'none', boxSizing: 'border-box', fontFamily: 'monospace' }}
          />
          <Btn onClick={handleJoin} color={B} disabled={joinCode.length !== 4} style={{ width: '100%', marginTop: 10, padding: '12px 16px', fontSize: 14 }}>Join Room</Btn>
        </div>
      </div>

      {error && <p style={{ color: P, fontSize: 13, textAlign: 'center', marginBottom: 10 }}>{error}</p>}

      <div style={{ textAlign: 'center' }}>
        <button onClick={onBack} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.35)', cursor: 'pointer', fontSize: 13 }}>{'\u2190'} Back to menu</button>
      </div>
    </Card></div>
  );

  // ═══ WAITING FOR GUEST ═══
  if (phase === 'waiting') return (
    <div style={wrap}><Card>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 40, animation: 'pulse 1.5s ease infinite alternate' }}>{'\u{1F4E1}'}</div>
        <style>{'@keyframes pulse{from{transform:scale(1);opacity:0.7}to{transform:scale(1.1);opacity:1}}'}</style>
        <h2 style={{ fontSize: 20, fontWeight: 700, marginTop: 12 }}>Waiting for opponent...</h2>
        <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 13, marginTop: 6 }}>Share this code with your friend:</p>

        <div style={{ margin: '20px auto', padding: '16px 32px', background: 'rgba(108,92,231,0.15)', border: '2px solid ' + B, borderRadius: 16, display: 'inline-block' }}>
          <div style={{ fontSize: 40, fontWeight: 900, letterSpacing: 12, fontFamily: 'monospace', color: '#fff' }}>{code}</div>
        </div>

        <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 12, marginTop: 8 }}>They enter this code on their device to join</p>
        {room && room.guest && <p style={{ color: G, fontSize: 14, fontWeight: 700, marginTop: 16 }}>{'\u2713'} {room.guest} joined! Starting...</p>}
      </div>
    </Card></div>
  );

  // ═══ PLAYING ═══
  if (phase === 'playing') return (
    <div style={wrap}><Card>
      {/* Scoreboard */}
      {room && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, padding: '10px 14px', background: 'rgba(255,255,255,0.04)', borderRadius: 12 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 12, color: isHost ? G : 'rgba(255,255,255,0.5)', fontWeight: isHost ? 700 : 400 }}>{room.host}{isHost ? ' (you)' : ''}</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: Y }}>{room.hostScore}</div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)' }}>Round {room.round + 1}/{room.totalRounds}</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: 'rgba(255,255,255,0.2)' }}>VS</div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 12, color: !isHost ? G : 'rgba(255,255,255,0.5)', fontWeight: !isHost ? 700 : 400 }}>{room.guest || '...'}{!isHost ? ' (you)' : ''}</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: Y }}>{room.guestScore}</div>
        </div>
      </div>}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px 0' }}>
          <div style={{ fontSize: 32, animation: 'pulse 1s ease infinite alternate' }}>{'\u{1F3B5}'}</div>
          <p style={{ color: 'rgba(255,255,255,0.35)', marginTop: 10, fontSize: 13 }}>Loading track...</p>
          <style>{'@keyframes pulse{from{transform:scale(1)}to{transform:scale(1.15)}}'}</style>
        </div>
      ) : (<>
        {/* Player */}
        <div style={{ textAlign: 'center', marginBottom: 16 }}>
          {deezerTrack && deezerTrack.albumArt ? (
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <img src={deezerTrack.albumArt} alt="" style={{ width: 120, height: 120, borderRadius: 16, objectFit: 'cover', filter: 'blur(20px) brightness(0.4)' }} />
              {!answered && <button onClick={playing ? stopAudio : playAudio} style={{
                position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
                background: playing ? 'rgba(29,185,84,0.25)' : G,
                border: playing ? '3px solid ' + G : 'none',
                borderRadius: '50%', width: 52, height: 52, fontSize: 20, cursor: 'pointer', color: '#fff',
                boxShadow: '0 4px 20px rgba(29,185,84,0.4)',
              }}>{playing ? '\u23F8' : '\u25B6'}</button>}
            </div>
          ) : (
            !answered && <button onClick={playing ? stopAudio : playAudio} style={{
              width: 90, height: 90, borderRadius: '50%', background: playing ? 'rgba(29,185,84,0.25)' : G,
              border: playing ? '3px solid ' + G : 'none', fontSize: 30, cursor: 'pointer', color: '#fff',
              boxShadow: '0 8px 30px rgba(29,185,84,0.3)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            }}>{playing ? '\u266B' : '\u25B6'}</button>
          )}
          {playing && <div style={{ marginTop: 8, maxWidth: 160, margin: '8px auto 0' }}>
            <div style={{ height: 3, background: 'rgba(255,255,255,0.08)', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: (timeLeft / 30 * 100) + '%', background: timeLeft > 10 ? G : P, transition: 'width 1s linear' }} />
            </div>
          </div>}
        </div>

        {/* Options */}
        {!answered && <div>
          {options.map(function(opt, i) {
            return <button key={i} onClick={function() { handleGuess(opt, i); }}
              onMouseEnter={function() { setHover(i); }} onMouseLeave={function() { setHover(-1); }}
              style={{
                width: '100%', padding: '11px 15px', borderRadius: 12, display: 'block',
                border: '1.5px solid ' + (hover === i ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.1)'),
                background: hover === i ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)',
                color: '#fff', fontSize: 14, cursor: 'pointer', textAlign: 'left', marginBottom: 7,
              }}>
              <strong>{opt.title}</strong>
              <span style={{ color: 'rgba(255,255,255,0.35)', marginLeft: 8, fontSize: 12 }}>{opt.artist}</span>
            </button>;
          })}
        </div>}

        {/* After answering - waiting */}
        {answered && waitingForOther && (
          <div style={{ textAlign: 'center', padding: '20px 0' }}>
            <p style={{ fontSize: 14, color: localResult ? G : P, fontWeight: 700 }}>
              {localResult ? '\u2713 Locked in!' : '\u2717 Locked in'}
            </p>
            <div style={{ fontSize: 24, marginTop: 12, animation: 'pulse 1s ease infinite alternate' }}>{'\u23F3'}</div>
            <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 13, marginTop: 8 }}>Waiting for opponent...</p>
          </div>
        )}
      </>)}
    </Card></div>
  );

  // ═══ REVEAL ═══
  if (phase === 'reveal' && room) {
    var hA = room.hostAnswer;
    var gA = room.guestAnswer;
    var hOk = hA && hA.correct;
    var gOk = gA && gA.correct;
    var bothOk = hOk && gOk;
    var hFaster = hA && gA && hA.ts <= gA.ts;

    return (
      <div style={wrap}><Card>
        <div style={{ textAlign: 'center' }}>
          {song && <div style={{ marginBottom: 16 }}>
            {deezerTrack && deezerTrack.albumArt && <img src={deezerTrack.albumArt} alt="" style={{ width: 80, height: 80, borderRadius: 12, marginBottom: 8 }} />}
            <p style={{ fontSize: 18, fontWeight: 700 }}>{song.title}</p>
            <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)' }}>{song.artist}</p>
          </div>}

          {/* Results comparison */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
            <div style={{ padding: 14, background: hOk ? 'rgba(29,185,84,0.1)' : 'rgba(255,107,157,0.08)', borderRadius: 14, border: '1px solid ' + (hOk ? G : P) }}>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>{room.host}{isHost ? ' (you)' : ''}</p>
              <p style={{ fontSize: 20, fontWeight: 800, color: hOk ? G : P, marginTop: 4 }}>{hOk ? '\u2713' : '\u2717'}</p>
              {bothOk && hFaster && <p style={{ fontSize: 11, color: Y, marginTop: 2 }}>{'\u26A1'} Faster!</p>}
              <p style={{ fontSize: 18, fontWeight: 800, color: Y, marginTop: 6 }}>{room.hostScore}</p>
            </div>
            <div style={{ padding: 14, background: gOk ? 'rgba(29,185,84,0.1)' : 'rgba(255,107,157,0.08)', borderRadius: 14, border: '1px solid ' + (gOk ? G : P) }}>
              <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>{room.guest}{!isHost ? ' (you)' : ''}</p>
              <p style={{ fontSize: 20, fontWeight: 800, color: gOk ? G : P, marginTop: 4 }}>{gOk ? '\u2713' : '\u2717'}</p>
              {bothOk && !hFaster && <p style={{ fontSize: 11, color: Y, marginTop: 2 }}>{'\u26A1'} Faster!</p>}
              <p style={{ fontSize: 18, fontWeight: 800, color: Y, marginTop: 6 }}>{room.guestScore}</p>
            </div>
          </div>

          <Btn onClick={handleNext} color={B} style={{ width: '100%', padding: 14 }}>
            {room.round + 1 >= room.totalRounds ? 'See Final Results' : 'Next Round \u2192'}
          </Btn>
        </div>
      </Card></div>
    );
  }

  // ═══ GAME OVER ═══
  if (phase === 'over' && room) {
    var hostWins = room.hostScore > room.guestScore;
    var tie = room.hostScore === room.guestScore;
    var iWon = (isHost && hostWins) || (!isHost && !hostWins && !tie);

    return (
      <div style={wrap}><Card>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 52 }}>{tie ? '\u{1F91D}' : iWon ? '\u{1F3C6}' : '\u{1F625}'}</div>
          <h1 style={{ fontSize: 26, fontWeight: 800, marginTop: 8, color: tie ? Y : iWon ? G : P }}>
            {tie ? "It's a Tie!" : iWon ? 'You Win!' : 'You Lose!'}
          </h1>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, margin: '20px 0' }}>
            <div style={{ padding: 16, background: hostWins && !tie ? 'rgba(29,185,84,0.1)' : 'rgba(255,255,255,0.04)', borderRadius: 14, border: hostWins && !tie ? '2px solid ' + G : '2px solid rgba(255,255,255,0.1)' }}>
              <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)' }}>{room.host}{isHost ? ' (you)' : ''}</p>
              {hostWins && !tie && <p style={{ fontSize: 11, color: Y }}>{'\u{1F451}'}</p>}
              <p style={{ fontSize: 28, fontWeight: 900, color: Y, marginTop: 6 }}>{room.hostScore}</p>
            </div>
            <div style={{ padding: 16, background: !hostWins && !tie ? 'rgba(29,185,84,0.1)' : 'rgba(255,255,255,0.04)', borderRadius: 14, border: !hostWins && !tie ? '2px solid ' + G : '2px solid rgba(255,255,255,0.1)' }}>
              <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)' }}>{room.guest}{!isHost ? ' (you)' : ''}</p>
              {!hostWins && !tie && <p style={{ fontSize: 11, color: Y }}>{'\u{1F451}'}</p>}
              <p style={{ fontSize: 28, fontWeight: 900, color: Y, marginTop: 6 }}>{room.guestScore}</p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <Btn onClick={function() { setPhase('lobby'); setRoom(null); setCode(''); setJoinCode(''); if (pollRef.current) clearInterval(pollRef.current); }} color={B} style={{ flex: 1 }}>New Game</Btn>
            <Btn onClick={onBack} color="rgba(255,255,255,0.1)" style={{ flex: 1 }}>Menu</Btn>
          </div>
        </div>
      </Card></div>
    );
  }

  return null;
}
