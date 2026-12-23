// Presentation-only transient notification. Identical automatic warnings
// (continuous laser, for example) do not keep one notification on screen.
export function createFlightNotice({
 onChange,clock=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout,
 duration=3000,quiet=900,
}){
 let line='',lastRequest=-Infinity,timer=null,generation=0,visible=false;
 function clear(){
  generation++;
  if(timer!==null)cancel(timer);
  timer=null;
  if(visible){visible=false;onChange({line,visible});}
 }
 function show(message){
  if(typeof message!=='string'||!message.trim())return false;
  const now=clock(),duplicate=message===line&&now-lastRequest<quiet;
  lastRequest=now;
  if(duplicate)return false;
  if(timer!==null)cancel(timer);
  line=message;visible=true;
  const token=++generation;
  onChange({line,visible});
  timer=schedule(()=>{
   if(token!==generation)return;
   timer=null;visible=false;onChange({line,visible});
  },duration);
  return true;
 }
 return {show,clear};
}
