import {ids,mountView} from './reactive-view.mjs?v=1';

export function mountHangarView(root){
 return mountView(root,{
 text:ids('headline','deckIntro','savePilotButton','activePilot','activeId','arrivalTitle','arrivalText','arrivalGame','arrivalPeer','enterFlight','crewStatus','nameError','profileTitle','inviteError','wireStatus','flightTransferStatus','flightNotice','copyNotice','creationStatus'),
 hidden:ids('hangar','pilotDock','deckIntro','profilePanel','abortInvite','returnToCells','arrival','recentSection','rosterEmpty','rosterPrivacy','requestAdmission','enterFlight','copyServerLink','crew','wireStatus'),
 });
}
