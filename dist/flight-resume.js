// A resume flag is view state only. It never confers room membership or authority.
export function flightResumeDecision(status,hasCopy){
 if(!status||status.state==='unknown')return 'wait';
 if(status.state!=='known'||!status.member)return 'hangar';
 if(status.paused&&!hasCopy)return 'hangar';
 return status.active||hasCopy?'flight':'wait';
}
