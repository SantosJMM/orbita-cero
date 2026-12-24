import {ids,mountView} from './reactive-view.mjs?v=1';

export function mountCellsView(root){
 return mountView(root,{
 text:ids('cellPairStatus','cellLiveTitle','cellPairTitle','cellPairOpen','cellOnlineHelp','cellLabStatus','cellFlightHint','cellHullInfo','cellWeaponInfo','cellAdmissionText','cellLabNode','cellAuthority','cellEvents','cellRetries','cellLeaveFlight'),
 hidden:ids('cellStart','cellOnlineSetup','cellManualSetup','cellHome','cellLeaveFlight','cellDropAtCommit','cellDisconnect','cellResend','cellRetries','cellCreateLink','cellJoinArmed','cellFitting','cellFlightHint','cellAdmission','cellCrew','cellInviteBox','cellResumeFlights'),
 disabled:ids('cellLeaveFlight','cellStart','cellDropAtCommit','cellDisconnect','cellResend','cellOffer','cellAnswer','cellAccept','cellCreateLink','cellJoinArmed','cellWeapon'),
 });
}
