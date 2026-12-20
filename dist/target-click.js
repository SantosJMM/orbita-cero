// The browser decides what counts as a double-click (including the user's
// OS timing). Canvas is one DOM element, so also require the same entity/life.
export function targetClick(previous,{key,count},selected){
 const repeated=previous?.key===key&&count===previous.count+1;
 const kind=repeated&&count>2?'ignore':
  repeated&&count===2?'attack':
  selected?'clear':'lock';
 return {kind,previous:{key,count}};
}
