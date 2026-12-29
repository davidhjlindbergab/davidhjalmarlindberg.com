(() => {
  'use strict';
  const $ = (s, root=document) => root.querySelector(s);
  const all = (s, root=document) => Array.from(root.querySelectorAll(s));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const menu=$('#menu'), nav=$('#nav');
  function openMenu(on) {
    menu.setAttribute('aria-expanded',on);
    menu.setAttribute('aria-label',on?'Close menu':'Open menu');
    nav.classList.toggle('open',on);
  }
  menu.addEventListener('click',()=>openMenu(!nav.classList.contains('open')));
  document.addEventListener('click',e=>{ if (!menu.contains(e.target)) openMenu(false); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && nav.classList.contains('open')){ openMenu(false);menu.focus(); } });
  const zoom=$('#zoom'), video=$('video',zoom), big=$('#large'), view=$('#view');
  function enlarge(name) {
    const isFilm=name==='film';
    video.hidden=!isFilm; big.hidden=isFilm;
    $('#zoomTitle').textContent=isFilm?'Andrum 1.12.1 · Vocal over pad · Silent preview':$('#viewTitle').textContent;
    if(!isFilm){ big.src=view.src;big.alt=view.alt; }
    zoom.showModal();
    if(isFilm){video.currentTime=0;video.loop=!motion.matches;video.play().catch(()=>{});}
  }
  $('#watch').onclick=()=>enlarge('film');
  all('[data-zoom]').forEach(b=>b.onclick=()=>enlarge(b===topButton?'film':b.dataset.zoom));
  $('#close').onclick=()=>zoom.close();
  zoom.addEventListener('click',e=>{if(e.target===zoom)zoom.close();});
  zoom.addEventListener('close',()=>video.pause());
  all('[data-step]').forEach(b=>b.onclick=()=>{
    all('[data-step]').forEach(k=>k.setAttribute('aria-pressed',k===b));
    view.src='assets/img/'+b.dataset.step+'.webp?v=1122';
    view.alt=b.dataset.title;
    view.parentNode.dataset.zoom=b.dataset.step;
    $('#viewTitle').textContent=b.dataset.title;
  });
  const NS='http://www.w3.org/2000/svg';
  all('.signal').forEach((svg,n)=>{
    const line=document.createElementNS(NS,'path');
    let d='';
    for(let i=0;i<54;i++){
      const v=1+Math.abs(Math.sin(i*12.448+n*1.27))*(n%2?7+Math.sin(i/4)*2:10*Math.pow(Math.sin(i/6+1),4));
      d+='M'+(i*3+1)+' '+(12-v)+'v'+2*v;
    }
    line.setAttribute('d',d);svg.append(line);
  });
  function surface(c) {
    const ctx=c.getContext('2d'), w=c.clientWidth,h=c.clientHeight;
    const px=Math.min(2,window.devicePixelRatio || 1);
    const pw=Math.round(w*px),ph=Math.round(h*px);
    if(c.width!==pw || c.height!==ph){ c.width=pw;c.height=ph;ctx.setTransform(px,0,0,px,0,0); }
    ctx.clearRect(0,0,w,h);
    return [ctx,w,h];
  }
  // Pin the live spectrum and its hit target to the four projected corners of the native UI.
  const art=$('.stage-art'), stage=$('.showcase'), topButton=$('.face');
  const corners=[[0.18913060426712036, 0.19325268268585205], [0.7635330557823181, 0.15988266468048096], [0.781116247177124, 0.7126518487930298], [0.21519045531749725, 0.8010297268629074]];
  function alignStage() {
    const rect=art.getBoundingClientRect(), box=stage.getBoundingClientRect();
    const w=topButton.offsetWidth, h=topButton.offsetHeight;
    if(!w||!h||!rect.width||!rect.height)return;
    const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=corners.map(([x,y])=>[
      rect.left-box.left+x*rect.width,rect.top-box.top+y*rect.height
    ]);
    const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3;
    const dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3;
    const det=dx1*dy2-dx2*dy1,g=(dx3*dy2-dx2*dy3)/det,k=(dx1*dy3-dx3*dy1)/det;
    const transform=[(x1-x0+g*x1)/w,(y1-y0+g*y1)/w,0,g/w,
                     (x3-x0+k*x3)/h,(y3-y0+k*y3)/h,0,k/h,
                     0,0,1,0,x0,y0,0,1];
    topButton.style.transform='matrix3d('+transform.join(',')+')';
  }
  art.addEventListener('load',alignStage);
  if('ResizeObserver' in window)new ResizeObserver(alignStage).observe(stage);

  const ways={untouched:'Original',ducked:'Fader down',andrum:'Andrum'};
  const wave=$('#waveform'), graph=$('#bands'), seek=$('#seek'), dock=$('.dock'), tour=$('#tour');
  let readingsVisible=false,frame=0,graphVisible=true,playerVisible=true,played=false,previousTime=-1;
  let shownWay,drag=null;
  const player=new AndrumPlayer({onChange:render,way:'untouched'});
  dock.setAttribute('role','group');
  const library=window.ANDRUM_SESSIONS;
  const notes=$('.evidence .notes');
  const descriptions={
  "ferry": {
    "name": "Last Ferry",
    "label": "Film score",
    "key": "Narrator",
    "bed": "Score",
    "cue": 8.8,
    "phrase": 4.77,
    "tip": "Listen for “the light in the kitchen” over the strings.",
    "text": "As the ferry comes into view, the strings swell under the narrator. Follow the line about the kitchen light, then listen to the score in the pause.",
    "untouched": "Listen to the quiet consonants as the strings rise.",
    "ducked": "The words come forward. Listen to the strings in the pause.",
    "andrum": "Follow the voice, then the swell between phrases."
  },
  "city": {
    "name": "Loose Plate",
    "label": "Podcast",
    "key": "Voice",
    "bed": "Music",
    "cue": 9.85,
    "phrase": 3.75,
    "tip": "Follow “two quick knocks” against the beat.",
    "text": "The narrator describes a rhythm while a drum loop plays behind him. Switch mixes on the same line and follow the kick beneath his voice.",
    "untouched": "Hear where the consonants meet the snare.",
    "ducked": "Listen to the drop in the kick and bass.",
    "andrum": "Follow the short words and the pulse underneath."
  },
  "rock": {
    "name": "Paper Crown",
    "label": "Indie rock",
    "tip": "Listen to the guitars behind “standing on a chair.”",
    "text": "Listen for “standing on a chair,” then switch mixes and follow the guitars behind the words.",
    "untouched": "Listen to the words where the guitar chords ring out.",
    "ducked": "The vocal is easy to follow, but the whole band takes a step back.",
    "andrum": "Listen for the words over the guitars and the snare underneath.",
    "cue": 2.04,
    "phrase": 4.56
  },
  "pop": {
    "name": "Half a Stop",
    "label": "Synth pop",
    "tip": "Follow the bass pulse under the words “pouring rain.”",
    "text": "Listen to the singer stretch the word “rain,” then follow the bass pulse into the next line.",
    "untouched": "Listen for the soft consonants at the start of each word.",
    "ducked": "The voice sits out front. Listen to the weight of the bass underneath.",
    "andrum": "Follow the bass pulse as the singer stretches the word “rain.”",
    "cue": 4.25,
    "phrase": 4.46
  },
  "soul": {
    "name": "Kitchen Light",
    "label": "Soul",
    "tip": "Listen for the softer words at the end of “a different name.”",
    "text": "As the singer drops from a high note to a near whisper, listen for “a different name” over the snare.",
    "untouched": "Notice how the voice falls back as the line gets quieter.",
    "ducked": "The words come forward, and the band pulls back for the whole phrase.",
    "andrum": "Follow the softer syllables as the snare and bass carry the beat.",
    "cue": 15.43,
    "phrase": 6.04
  },
  "studio": {
    "name": "Vocal over music",
    "label": "Studio vocal",
    "tip": "Listen for the bass beneath “let it thunder.”",
    "text": "Follow the voice as the drums come in, then listen for the bass under the next line.",
    "untouched": "The synths crowd the vocal when the drums come in.",
    "ducked": "The vocal comes through, but the kick and bass fall back too.",
    "andrum": "Follow the vocal and listen for the low notes underneath.",
    "cue": 5.03,
    "phrase": 3.47
  }
};
  const vocal={
    key:'Voice',bed:'Music',
    tip:'Listen to the backing between vocal lines.',
    title:'Matched clarity.', extra:'more music.',
    text:'Pulling the fader down brings out the words. It also pulls down the kick, the bass and everything else in the backing track.',
    map:'Where Andrum cuts',
    untouched:'Listen to the words where the backing is thickest.',
    ducked:'The words stand out. Listen to how far the bass drops.',
    andrum:'The voice has space. The low end stays present.'
  };
  let id,D,data,B,R,planeSize,music,voice,cut,points,desc;
  const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t)%60).padStart(2,'0');
  function labelRecording() {
    const {name,key,bed,cue,tip,title,extra,map,text}=desc;
    const {clarity,musicDrop,settings}=D;
    const diff=(musicDrop.ducked-musicDrop.andrum).toFixed(1);
    const tick=D.loop/4;
    all('[data-demo]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.demo===id));
    dock.setAttribute('aria-label',name+' demo controls');
    $('#now').textContent=name;
    $('#length').textContent=clock(D.loop);
    seek.max=scrub.max=D.loop;
    $('#spectrum-title').textContent=name;
    $('#backing').textContent=bed;
    $('#key').textContent=key;
    $('#jump span').textContent=clock(Math.round(cue));
    $('#jump').setAttribute('aria-label','Play '+name+' from '+clock(Math.round(cue)));
    $('#tip').textContent=tip;
    $('#source-name').textContent=name;
    $('#stem-level').textContent=bed+' level';
    $('#map-title').textContent=map;
    const heading=$('.evidence .split h2'),em=document.createElement('em');
    const a=Math.round(clarity.andrum), f=Math.round(clarity.ducked);
    const match=a===f;
    em.textContent=Math.abs(diff).toFixed(1)+' LU '+(diff>=0?extra:'less music.');
    heading.replaceChildren(match?title:'Vocal clarity.',document.createElement('br'),em);
    const [opening,result]=all('.evidence .copy p');
    opening.textContent=text;
    const readings=match?'Andrum and Fader down both reach '+a+'% on the plug-in’s clarity meter.':'The meter reads '+f+'% with the fader down and '+a+'% with Andrum.';
    result.textContent='The voice stays at the same level in all three mixes. '+readings;
    all('[data-hear]').forEach(b=>{
      const mode=b.dataset.hear, [c,l]=all('b',b);
      c.textContent=Math.round(clarity[mode==='untouched'?'without':mode])+'%';
      const drop=mode==='untouched'?0:musicDrop[mode];
      l.textContent=(Math.abs(drop)<.05?'0':(drop<0?'+':'−')+Math.abs(drop).toFixed(1))+' LU';
    });
    $('.grid').style.setProperty('--interval',100*tick/D.loop+'%');
    $('#time-axis').replaceChildren(...[0,tick,tick*2,tick*3,D.loop].map(t=>{
      const span=document.createElement('span');
      span.style.setProperty('--pct',100*t/D.loop+'%');
      span.textContent=clock(t);
      return span;
    }));
    const summary=document.createElement('summary'),setup=document.createElement('p'),measure=document.createElement('p');
    summary.textContent='How we measured '+name+' with Andrum 1.12.2';
    const prep=document.createElement('p');
    prep.textContent=['ferry','city'].includes(id)
      ? 'We made this scene with original narration and music generated separately in Sound. We edited and mixed them before comparing the three versions.'
      : 'We separated the voice and backing from two aligned mixes of our earlier '+(id==='studio'?'studio demo':'Suno song')+' and rebalanced them. Some sound can bleed between the parts.';
    setup.textContent='Only the backing goes through Andrum. We used “'+D.preset+'” at '+settings.target+'% Clarity, with a '+settings.depth+' dB maximum cut and 0 dB Output. The fader version lowers the whole backing by '+D.duckDb.toFixed(1)+' dB to match the processed clarity reading.';
    measure.textContent='We averaged the meter at 30 frames per second while the voice was active, using the same voice for each pass. Clarity is Andrum’s estimate. The LU figures compare integrated backing loudness with the original over the entire clip, including pauses.';
    notes.replaceChildren(summary,prep,setup,measure);
  }
  function selectDemo(slug,play=true) {
    drag=null;
    if(id===slug){if(play){player.seek(0);player.play();}return;}
    cancelAnimationFrame(frame);
    id=slug;
    D=library[id];
    desc={...vocal,...descriptions[id]};

    player.select(D,window.SESSION_AUDIO?.[id],'assets/audio/'+id+'/');
    data=atob(D.data);B=D.bands;R=D.rows;planeSize=B*R;
    mapWay=null;played=false;keepEditor=false;waveformLayer=null;probe.hidden=true;
    music=plane(0,.3);voice=plane(1,.55);cut=plane(2,.8);
    points=Array.from({length:3},()=>new Float32Array(B));
    labelRecording();
    if(play)player.play();
    else render(player.state);
  }
  all('[data-demo]').forEach(b=>{
    const item=descriptions[b.dataset.demo];
    b.setAttribute('aria-label','Play '+item.label+' · '+item.name);
    b.onclick=()=>selectDemo(b.dataset.demo);
  });
  $('#jump').onclick=()=>{player.seek(desc.cue);player.play();};

  // Recorded 30 Hz data. Each column spans all bands, low at the bottom.
  const canvas=$('#cuts'), needle=$('.needle'), scrub=$('#scrub'), probe=$('#probe');
  let mapWay=null, keepEditor=false;
  function attenuation(way,b,r){
    return way==='untouched'?0:way==='ducked'?D.duckDb:data.charCodeAt(planeSize*2+b*R+r)/D.cut.scale;
  }
  function drawMap(way){
    if(way===mapWay)return;
    mapWay=way;
    canvas.width=R;canvas.height=B;
    const g=canvas.getContext('2d'),image=g.createImageData(R,B);
    const colors=[[18,16,32],[85,72,188],[189,112,244],[255,207,255]];
    for(let b=0;b<B;b++){
      for(let r=0;r<R;r++){
        const level=attenuation(way,b,r), scaled=3*Math.min(1,level/Math.max(D.duckDb,D.settings?.depth||21.8))**.79;
        const low=Math.min(2,Math.floor(scaled)),frac=scaled-low,base=4*((B-b-1)*R+r);
        for(let i=0;i<3;i++)image.data[base+i]=colors[low][i]*(1-frac)+colors[low+1][i]*frac;
        image.data[base+3]=255;
      }
    }
    g.putImageData(image,0,0);
    canvas.setAttribute('aria-label',{
      untouched:'Original mix. No reduction anywhere on the track.',
      ducked:'Fader down. The entire '+desc.bed.toLowerCase()+' track is '+D.duckDb.toFixed(1)+' dB lower throughout the recording.',
      andrum:'Andrum. Reductions in the '+desc.bed.toLowerCase()+' track follow the '+desc.key.toLowerCase()+'.'
    }[way]);
  }
  function inspect(e){
    const rect=scrub.getBoundingClientRect();
    const x=Math.min(1,Math.max(0,(e.clientX-rect.left)/rect.width));
    const y=Math.min(1,Math.max(0,(e.clientY-rect.top)/rect.height));
    const b=Math.round((1-y)*(B-1)),r=Math.round(x*(R-1)),hz=D.f0*(2**(b/D.perOctave));
    const drop=attenuation(mapWay,b,r);
    probe.hidden=false;
    probe.textContent=clock(x*D.loop)+' · '+Math.round(hz)+' Hz · '+(drop>0?'−':'')+drop.toFixed(1)+' dB';
    probe.style.left=Math.max(4,Math.min(rect.width-probe.offsetWidth-5,x*rect.width-probe.offsetWidth/2))+'px';
    probe.style.top=y<.29?'73%':'6%';
  }
  // Preview drags on both timelines. Only seek on release so scrolling past the map
  // never starts playback and a single swipe cannot restart the audio dozens of times.
  const bounded=t=>Math.max(0,Math.min(D.loop-.01,t));
  for(const slider of [seek,scrub]){
    const position=e=>{
      const rect=slider.getBoundingClientRect();
      return bounded((e.clientX-rect.left)*D.loop/rect.width);
    };
    slider.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||drag)return;
      e.preventDefault();
      slider.focus({preventScroll:true});
      slider.setPointerCapture(e.pointerId);
      drag={pointer:e.pointerId,time:position(e)};
      if(slider===scrub)inspect(e);
      progress(true);
    };
    slider.onpointermove=e=>{
      if(slider===scrub&&e.isPrimary)inspect(e);
      if(drag?.pointer!==e.pointerId)return;
      drag.time=position(e);
      progress(true);
    };
    slider.onpointerup=e=>{
      if(drag?.pointer!==e.pointerId)return;
      drag=null;
      if(e.pointerType==='touch')probe.hidden=true;
      player.seek(position(e));
      if(slider===scrub)player.play();
    };
    slider.onpointercancel=slider.onlostpointercapture=e=>{
      if(drag?.pointer!==e.pointerId)return;
      drag=null;
      probe.hidden=true;
      progress(true);
    };
    slider.oninput=()=>{if(!drag)player.seek(bounded(slider.valueAsNumber));};
    slider.setAttribute('aria-keyshortcuts','Space Enter ArrowRight ArrowLeft');
    slider.onkeydown=e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||drag)return;
      if(e.key===' '||e.key==='Enter'){
        e.preventDefault();
        if(!e.repeat)player.toggle();
        return;
      }
      const direction={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
      if(direction){
        e.preventDefault();
        player.seek(bounded(player.time()+direction*(e.shiftKey?5:1)));
      }
    };
  }
  scrub.onpointerleave=()=>{probe.hidden=true;};
  function showSpectrum(){
    const active=player.playing&&!keepEditor&&!motion.matches;
    topButton.classList.toggle('tracking',active);
    topButton.setAttribute('aria-label',active?'Show the plug-in instead of the live spectrum':'See the Andrum 1.12.1 interface in motion');
  }
  topButton.onclick=()=>{
    if(topButton.classList.contains('tracking')){keepEditor=true;showSpectrum();return;}
    enlarge('film');
  };

  function plane(n,alpha) {
    const a=Float32Array.from({length:planeSize},(_,i)=>data.charCodeAt(planeSize*n+i)/(n===2?D.cut.scale:D.level.scale)-(n===2?0:D.level.offset));
    for(let b=0;b<B;b++){
      let last=a[(b+1)*R-1];
      for(let j=0;j<2;j++)for(let r=b*R;r<(b+1)*R;r++){last+=alpha*(a[r]-last);if(j)a[r]=last;}
    }
    return a;
  }
  function spectrum(pos,way) {
    if(!graphVisible||keepEditor||!player.playing||motion.matches)return;
    const [g,w,h]=surface(graph);if(!w)return;
    const row=pos*D.rate,r=Math.floor(row)%R,k=row-Math.floor(row);
    function at(plane,i){return plane[i*R+r]*(1-k)+plane[i*R+(r+1)%R]*k;}
    const y=db=>Math.min(h,Math.max(3,(D.view.top-db)*.93*h/(D.view.top-D.view.floor)+6));
    for(let i=0;i<B;i++){
      const level=at(music,i);
      points[0][i]=y(level);points[1][i]=y(level-(way==='ducked'?D.duckDb:way==='andrum'?at(cut,i):0));points[2][i]=y(at(voice,i));
    }
    const step=w/(B-1);
    function path(a) {
      g.beginPath();g.moveTo(0,a[0]);
      for(let i=1;i<B-1;i++)g.quadraticCurveTo(i*step,a[i],(i+.5)*step,(a[i]+a[i+1])*.5);
      g.lineTo(w,a[B-1]);
    }
    g.strokeStyle='#ffffff0f';g.lineWidth=1;
    for(const hz of [20,100,500,2000,8000,16000]){const x=w*D.perOctave*Math.log2(hz/D.f0)/(B-1);g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke();}
    function trace(pts,base,top,edge,weight){
      path(pts);
      g.strokeStyle=edge;g.lineWidth=weight;g.stroke();
      if(top){
        g.lineTo(w,h);g.lineTo(0,h);g.closePath();const fill=g.createLinearGradient(0,0,0,h);
        fill.addColorStop(0,top);fill.addColorStop(1,base);g.fillStyle=fill;g.fill();
      }
    }
    if(way!=='untouched')trace(points[0],'#aa308009','#ff81e350','#ef91ed',1.3);
    const grad=g.createLinearGradient(0,0,w,0);grad.addColorStop(0,'#727bff');grad.addColorStop(.5,'#c29dff');grad.addColorStop(1,'#f089ff');
    trace(points[1],'#251a4925','#a066ffbd',grad,2.4);
    trace(points[2],null,null,'#f5eaff',1.85);
  }
  let waveformLayer;
  function transport(t,refresh=false){
    const [g,w,h]=surface(wave);
    if(!w)return;
    if(!waveformLayer||waveformLayer.width!==wave.width||waveformLayer.height!==wave.height){
      waveformLayer=document.createElement('canvas');
      waveformLayer.width=wave.width; waveformLayer.height=wave.height;
      const paint=waveformLayer.getContext('2d'),px=wave.width/w;
      paint.scale(px,px);
      const n=Math.floor(w/3.3);
      paint.fillStyle='#eee';
      for(let i=0;i<n;i++){
        const peak=D.wave[Math.floor(i*D.wave.length/n)]/255;
        const sz=Math.max(2,peak*h);paint.fillRect(i*w/n,(h-sz)/2,1.9,sz);
      }
    }
    g.drawImage(waveformLayer,0,0,w,h);
    g.globalCompositeOperation='source-in';const gradient=g.createLinearGradient(0,0,w,0);
    gradient.addColorStop(0,'#847fff');gradient.addColorStop(.6,'#b283ff');gradient.addColorStop(1,'#df96fa');
    g.fillStyle=gradient;g.fillRect(0,0,w,h);g.globalCompositeOperation='source-over';
    const x=t/D.loop*w;
    if(t>0){g.globalCompositeOperation='source-atop';g.fillStyle='#09081399';g.fillRect(x,0,w-x,h);g.globalCompositeOperation='source-over';g.fillStyle='#fff';g.fillRect(x,0,1.5,h);}
  }
  function showDock(){dock.hidden=playerVisible||readingsVisible||(!played&&!player.loading);}
  function progress(refresh) {
    const now=player.time(),t=drag?.time??now;
    if(player.playing&&player.passage!==shownWay){
      render(player.state);
      return;
    }
    const secs=Math.floor(t);
    if(!refresh&&motion.matches&&Math.floor(previousTime)===secs)return;
    if(refresh||Math.floor(previousTime)!==secs){
      $('#elapsed').textContent=clock(secs);
      scrub.setAttribute('aria-valuetext',secs+' of '+Math.floor(D.loop)+' seconds');
      seek.setAttribute('aria-valuetext',secs+' of '+Math.floor(D.loop)+' seconds');
    }
    previousTime=t;
    seek.value=t; scrub.value=t;

    needle.style.left=(100*t/D.loop)+'%';
    if(playerVisible || refresh)transport(t,refresh);
    if(!motion.matches)spectrum(now,shownWay);
  }
  function loop(){
    if(!player.playing)return;
    progress(false);
    cancelAnimationFrame(frame);frame=requestAnimationFrame(loop);
  }
  function setTour(on){
    if(tour.getAttribute('aria-pressed')===String(on))return;
    tour.setAttribute('aria-pressed',on);
    tour.lastChild.textContent=on?' Stop comparison':' Compare the same phrase';
  }
  function setPlay(b,on){$('use',b).setAttribute('href',on?'#i-pause':'#i-play');}
  function render(s) {
    shownWay=s.way;
    setTour(s.comparing);
    if(s.playing)played=true;
    if(!s.playing)keepEditor=false;
    showSpectrum();
    // Original has no cuts. Show where the processor would make room, explicitly labeled.
    drawMap(s.way==='untouched'?'andrum':s.way);
    $('#map-title').textContent=s.way==='ducked'?'Fader reduction':desc.map;
    all('[data-way]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.way===s.way));
    all('[data-hear]').forEach(b=>{
      const sel=b.dataset.hear===s.way;
      const [clarity,level]=all('b',b);
      b.setAttribute('aria-pressed',sel);setPlay(b,sel&&(s.playing||s.loading));
      const action=sel&&s.loading?'Cancel loading ':sel&&s.playing?'Pause ':'Play ';
      b.setAttribute('aria-label',action+ways[b.dataset.hear]+', clarity '+clarity.textContent+', '+desc.bed+' level '+level.textContent);
    });
    all('[data-play]').forEach(b=>{setPlay(b,s.playing||s.loading);b.setAttribute('aria-label',s.loading?'Cancel loading':s.playing?'Pause demo':'Play demo');});
    $('.mode').textContent=ways[s.way];
    if($('#explain').textContent!==desc[s.way])$('#explain').textContent=desc[s.way];
    const status=s.comparing&&s.playing?(1+Object.keys(ways).indexOf(s.way))+' of 3':
      s.loading?'Loading audio…':s.error?'Playback failed':s.playing?'Playing':played?'Paused':'Ready';
    const label=status+' · '+ways[s.way];
    if($('#status').textContent!==label)$('#status').textContent=label;
    $('.error').hidden=!s.error;$('.error').textContent=s.error||'';
    progress(true);showDock();
    cancelAnimationFrame(frame);if(s.playing)frame=requestAnimationFrame(loop);
  }
  all('[data-way]').forEach(b=>b.onclick=()=>player.setWay(b.dataset.way));
  all('[data-hear]').forEach(b=>b.onclick=()=>{
    if(shownWay===b.dataset.hear&&(player.playing||player.loading))player.pause();
    else {player.setWay(b.dataset.hear);player.play();}
  });
  all('[data-play]').forEach(b=>b.onclick=()=>player.toggle());
  $('#stop').onclick=e=>{
    played=false;
    player.pause();
    player.seek(0);
    if(e.detail===0)$('.transport [data-play]').focus();
  };
  tour.onclick=()=>{
    if(player.phrase)player.pause();
    else player.compare(desc.cue,desc.phrase);
  };
  if('IntersectionObserver' in window){
    new IntersectionObserver(([e])=>{readingsVisible=e.isIntersecting;showDock();},{rootMargin:'-70px 0px -110px 0px'}).observe($('.readings'));
    new IntersectionObserver(([e])=>{graphVisible=e.isIntersecting;if(graphVisible)progress(true);}).observe(graph);
    new IntersectionObserver(([e])=>{playerVisible=e.isIntersecting;showDock();if(playerVisible)progress(true);},{rootMargin:'-70px 0px 0px'}).observe($('.transport'));
  }
  motion.addEventListener?.('change',()=>{video.loop=!motion.matches;showSpectrum();progress(true);});
  let resize;
  window.addEventListener('resize',()=>{cancelAnimationFrame(resize);resize=requestAnimationFrame(()=>{alignStage();progress(true);});});
  alignStage();selectDemo(Object.keys(descriptions)[0],false);
  phone();
  function phone() {
    var ua = navigator.userAgent || "";
    var handheld = /iPhone|iPod|iPad|Android/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    var send = document.querySelector("[data-an-send]");
    var link = send && send.querySelector("[data-an-send-link]"), i;
    if (!handheld || !link) return;
    send.hidden = false;
    var solid = document.querySelectorAll("[data-downloads] .btn--solid");
    for (i = 0; i < solid.length; i++) { solid[i].classList.remove("btn--solid"); solid[i].classList.add("btn--line"); }
    // The address that is sent: the download on this page. An ad's campaign names travel with it (as they do
    // with an order, see store.js), so a download or an order on the computer still shows which ad it came from.
    var page;
    try {
      page = new URL("https://davidhjalmarlindberg.com/andrum/");
      var q = new URLSearchParams(window.location.search), keys = ["utm_source", "utm_campaign", "utm_content", "utm_term"];
      for (i = 0; i < keys.length; i++) { var v = q.get(keys[i]); if (v) page.searchParams.set(keys[i], v.slice(0, 120)); }
      page.searchParams.set("utm_medium", "sent-from-phone");
      page.hash = "download";
    } catch (e) { return; }                      // the link in the page as it is
    var subject = "Andrum: the free 7-day trial", text = "Download Andrum on your Mac or Windows computer:";
    link.href = "mailto:?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(text + "\n" + page.href);
    link.addEventListener("click", function (e) {
      if (!navigator.share) return;                                            // the mail app
      e.preventDefault();
      navigator.share({ title: subject, text: text, url: page.href }).catch(function (err) {
        if (!err || err.name !== "AbortError") window.location.href = link.href;  // sharing isn't allowed here: the mail app
      });
    });
  }

})();
