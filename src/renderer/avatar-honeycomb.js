// Centers are relative to the viewport. Negative edges indicate scrollable overflow.
function layoutHoneycomb(count, width, height) {
  if (!count) return [];
  const columns = Math.min(6, count <= 3 ? count : Math.ceil(Math.sqrt(count * 1.25)));
  const rows = [];
  for (let left = count; left > 0;) {
    const capacity = columns - (count > columns && rows.length % 2 === 0 ? 1 : 0);
    rows.push(Math.min(left, capacity));
    left -= rows.at(-1);
  }
  const pitch = Math.max(72, Math.min(96, (width - 24) / columns, (height - 24) / (1 + .88 * (rows.length - 1))));
  const diameter = Math.floor(pitch * .84);
  const points = [];
  for (const [row,length] of rows.entries()) {
    // Keep the stagger even when the last row is incomplete.
    const offset = row && (length % 2 === rows[row-1] % 2) ? -.5 : 0;
    for (let column=0; column<length; column++) {
      points.push({
        x:width/2 + (column - (length-1)/2 + offset) * pitch,
        y:height/2 + (row - (rows.length-1)/2) * pitch * .88,
        diameter
      });
    }
  }
  return points;
}

function bindHoneycomb(grid, label) {
  const cards = [...grid.querySelectorAll('.operator-card')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let points = [];
  let selected;
  let pan;
  let frame = 0;
  let dragged = false;
  let width = 0, height = 0;
  const field = document.createElement('div');
  field.className = 'honeycomb-field';
  field.append(...cards);
  grid.append(field);

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    pan = null;
    grid.classList.remove('dragging');
  }
  function highlight(target) {
    if (selected === target) return;
    selected = target;
    label.textContent = target?.getAttribute('aria-label') || '';
    const center = points[cards.indexOf(target)];
    for (const [i,card] of cards.entries()) {
      card.classList.toggle('magnified',card === target);
      const art = card.querySelector('.operator-art');
      art.style.transform = '';
      if (!center || motion.matches) continue;
      const p = points[i];
      const dx = p.x-center.x, dy = p.y-center.y;
      const distance = Math.hypot(dx,dy);
      const room = Math.min(p.x-grid.scrollLeft,width-p.x+grid.scrollLeft,p.y-grid.scrollTop,height-p.y+grid.scrollTop);
      if (card === target) {
        art.style.transform = `scale(${Math.max(1,Math.min(1.39,(room-3)*2/p.diameter))})`;
      } else if (distance < p.diameter*1.42) {
        const push = Math.max(0,Math.min(7,room-p.diameter/2-2));
        art.style.transform = `translate(${dx/distance*push}px,${dy/distance*push}px)`;
      }
    }
  }
  function layout() {
    if (!grid.clientWidth || !grid.clientHeight || (width === grid.clientWidth && height === grid.clientHeight)) return;
    stop();
    highlight(null);
    width = grid.clientWidth;
    height = grid.clientHeight;
    points = layoutHoneycomb(cards.length,width,height);
    const extraX = Math.max(0,...points.map(p=>Math.abs(p.x-width/2)+p.diameter/2+16-width/2));
    const extraY = Math.max(0,...points.map(p=>Math.abs(p.y-height/2)+p.diameter/2+16-height/2));
    field.style.width = `${width+2*extraX}px`;
    field.style.height = `${height+2*extraY}px`;
    for (const [i,p] of points.entries()) {
      p.x += extraX;
      p.y += extraY;
      Object.assign(cards[i].style,{left:`${p.x-p.diameter/2}px`,top:`${p.y-p.diameter/2}px`,width:`${p.diameter}px`,height:`${p.diameter}px`});
    }
    grid.scrollTo(extraX,extraY);
    if (grid.contains(document.activeElement)) focusCard(document.activeElement);
  }
  function focusCard(card) {
    if (!cards.includes(card)) return;
    for (const item of cards) item.tabIndex = item === card ? 0 : -1;
    card.scrollIntoView({block:'nearest',inline:'nearest'});
    highlight(card);
  }
  const events = new AbortController();
  const on = (element,type,listener,capture=false) => element.addEventListener(type,listener,{signal:events.signal,capture});
  cards.forEach((card,i)=>{ card.tabIndex = i ? -1 : 0; });
  on(grid,'focusin',event=>focusCard(event.target));
  on(grid,'focusout',()=>highlight(null));
  on(grid,'pointerleave',()=>highlight(grid.querySelector(':focus-visible')));
  on(grid,'keydown',event=>{
    const direction = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
    const origin = points[cards.indexOf(event.target)];
    if (!direction || !origin) return;
    event.preventDefault();
    stop();
    let best = Infinity, next;
    for (const [index,p] of points.entries()) {
      const dx=p.x-origin.x, dy=p.y-origin.y;
      const along = dx*direction[0] + dy*direction[1];
      const across = Math.abs(dx*direction[1]-dy*direction[0]);
      if (along > across && along+across < best) {
        best = along+across;
        next = cards[index];
      }
    }
    next?.focus({preventScroll:true});
  });
  on(grid,'pointerdown',event=>{
    if (!event.isPrimary || event.button !== 0) return;
    stop();
    dragged = false;
    pan = {id:event.pointerId, x:event.clientX,y:event.clientY,time:event.timeStamp,vx:0,vy:0};
  });
  on(grid,'pointermove',event=>{
    const target = event.target.closest('.operator-card');
    if (!pan) return highlight(target);
    if (event.pointerId !== pan.id) return;
    const dx = pan.x-event.clientX, dy = pan.y-event.clientY;
    if (!dragged && Math.hypot(dx,dy)<=6) return;
    if (!dragged) {
      dragged = true;
      grid.setPointerCapture(event.pointerId);
      grid.classList.add('dragging');
      highlight(null);
    }
    grid.scrollBy(dx,dy);
    const dt = Math.max(8,event.timeStamp-pan.time);
    Object.assign(pan,{x:event.clientX,y:event.clientY,time:event.timeStamp,vx:dx/dt,vy:dy/dt});
  });
  on(grid,'click',event=>{
    if (dragged && event.detail) {
      event.preventDefault();
      event.stopPropagation();
    }
    dragged = false;
  },true);
  on(window,'pointerup',event=>{
    if (!pan || event.pointerId !== pan.id) return;
    const {vx,vy,time} = pan;
    stop();
    if (!dragged || motion.matches || event.timeStamp-time>80) return;
    const start = performance.now();
    let last = start;
    function coast(now) {
      const factor = Math.exp(-(now-start)/85) * (now-last);
      const {scrollLeft,scrollTop} = grid;
      grid.scrollBy(vx*factor,vy*factor);
      last = now;
      if (now-start<300 && (scrollLeft!==grid.scrollLeft || scrollTop!==grid.scrollTop)) frame=requestAnimationFrame(coast);
    }
    frame = requestAnimationFrame(coast);
  });
  on(grid,'wheel',stop);
  on(window,'pointercancel',stop);
  on(window,'blur',stop);
  on(document,'visibilitychange',stop);
  on(motion,'change',()=>{stop();highlight(null);});
  const observer = new ResizeObserver(layout);
  observer.observe(grid);
  layout();
  return {
    suspend() { stop(); highlight(null); },
    destroy() { stop(); observer.disconnect(); events.abort(); }
  };
}
if (typeof module !== 'undefined') module.exports = { layoutHoneycomb };
