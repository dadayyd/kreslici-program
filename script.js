(() => {
  // DOM
  const canvas = document.getElementById('canvas');
  const overlay = document.getElementById('overlay');
  const ctx = canvas.getContext('2d');
  const octx = overlay.getContext('2d');
  const colorInput = document.getElementById('color');
  const sizeInput = document.getElementById('size');
  const sizeVal = document.getElementById('sizeVal');
  const eraserBtn = document.getElementById('eraser');
  const clearBtn = document.getElementById('clear');
  const undoBtn = document.getElementById('undo');
  const redoBtn = document.getElementById('redo');
  const downloadBtn = document.getElementById('download');
  const colorHistoryEl = document.getElementById('colorHistory');
  const bgChoice = document.getElementById('bgChoice');
  const bgColor = document.getElementById('bgColor');
  const canvasW = document.getElementById('canvasW');
  const canvasH = document.getElementById('canvasH');
  const applySize = document.getElementById('applySize');
  const toolButtons = document.querySelectorAll('.tool');

  // State
  let drawing = false;
  let erasing = false;
  let lastX = 0, lastY = 0;
  let startX = 0, startY = 0;
  let currentTool = 'brush';
  let history = [];
  let redoStack = [];
  const MAX_HISTORY = 100;
  const COLOR_HISTORY_SIZE = 8;
  let colorHistory = [];

  // Setup
  function setCanvasSize(w,h) {
    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    tmp.getContext('2d').drawImage(canvas, 0, 0, w, h);
    canvas.width = w; canvas.height = h;
    overlay.width = w; overlay.height = h;
    ctx.drawImage(tmp, 0, 0);
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  octx.lineCap = 'round';
  octx.lineJoin = 'round';

  // History
  function pushHistory() {
    try {
      if (history.length >= MAX_HISTORY) history.shift();
      history.push(ctx.getImageData(0,0,canvas.width,canvas.height));
      redoStack.length = 0;
      updateButtons();
    } catch (e) { console.warn(e); }
  }
  function updateButtons() {
    undoBtn.disabled = history.length <= 1;
    redoBtn.disabled = redoStack.length === 0;
  }
  function undo() {
    if (history.length <= 1) return;
    const cur = history.pop();
    redoStack.push(cur);
    const prev = history[history.length-1];
    ctx.putImageData(prev,0,0);
    updateButtons();
  }
  function redo() {
    if (redoStack.length === 0) return;
    const next = redoStack.pop();
    ctx.putImageData(next,0,0);
    history.push(next);
    updateButtons();
  }

  // Color history
  function addColorToHistory(hex) {
    colorHistory = colorHistory.filter(c=>c!==hex);
    colorHistory.unshift(hex);
    if (colorHistory.length>COLOR_HISTORY_SIZE) colorHistory.pop();
    renderColorHistory();
  }
  function renderColorHistory() {
    colorHistoryEl.innerHTML = '';
    colorHistory.forEach(c => {
      const d = document.createElement('div');
      d.className = 'swatch'; d.style.background = c;
      d.title = c;
      d.addEventListener('click', ()=>{ colorInput.value = c; addColorToHistory(c); });
      colorHistoryEl.appendChild(d);
    });
  }

  // Utilities
  function getPos(e) {
    const rect = canvas.getBoundingClientRect();
    if (e.touches && e.touches.length) return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function setTool(tool) {
    currentTool = tool;
    toolButtons.forEach(b=>b.classList.toggle('active', b.dataset.tool===tool));
    // eyepicker should have pointer events
    overlay.style.pointerEvents = (tool==='eyedropper') ? 'auto' : 'none';
    erasing = (tool==='eraser');
    eraserBtn.textContent = erasing ? 'Guma (ON)' : 'Guma';
  }

  // Drawing
  function start(e) {
    e.preventDefault();
    const p = getPos(e);
    startX = p.x; startY = p.y;
    lastX = p.x; lastY = p.y;
    if (currentTool==='brush' || currentTool==='eraser') {
      drawing = true;
      ctx.beginPath();
      ctx.moveTo(p.x,p.y);
    } else if (currentTool==='fill') {
      pushHistory();
      floodFill(Math.floor(p.x), Math.floor(p.y), hexToRgba(colorInput.value));
      pushHistory();
    } else if (currentTool==='eyedropper') {
      const px = ctx.getImageData(Math.floor(p.x), Math.floor(p.y),1,1).data;
      const hex = rgbToHex(px[0],px[1],px[2]);
      colorInput.value = hex; addColorToHistory(hex);
      setTool('brush');
    } else {
      // shapes: start drawing preview
      drawing = true;
    }
  }

  function move(e) {
    if (!drawing && !(currentTool==='brush' || currentTool==='eraser')) return;
    e.preventDefault();
    const p = getPos(e);
    if (currentTool==='brush' || currentTool==='eraser') {
      ctx.lineWidth = parseInt(sizeInput.value,10);
      ctx.strokeStyle = colorInput.value;
      ctx.globalCompositeOperation = (erasing || currentTool==='eraser') ? 'destination-out' : 'source-over';
      // smooth line using quadratic curve
      const midX = (lastX + p.x)/2;
      const midY = (lastY + p.y)/2;
      ctx.quadraticCurveTo(lastX, lastY, midX, midY);
      ctx.stroke();
      lastX = p.x; lastY = p.y;
    } else {
      // preview shapes on overlay
      octx.clearRect(0,0,overlay.width,overlay.height);
      octx.lineWidth = parseInt(sizeInput.value,10);
      octx.strokeStyle = colorInput.value;
      octx.globalCompositeOperation = 'source-over';
      if (currentTool==='line') {
        octx.beginPath(); octx.moveTo(startX,startY); octx.lineTo(p.x,p.y); octx.stroke();
      } else if (currentTool==='rect') {
        octx.strokeRect(startX, startY, p.x-startX, p.y-startY);
      } else if (currentTool==='circle') {
        const rx = (p.x-startX), ry = (p.y-startY);
        const r = Math.sqrt(rx*rx+ry*ry);
        octx.beginPath(); octx.arc(startX,startY,r,0,Math.PI*2); octx.stroke();
      }
    }
  }

  function end(e) {
    if (!drawing) return;
    e.preventDefault();
    const p = getPos(e);
    if (currentTool==='brush' || currentTool==='eraser') {
      drawing = false; ctx.closePath(); pushHistory(); ctx.globalCompositeOperation='source-over';
    } else if (['line','rect','circle'].includes(currentTool)) {
      // commit shape from overlay to main canvas
      octx.clearRect(0,0,overlay.width,overlay.height);
      ctx.save();
      ctx.lineWidth = parseInt(sizeInput.value,10);
      ctx.strokeStyle = colorInput.value;
      if (currentTool==='line') { ctx.beginPath(); ctx.moveTo(startX,startY); ctx.lineTo(p.x,p.y); ctx.stroke(); }
      else if (currentTool==='rect') { ctx.strokeRect(startX,startY,p.x-startX,p.y-startY); }
      else if (currentTool==='circle') { const rx = (p.x-startX), ry=(p.y-startY); const r=Math.sqrt(rx*rx+ry*ry); ctx.beginPath(); ctx.arc(startX,startY,r,0,Math.PI*2); ctx.stroke(); }
      ctx.restore();
      drawing = false; pushHistory();
    }
  }

  // Flood fill (non-recursive)
  function floodFill(startX, startY, fillColor) {
    const w = canvas.width, h = canvas.height;
    const img = ctx.getImageData(0,0,w,h);
    const data = img.data;
    const stack = [[startX, startY]];
    const targetIdx = (startY*w + startX)*4;
    const targetColor = [data[targetIdx], data[targetIdx+1], data[targetIdx+2], data[targetIdx+3]];
    const fillR = fillColor[0], fillG = fillColor[1], fillB = fillColor[2], fillA = fillColor[3];
    if (targetColor[0]===fillR && targetColor[1]===fillG && targetColor[2]===fillB && targetColor[3]===fillA) return;
    const inBounds = (x,y)=> x>=0 && x<w && y>=0 && y<h;
    while (stack.length) {
      const [x,y] = stack.pop();
      let idx = (y*w + x)*4;
      if (!inBounds(x,y)) continue;
      if (data[idx]===targetColor[0] && data[idx+1]===targetColor[1] && data[idx+2]===targetColor[2] && data[idx+3]===targetColor[3]) {
        data[idx]=fillR; data[idx+1]=fillG; data[idx+2]=fillB; data[idx+3]=fillA;
        stack.push([x+1,y]); stack.push([x-1,y]); stack.push([x,y+1]); stack.push([x,y-1]);
      }
    }
    ctx.putImageData(img,0,0);
  }

  // Helpers
  function hexToRgba(hex) {
    const bigint = parseInt(hex.slice(1),16);
    return [ (bigint>>16)&255, (bigint>>8)&255, bigint&255, 255 ];
  }
  function rgbToHex(r,g,b){ return '#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join(''); }

  // UI hooks
  sizeVal.textContent = sizeInput.value;
  sizeInput.addEventListener('input', ()=> sizeVal.textContent = sizeInput.value);

  eraserBtn.addEventListener('click', ()=> setTool('eraser'));
  clearBtn.addEventListener('click', ()=> { pushHistory(); ctx.clearRect(0,0,canvas.width,canvas.height); pushHistory(); });
  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);
  downloadBtn.addEventListener('click', ()=>{ const link=document.createElement('a'); link.download='drawing.png'; link.href=canvas.toDataURL('image/png'); link.click(); });

  // tool buttons
  toolButtons.forEach(b=>b.addEventListener('click', ()=> setTool(b.dataset.tool)));

  // background choice
  bgChoice.addEventListener('change', ()=> { bgColor.style.display = bgChoice.value==='color' ? 'inline-block' : 'none'; });
  bgColor.addEventListener('input', ()=>{});
  applySize.addEventListener('click', ()=>{
    const w = parseInt(canvasW.value,10) || canvas.width;
    const h = parseInt(canvasH.value,10) || canvas.height;
    // preserve content
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
    const tctx = tmp.getContext('2d');
    // background
    if (bgChoice.value==='white') { tctx.fillStyle='#fff'; tctx.fillRect(0,0,w,h); }
    else if (bgChoice.value==='color') { tctx.fillStyle=bgColor.value; tctx.fillRect(0,0,w,h); }
    tctx.drawImage(canvas,0,0,w,h);
    canvas.width = w; canvas.height = h; overlay.width = w; overlay.height = h;
    ctx.drawImage(tmp,0,0);
    pushHistory();
  });

  // canvas pointer events
  canvas.addEventListener('mousedown', start);
  canvas.addEventListener('mousemove', move);
  window.addEventListener('mouseup', end);
  canvas.addEventListener('touchstart', start, {passive:false});
  canvas.addEventListener('touchmove', move, {passive:false});
  window.addEventListener('touchend', end);

  // eyedropper preview on overlay
  overlay.addEventListener('click', (e)=>{
    if (currentTool!=='eyedropper') return;
    const p = getPos(e);
    const px = ctx.getImageData(Math.floor(p.x), Math.floor(p.y),1,1).data;
    const hex = rgbToHex(px[0],px[1],px[2]);
    colorInput.value = hex; addColorToHistory(hex); setTool('brush');
  });

  // keyboard shortcuts
  window.addEventListener('keydown', (e)=>{
    if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z') { e.preventDefault(); undo(); }
    if ((e.ctrlKey||e.metaKey) && (e.key.toLowerCase()==='y' || (e.shiftKey && e.key.toLowerCase()==='z'))) { e.preventDefault(); redo(); }
    if (e.key.toLowerCase()==='b') setTool('brush');
    if (e.key.toLowerCase()==='l') setTool('line');
    if (e.key.toLowerCase()==='r') setTool('rect');
    if (e.key.toLowerCase()==='c') setTool('circle');
    if (e.key.toLowerCase()==='f') setTool('fill');
    if (e.key.toLowerCase()==='i') setTool('eyedropper');
    if (e.key.toLowerCase()==='e') setTool('eraser');
  });

  // initialize
  function init(){
    history = []; redoStack = []; pushHistory(); updateButtons();
    addColorToHistory(colorInput.value);
    setTool('brush');
  }
  init();
})();
