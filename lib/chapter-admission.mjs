/** One-shot below-fold chapter admission. Ordinary broadband keeps the original
 * viewport margin and post-intro idle warm-up. A visitor explicitly saving data
 * only loads a chapter actually on screen or requested by its own deep link. */
export function limitedConnection(info) {
  return info?.saveData === true || info?.effectiveType === "2g" || info?.effectiveType === "slow-2g";
}
export function watchChapter(element, {preloadMargin, premountDelay, introDone}, mount) {
  const doc=element.ownerDocument, win=doc.defaultView;
  if(!win) return ()=>{};
  const connection=()=>win.navigator?.connection;
  let done=false, observer=null, timeout=null, idle=null, frame=null, generation=0, scrollFallback=false;
  const onScreen=()=>{const r=element.getBoundingClientRect();return r.bottom>0&&r.top<win.innerHeight};
  const targeted=()=>Boolean(element.id)&&win.location.hash==="#"+element.id;
  // A deliberate far anchor on an ordinary connection needs the measured
  // layout of its preceding chapters too. The request is scoped to the
  // selected hash, and never defeats explicit Save-Data/2G settings.
  const requestedPrefix=()=>!limitedConnection(connection())&&
    Boolean(win.location.hash)&&element.getAttribute?.("data-anchor-prefix")===win.location.hash;
  function cancel(){
    ++generation;
    try{observer?.disconnect()}catch{}observer=null;
    if(timeout!==null)win.clearTimeout(timeout);timeout=null;
    if(idle!==null)win.cancelIdleCallback?.(idle);idle=null;
    if(frame!==null)win.cancelAnimationFrame(frame);frame=null;
    if(scrollFallback){win.removeEventListener("scroll",fallbackScroll);win.removeEventListener("resize",fallbackScroll);scrollFallback=false}
  }
  const source=connection();
  function cleanup(){
    cancel();
    source?.removeEventListener?.("change",configure);
    doc.removeEventListener("visibilitychange",configure);
    win.removeEventListener("hashchange",onHash);
    win.removeEventListener("portfolio:chapter-request",onRequest);
  }
  function show(){
    if(done||doc.hidden)return;
    done=true;cleanup();mount();
  }
  function onHash(){if(!done&&targeted())show()}
  function onRequest(){if(!done&&(targeted()||requestedPrefix()))show()}
  function fallbackScroll(){
    if(done||doc.hidden||frame!==null)return;
    frame=win.requestAnimationFrame(()=>{frame=null;if(!done&&!doc.hidden&&onScreen())show()});
  }
  function configure(){
    if(done)return;
    cancel();
    if(doc.hidden)return;
    const saving=limitedConnection(connection());
    if(targeted()||requestedPrefix()||onScreen()){show();return}
    if(typeof win.IntersectionObserver==="function"){
      const observerGeneration=generation;
      try {
        observer=new win.IntersectionObserver(entries=>{
          if(done||observerGeneration!==generation||doc.hidden)return;
          if(limitedConnection(connection())!==saving){configure();return}
          if(entries.some(e=>e.target===element&&e.isIntersecting&&e.intersectionRatio>0))show();
        },{threshold:0.01,rootMargin:saving?"0px":preloadMargin});
        observer.observe(element);
      } catch {
        ++generation;
        try{observer?.disconnect()}catch{}observer=null;
      }
    }
    if(!observer){
      scrollFallback=true;
      win.addEventListener("scroll",fallbackScroll,{passive:true});
      win.addEventListener("resize",fallbackScroll,{passive:true});
    }
    if(saving||!introDone||premountDelay===undefined)return;
    const gen=generation;
    const warm=()=>{
      if(done||gen!==generation||doc.hidden)return;
      if(limitedConnection(connection())){configure();return}
      show();
    };
    timeout=win.setTimeout(()=>{
      timeout=null;
      if(done||gen!==generation||doc.hidden)return;
      if(limitedConnection(connection())){configure();return}
      if(typeof win.requestIdleCallback==="function")idle=win.requestIdleCallback(warm,{timeout:2000});
      else warm();
    },premountDelay);
  }
  source?.addEventListener?.("change",configure);
  doc.addEventListener("visibilitychange",configure);
  win.addEventListener("hashchange",onHash);
  win.addEventListener("portfolio:chapter-request",onRequest);
  configure();
  return ()=>{done=true;cleanup()};
}
