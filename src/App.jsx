import { useState, useEffect, useRef } from 'react';
import { searchTrack } from './deezer';
import { SONGS, shuffle } from './songs';
import H2H from './H2H';

var G='#1DB954',P='#ff6b9d',Y='#ffd700';

var DIFF = {
  easy:   {choices:2,timer:45,hintCost:0,label:'Easy',desc:'2 choices, 45s',icon:'\u{1F60E}',mult:0.5},
  medium: {choices:4,timer:30,hintCost:100,label:'Medium',desc:'4 choices, 30s',icon:'\u{1F3B8}',mult:1.0},
  hard:   {choices:6,timer:15,hintCost:999,label:'Hard',desc:'6 choices, 15s, no hints',icon:'\u{1F525}',mult:2.0},
};

function Card({children,style}){return <div style={{background:'rgba(255,255,255,0.06)',backdropFilter:'blur(20px)',borderRadius:20,border:'1px solid rgba(255,255,255,0.1)',padding:32,maxWidth:560,width:'100%',boxShadow:'0 20px 60px rgba(0,0,0,0.4)',...style}}>{children}</div>}
function Btn({children,onClick,color,disabled,style}){return <button onClick={onClick} disabled={disabled} style={{background:color||G,color:'#fff',border:'none',borderRadius:50,padding:'14px 28px',fontSize:16,fontWeight:700,cursor:disabled?'default':'pointer',opacity:disabled?0.4:1,transition:'all 0.2s',...style}}>{children}</button>}

function getLeaderboard(){try{return JSON.parse(localStorage.getItem('rr_lb')||'[]')}catch(e){return[]}}
function saveToLB(name,score,diff,rounds){var lb=getLeaderboard();lb.push({name:name,score:score,diff:diff,rounds:rounds,date:new Date().toLocaleDateString()});lb.sort(function(a,b){return b.score-a.score});localStorage.setItem('rr_lb',JSON.stringify(lb.slice(0,20)))}

// Fuzzy matching for type mode
function normalize(s){return s.toLowerCase().replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ').trim()}
function checkTypedAnswer(typed,correct){
  var t=normalize(typed), c=normalize(correct);
  if(!t) return false;
  // Exact match
  if(t===c) return true;
  // Contains full title
  if(c.includes(t) && t.length > c.length*0.5) return true;
  // Levenshtein distance for close matches
  var d=levenshtein(t,c);
  if(d<=2 && c.length>4) return true;
  if(d<=1) return true;
  // Check without common prefixes like "the"
  var c2=c.replace(/^the /,'');
  var t2=t.replace(/^the /,'');
  if(t2===c2) return true;
  if(levenshtein(t2,c2)<=2 && c2.length>4) return true;
  return false;
}
function levenshtein(a,b){
  var m=a.length,n=b.length,d=[];
  for(var i=0;i<=m;i++){d[i]=[i]}
  for(var j=0;j<=n;j++){d[0][j]=j}
  for(var i=1;i<=m;i++){for(var j=1;j<=n;j++){
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
  }}
  return d[m][n];
}

export default function App(){
  var [screen,setScreen]=useState('menu');
  var [gameSongs,setGameSongs]=useState([]);
  var [idx,setIdx]=useState(0);
  var [score,setScore]=useState(0);
  var [streak,setStreak]=useState(0);
  var [best,setBest]=useState(0);
  var [rounds,setRounds]=useState(10);
  var [diff,setDiff]=useState('medium');
  var [mode,setMode]=useState('multi'); // multi | type
  var [options,setOptions]=useState([]);
  var [deezerTrack,setDeezerTrack]=useState(null);
  var [loading,setLoading]=useState(false);
  var [lyricHint,setLyricHint]=useState(false);
  var [yearHint,setYearHint]=useState(false);
  var [lyricUsed,setLyricUsed]=useState(false);
  var [yearUsed,setYearUsed]=useState(false);
  var [playing,setPlaying]=useState(false);
  var [playCount,setPlayCount]=useState(0);
  var [result,setResult]=useState(null);
  var [hover,setHover]=useState(-1);
  var [timeLeft,setTimeLeft]=useState(30);
  var [answered,setAnswered]=useState(false);
  var [chosen,setChosen]=useState(-1);
  var [showLB,setShowLB]=useState(false);
  var [playerName,setPlayerName]=useState('');
  var [saved,setSaved]=useState(false);
  var [correct,setCorrect]=useState(0);
  var [typed,setTyped]=useState('');
  var [showAnswer,setShowAnswer]=useState(false);
  var audioRef=useRef(null);
  var timerRef=useRef(null);
  var inputRef=useRef(null);
  var song=gameSongs[idx];
  var cfg=DIFF[diff];

  useEffect(function(){return function(){
    if(audioRef.current)audioRef.current.pause();
    if(timerRef.current)clearInterval(timerRef.current);
  }},[]);

  var makeOptions=function(correct,numChoices){
    var wrong=shuffle(SONGS.filter(function(s){return s.title!==correct.title})).slice(0,numChoices-1);
    return shuffle([{title:correct.title,artist:correct.artist,correct:true}].concat(wrong.map(function(s){return{title:s.title,artist:s.artist,correct:false}})));
  };

  var loadRound=async function(songs,i){
    setLoading(true);setResult(null);setAnswered(false);setChosen(-1);
    setLyricHint(false);setYearHint(false);setLyricUsed(false);setYearUsed(false);
    setPlayCount(0);setPlaying(false);setTimeLeft(cfg.timer);setDeezerTrack(null);
    setTyped('');setShowAnswer(false);
    if(audioRef.current){audioRef.current.pause();audioRef.current=null}
    if(timerRef.current){clearInterval(timerRef.current);timerRef.current=null}
    var s=songs[i];
    if(mode==='multi')setOptions(makeOptions(s,cfg.choices));
    try{
      var track=await searchTrack(s.query);
      if(track&&track.previewUrl)setDeezerTrack(track);
    }catch(e){}
    setLoading(false);
    // Auto-focus input in type mode
    setTimeout(function(){if(inputRef.current)inputRef.current.focus()},100);
  };

  var startGame=async function(){
    var sel=shuffle(SONGS).slice(0,rounds);
    setGameSongs(sel);setIdx(0);setScore(0);setStreak(0);setBest(0);setCorrect(0);setSaved(false);
    setScreen('play');await loadRound(sel,0);
  };

  var playAudio=function(){
    if(playing||!deezerTrack||!deezerTrack.previewUrl)return;
    setPlaying(true);setPlayCount(function(c){return c+1});
    if(!audioRef.current)audioRef.current=new Audio();
    audioRef.current.src=deezerTrack.previewUrl;
    audioRef.current.volume=0.6;
    audioRef.current.play().catch(function(){});
    audioRef.current.onended=function(){setPlaying(false);if(timerRef.current)clearInterval(timerRef.current)};
    setTimeLeft(cfg.timer);
    if(timerRef.current)clearInterval(timerRef.current);
    timerRef.current=setInterval(function(){
      setTimeLeft(function(prev){
        if(prev<=1){
          clearInterval(timerRef.current);
          if(audioRef.current)audioRef.current.pause();
          setPlaying(false);setAnswered(true);setShowAnswer(true);
          setResult({correct:false,timeout:true,points:0});
          setStreak(0);return 0;
        }
        return prev-1;
      });
    },1000);
  };

  var stopAudio=function(){
    if(audioRef.current)audioRef.current.pause();
    if(timerRef.current)clearInterval(timerRef.current);
    setPlaying(false);
  };

  var scoreAnswer=function(isCorrect){
    var timeBonus=Math.floor(timeLeft*10*cfg.mult);
    var penalty=(lyricUsed?cfg.hintCost:0)+(yearUsed?Math.floor(cfg.hintCost/2):0);
    var typeMult=mode==='type'?1.5:1;
    var points=isCorrect?Math.max(50,Math.floor((300+timeBonus-penalty)*cfg.mult*typeMult)):0;
    if(isCorrect){
      setScore(function(p){return p+points});
      setStreak(function(p){var n=p+1;setBest(function(b){return Math.max(b,n)});return n});
      setCorrect(function(c){return c+1});
    }else{setStreak(0)}
    return points;
  };

  var handleGuess=function(opt,i){
    if(answered)return;
    stopAudio();setAnswered(true);setChosen(i);
    var pts=scoreAnswer(opt.correct);
    setResult({correct:opt.correct,points:pts});
  };

  var handleTypeSubmit=function(){
    if(answered||!typed.trim())return;
    stopAudio();setAnswered(true);setShowAnswer(true);
    var isCorrect=checkTypedAnswer(typed,song.title);
    var pts=scoreAnswer(isCorrect);
    setResult({correct:isCorrect,points:pts});
  };

  var handleSkip=function(){
    if(answered)return;
    stopAudio();setAnswered(true);setShowAnswer(true);
    setResult({correct:false,points:0,skipped:true});
    setStreak(0);
  };

  var nextRound=function(){
    var next=idx+1;
    if(next>=gameSongs.length){setScreen('over');return}
    setIdx(next);loadRound(gameSongs,next);
  };

  var wrap={minHeight:'100vh',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',padding:20};

  // ═══════════ MENU ═══════════
  if(screen==='menu')return(
    <div style={wrap}><Card>
      <div style={{textAlign:'center'}}>
        <div style={{fontSize:56,marginBottom:4}}>{'\u{1F3B8}'}</div>
        <h1 style={{fontSize:32,fontWeight:800,marginTop:4,background:'linear-gradient(135deg,'+G+','+Y+')',WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent'}}>Rock & Rewind</h1>
        <p style={{color:'rgba(255,255,255,0.45)',fontSize:14,marginTop:6}}>Name That Tune \u2014 {SONGS.length} Songs</p>
      </div>

      {/* Game Mode */}
      <div style={{margin:'24px 0 14px'}}>
        <p style={{fontSize:13,color:'rgba(255,255,255,0.4)',marginBottom:10,textAlign:'center'}}>Game Mode</p>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
          {[{k:'multi',icon:'\u{1F4CB}',label:'Multiple Choice',desc:'Pick from options'},
            {k:'type',icon:'\u2328\uFE0F',label:'Type It',desc:'Type the song name'}].map(function(m){
            var sel=mode===m.k;
            return <button key={m.k} onClick={function(){setMode(m.k)}} style={{
              background:sel?'rgba(29,185,84,0.2)':'rgba(255,255,255,0.04)',
              border:sel?'2px solid '+G:'2px solid rgba(255,255,255,0.08)',
              borderRadius:14,padding:'14px 8px',cursor:'pointer',textAlign:'center',transition:'all 0.2s',
            }}>
              <div style={{fontSize:22}}>{m.icon}</div>
              <div style={{fontSize:14,fontWeight:700,color:'#fff',marginTop:4}}>{m.label}</div>
              <div style={{fontSize:11,color:'rgba(255,255,255,0.4)',marginTop:2}}>{m.desc}</div>
            </button>
          })}
        </div>
      </div>

      {/* Difficulty */}
      <div style={{margin:'14px 0'}}>
        <p style={{fontSize:13,color:'rgba(255,255,255,0.4)',marginBottom:10,textAlign:'center'}}>Difficulty</p>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:8}}>
          {Object.keys(DIFF).map(function(k){
            var d=DIFF[k];var sel=diff===k;
            return <button key={k} onClick={function(){setDiff(k)}} style={{
              background:sel?'rgba(29,185,84,0.2)':'rgba(255,255,255,0.04)',
              border:sel?'2px solid '+G:'2px solid rgba(255,255,255,0.08)',
              borderRadius:14,padding:'12px 6px',cursor:'pointer',textAlign:'center',transition:'all 0.2s',
            }}>
              <div style={{fontSize:20}}>{d.icon}</div>
              <div style={{fontSize:13,fontWeight:700,color:'#fff',marginTop:3}}>{d.label}</div>
              <div style={{fontSize:10,color:'rgba(255,255,255,0.4)',marginTop:2}}>{d.desc}</div>
            </button>
          })}
        </div>
      </div>

      {/* Rounds */}
      <div style={{textAlign:'center',margin:'14px 0 18px'}}>
        <span style={{fontSize:13,color:'rgba(255,255,255,0.4)',marginRight:10}}>Rounds:</span>
        {[5,10,15,20,30].map(function(n){
          return <button key={n} onClick={function(){setRounds(n)}} style={{
            background:rounds===n?G:'rgba(255,255,255,0.08)',
            color:'#fff',border:'none',borderRadius:8,padding:'7px 14px',margin:'0 3px',
            cursor:'pointer',fontWeight:rounds===n?700:400,fontSize:13,transition:'all 0.15s',
          }}>{n}</button>
        })}
      </div>

      <Btn onClick={startGame} style={{width:'100%',fontSize:18,padding:16}}>Start Game</Btn>

      <Btn onClick={function(){setScreen('h2h')}} color="#6c5ce7" style={{width:'100%',fontSize:16,padding:14,marginTop:10}}>{'\u2694\uFE0F'} Head to Head</Btn>

      {/* Leaderboard */}
      <div style={{textAlign:'center',marginTop:14}}>
        <button onClick={function(){setShowLB(!showLB)}} style={{background:'none',border:'none',color:'rgba(255,255,255,0.4)',cursor:'pointer',fontSize:13,textDecoration:'underline'}}>
          {showLB?'Hide Leaderboard':'\u{1F3C6} Leaderboard'}
        </button>
      </div>
      {showLB&&(function(){
        var lb=getLeaderboard();
        return <div style={{marginTop:14}}>
          {lb.length===0?<p style={{textAlign:'center',color:'rgba(255,255,255,0.3)',fontSize:13}}>No scores yet!</p>:
          <div style={{maxHeight:220,overflowY:'auto'}}>
            {lb.slice(0,10).map(function(e,i){
              var medal=i===0?'\u{1F947}':i===1?'\u{1F948}':i===2?'\u{1F949}':(i+1)+'.';
              return <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'7px 12px',background:i<3?'rgba(255,215,0,0.05)':'transparent',borderRadius:8,marginBottom:3}}>
                <span style={{fontSize:13}}>{medal} {e.name||'Anon'}</span>
                <span style={{fontSize:13,fontWeight:700,color:Y}}>{e.score} <span style={{fontSize:10,color:'rgba(255,255,255,0.3)',fontWeight:400}}>{e.diff}{e.mode?' \u00B7 '+e.mode:''}</span></span>
              </div>
            })}
          </div>}
        </div>
      })()}
    </Card></div>
  );

  // ═══════════ PLAY ═══════════
  if(screen==='play'){
    var pct=gameSongs.length>0?((idx)/gameSongs.length)*100:0;
    return(
    <div style={wrap}><Card>
      {/* Progress */}
      <div style={{height:3,background:'rgba(255,255,255,0.08)',borderRadius:2,marginBottom:14,overflow:'hidden'}}>
        <div style={{height:'100%',width:pct+'%',background:'linear-gradient(90deg,'+G+','+Y+')',transition:'width 0.5s ease'}}/>
      </div>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:14}}>
        <span style={{fontSize:12,color:'rgba(255,255,255,0.4)'}}>Round {idx+1}/{gameSongs.length}</span>
        <span style={{fontSize:14,fontWeight:700,color:Y}}>{score} pts</span>
        <span style={{fontSize:12,color:streak>=3?P:'rgba(255,255,255,0.4)'}}>{streak>=3?'\u{1F525} ':''}x{streak}</span>
      </div>

      {loading?(
        <div style={{textAlign:'center',padding:'50px 0'}}>
          <div style={{fontSize:36,animation:'pulse 1s ease infinite alternate'}}>{'\u{1F3B5}'}</div>
          <p style={{color:'rgba(255,255,255,0.35)',marginTop:12,fontSize:13}}>Loading...</p>
          <style>{'@keyframes pulse{from{transform:scale(1)}to{transform:scale(1.15)}}'}</style>
        </div>
      ):(<>
        {/* Player */}
        <div style={{textAlign:'center',marginBottom:18}}>
          {deezerTrack&&deezerTrack.albumArt?(
            <div style={{position:'relative',display:'inline-block'}}>
              <img src={deezerTrack.albumArt} alt="" style={{width:130,height:130,borderRadius:16,objectFit:'cover',filter:showAnswer?'blur(0) brightness(0.8)':'blur(20px) brightness(0.4)',transition:'filter 0.6s ease'}}/>
              {!answered&&<button onClick={playing?stopAudio:playAudio} style={{
                position:'absolute',top:'50%',left:'50%',transform:'translate(-50%,-50%)',
                background:playing?'rgba(29,185,84,0.25)':G,
                border:playing?'3px solid '+G:'none',
                borderRadius:'50%',width:56,height:56,fontSize:22,cursor:'pointer',color:'#fff',
                boxShadow:'0 4px 20px rgba(29,185,84,0.4)',transition:'all 0.3s',
              }}>{playing?'\u23F8':'\u25B6'}</button>}
            </div>
          ):(
            !answered&&<button onClick={playing?stopAudio:playAudio} style={{
              width:100,height:100,borderRadius:'50%',background:playing?'rgba(29,185,84,0.25)':G,
              border:playing?'3px solid '+G:'none',fontSize:34,cursor:'pointer',color:'#fff',
              boxShadow:'0 8px 30px rgba(29,185,84,0.3)',display:'inline-flex',alignItems:'center',justifyContent:'center',
            }}>{playing?'\u266B':'\u25B6'}</button>
          )}
          {/* Timer */}
          {playing&&!answered&&(
            <div style={{marginTop:10,maxWidth:180,margin:'10px auto 0'}}>
              <div style={{height:3,background:'rgba(255,255,255,0.08)',borderRadius:2,overflow:'hidden'}}>
                <div style={{height:'100%',width:(timeLeft/cfg.timer*100)+'%',background:timeLeft>cfg.timer*0.33?G:P,transition:'width 1s linear'}}/>
              </div>
              <p style={{fontSize:11,color:timeLeft>cfg.timer*0.33?'rgba(255,255,255,0.3)':P,marginTop:3}}>{timeLeft}s</p>
            </div>
          )}
          {!answered&&<p style={{fontSize:10,color:'rgba(255,255,255,0.2)',marginTop:6}}>
            {mode==='type'?'Type the song title below':'Pick the correct song'}
            {!deezerTrack?' \u00B7 No audio available':''}
          </p>}
        </div>

        {/* Hints */}
        {diff!=='hard'&&!answered&&(
          <div style={{display:'flex',gap:8,justifyContent:'center',marginBottom:12}}>
            <Btn onClick={function(){setLyricHint(true);setLyricUsed(true)}} disabled={lyricHint} color="rgba(255,255,255,0.08)" style={{padding:'6px 12px',fontSize:11,borderRadius:10}}>
              {'\u{1F4A1} Hint'+(lyricHint?'':cfg.hintCost>0?' (-'+cfg.hintCost+')':' (free)')}
            </Btn>
            <Btn onClick={function(){setYearHint(true);setYearUsed(true)}} disabled={yearHint} color="rgba(255,255,255,0.08)" style={{padding:'6px 12px',fontSize:11,borderRadius:10}}>
              {'\u{1F4C5} Year'+(yearHint?'':cfg.hintCost>0?' (-'+Math.floor(cfg.hintCost/2)+')':' (free)')}
            </Btn>
            {mode==='type'&&<Btn onClick={function(){setLyricHint(true);setLyricUsed(true);setYearHint(true);setYearUsed(true)}} disabled={lyricHint&&yearHint} color="rgba(255,255,255,0.08)" style={{padding:'6px 12px',fontSize:11,borderRadius:10}}>
              {'\u{1F50D} Both'}
            </Btn>}
          </div>
        )}
        {lyricHint&&song&&<div style={{textAlign:'center',padding:'7px 12px',background:'rgba(255,215,0,0.06)',borderRadius:10,marginBottom:8,fontSize:13,color:Y,fontStyle:'italic'}}>{song.hint}</div>}
        {yearHint&&song&&<div style={{textAlign:'center',fontSize:12,color:'rgba(255,255,255,0.4)',marginBottom:8}}>Released in <strong style={{color:'#fff'}}>{song.year}</strong></div>}

        {/* ═══ MULTI MODE ═══ */}
        {mode==='multi'&&!answered&&(
          <div>{options.map(function(opt,i){
            return <button key={i} onClick={function(){handleGuess(opt,i)}}
              onMouseEnter={function(){setHover(i)}} onMouseLeave={function(){setHover(-1)}}
              style={{
                width:'100%',padding:'11px 15px',borderRadius:12,display:'flex',alignItems:'center',
                border:'1.5px solid '+(hover===i?'rgba(255,255,255,0.25)':'rgba(255,255,255,0.1)'),
                background:hover===i?'rgba(255,255,255,0.08)':'rgba(255,255,255,0.04)',
                color:'#fff',fontSize:14,cursor:'pointer',textAlign:'left',marginBottom:7,transition:'all 0.2s',
              }}>
              <div><strong>{opt.title}</strong><span style={{color:'rgba(255,255,255,0.35)',marginLeft:8,fontSize:12}}>{opt.artist}</span></div>
            </button>
          })}</div>
        )}
        {mode==='multi'&&answered&&(
          <div>{options.map(function(opt,i){
            var isChosen=chosen===i;var isOk=opt.correct;
            var bg=isOk?'rgba(29,185,84,0.15)':(isChosen&&!isOk?'rgba(255,107,157,0.15)':'rgba(255,255,255,0.04)');
            var bdr=isOk?G:(isChosen&&!isOk?P:'rgba(255,255,255,0.1)');
            return <button key={i} disabled style={{
              width:'100%',padding:'11px 15px',borderRadius:12,display:'flex',alignItems:'center',
              border:'1.5px solid '+bdr,background:bg,color:'#fff',fontSize:14,cursor:'default',
              textAlign:'left',marginBottom:7,opacity:!isOk&&!isChosen?0.3:1,transition:'all 0.3s',
            }}>
              {isOk&&<span style={{marginRight:8}}>{'\u2713'}</span>}
              {isChosen&&!isOk&&<span style={{marginRight:8}}>{'\u2717'}</span>}
              <div><strong>{opt.title}</strong><span style={{color:'rgba(255,255,255,0.35)',marginLeft:8,fontSize:12}}>{opt.artist}</span></div>
            </button>
          })}</div>
        )}

        {/* ═══ TYPE MODE ═══ */}
        {mode==='type'&&!answered&&(
          <div>
            <div style={{display:'flex',gap:8}}>
              <input ref={inputRef} value={typed} onChange={function(e){setTyped(e.target.value)}}
                onKeyDown={function(e){if(e.key==='Enter')handleTypeSubmit()}}
                placeholder="Type the song title..."
                style={{flex:1,padding:'13px 16px',borderRadius:14,border:'1px solid rgba(255,255,255,0.15)',background:'rgba(255,255,255,0.06)',color:'#fff',fontSize:15,outline:'none'}}
              />
              <Btn onClick={handleTypeSubmit} disabled={!typed.trim()} style={{padding:'13px 22px',borderRadius:14}}>Go</Btn>
            </div>
            <div style={{display:'flex',gap:8,marginTop:10,justifyContent:'center'}}>
              <button onClick={handleSkip} style={{background:'none',border:'none',color:'rgba(255,255,255,0.3)',cursor:'pointer',fontSize:12,textDecoration:'underline'}}>Skip this song</button>
            </div>
            {song&&<div style={{marginTop:10,textAlign:'center'}}>
              <p style={{fontSize:11,color:'rgba(255,255,255,0.2)'}}>Artist: <strong style={{color:'rgba(255,255,255,0.45)'}}>{song.artist}</strong></p>
            </div>}
          </div>
        )}
        {mode==='type'&&answered&&(
          <div style={{padding:'12px 16px',borderRadius:14,background:result&&result.correct?'rgba(29,185,84,0.1)':'rgba(255,107,157,0.1)',border:'1px solid '+(result&&result.correct?G:P)}}>
            {typed.trim()&&<p style={{fontSize:13,color:'rgba(255,255,255,0.5)',marginBottom:6}}>You typed: <strong style={{color:'#fff'}}>{typed}</strong></p>}
            <p style={{fontSize:16,fontWeight:700,color:result&&result.correct?G:P}}>
              {result&&result.correct?'\u2713 Correct!':(result&&result.skipped?'Skipped':'\u2717 Not quite')}
            </p>
          </div>
        )}

        {/* Post-answer */}
        {answered&&result&&(
          <div style={{textAlign:'center',marginTop:14}}>
            {result.correct&&<p style={{fontSize:15,fontWeight:700,color:G}}>+{result.points} pts</p>}
            {result.timeout&&<p style={{fontSize:14,fontWeight:700,color:Y}}>{'\u23F0'} Time's up!</p>}
            {song&&<div style={{marginTop:8,padding:'10px 14px',background:'rgba(255,255,255,0.04)',borderRadius:12}}>
              <p style={{fontSize:16,fontWeight:700}}>{song.title}</p>
              <p style={{fontSize:13,color:'rgba(255,255,255,0.45)',marginTop:2}}>{song.artist} \u00B7 {song.year}</p>
            </div>}
            {streak>=3&&<p style={{color:P,fontSize:13,fontWeight:700,marginTop:6}}>{'\u{1F525}'} {streak} streak!</p>}
            <Btn onClick={nextRound} style={{marginTop:14,width:'100%',padding:13}}>
              {idx+1>=gameSongs.length?'See Results':'Next \u2192'}
            </Btn>
          </div>
        )}
      </>)}
    </Card></div>
  )}

  // ═══════════ GAME OVER ═══════════
  if(screen==='over'){
    var max=gameSongs.length*Math.floor(600*cfg.mult*(mode==='type'?1.5:1));
    var pctS=max>0?Math.round((score/max)*100):0;
    var grade,emoji;
    if(pctS>=90){grade='Rock Legend';emoji='\u{1F3C6}'}
    else if(pctS>=70){grade='Guitar Hero';emoji='\u{1F3B8}'}
    else if(pctS>=50){grade='Rising Star';emoji='\u{1F3B5}'}
    else if(pctS>=30){grade='Karaoke Kid';emoji='\u{1F3A4}'}
    else{grade='Keep Listening!';emoji='\u{1F4FB}'}

    return(
      <div style={wrap}><Card>
        <div style={{textAlign:'center'}}>
          <div style={{fontSize:52}}>{emoji}</div>
          <h1 style={{marginTop:6,fontSize:26,fontWeight:800,background:'linear-gradient(135deg,'+G+','+Y+')',WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent'}}>Game Over!</h1>

          <div style={{margin:'18px 0',display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:8}}>
            {[{v:score,l:'Score',c:Y},{v:correct+'/'+gameSongs.length,l:'Correct',c:G},{v:best,l:'Best Streak',c:P}].map(function(s,i){
              return <div key={i} style={{padding:12,background:'rgba(255,255,255,0.04)',borderRadius:12}}>
                <div style={{fontSize:22,fontWeight:800,color:s.c}}>{s.v}</div>
                <div style={{fontSize:10,color:'rgba(255,255,255,0.35)',marginTop:3}}>{s.l}</div>
              </div>
            })}
          </div>

          <div style={{padding:14,background:'rgba(255,255,255,0.04)',borderRadius:14,marginBottom:16}}>
            <div style={{fontSize:18,fontWeight:700}}>{grade}</div>
            <div style={{fontSize:11,color:'rgba(255,255,255,0.35)',marginTop:3}}>{cfg.label} \u00B7 {mode==='type'?'Type Mode':'Multi Choice'} \u00B7 {pctS}%</div>
          </div>

          {/* Save */}
          {!saved&&(
            <div style={{marginBottom:16,display:'flex',gap:8}}>
              <input value={playerName} onChange={function(e){setPlayerName(e.target.value)}}
                onKeyDown={function(e){if(e.key==='Enter'&&playerName.trim()){saveToLB(playerName.trim(),score,cfg.label,gameSongs.length);setSaved(true)}}}
                placeholder="Your name..." style={{flex:1,padding:'12px 14px',borderRadius:12,border:'1px solid rgba(255,255,255,0.15)',background:'rgba(255,255,255,0.06)',color:'#fff',fontSize:14,outline:'none'}}/>
              <Btn onClick={function(){if(playerName.trim()){saveToLB(playerName.trim(),score,cfg.label,gameSongs.length);setSaved(true)}}} disabled={!playerName.trim()} style={{padding:'12px 18px',fontSize:14}}>Save</Btn>
            </div>
          )}
          {saved&&<p style={{color:G,fontSize:13,marginBottom:14}}>{'\u2713'} Saved to leaderboard!</p>}

          <div style={{display:'flex',gap:8}}>
            <Btn onClick={startGame} style={{flex:1}}>Play Again</Btn>
            <Btn onClick={function(){setScreen('menu')}} color="rgba(255,255,255,0.1)" style={{flex:1}}>Menu</Btn>
          </div>
        </div>
      </Card></div>
    )
  }
  // ═══════════ H2H MODE ═══════════
  if(screen==='h2h'){
    return <H2H onBack={function(){setScreen('menu')}}/>;
  }

  return null;
}
