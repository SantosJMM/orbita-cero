import {ids,mountView} from './reactive-view.mjs?v=1';

export function mountCellsView(root){
 return mountView(root,{
 text:ids('cellPairStatus','cellLiveTitle','cellPairTitle','cellPairOpen','cellOnlineHelp','cellLabStatus','cellFlightHint','cellHullInfo','cellWeaponInfo','cellAdmissionText','cellLabNode','cellAuthority','cellEvents','cellLeaveFlight'),
 hidden:ids('cellLeaveFlight','cellCreateLink','cellJoinArmed','cellFitting','cellFlightHint','cellAdmission','cellCrew','cellInviteBox','cellResumeFlights'),
 disabled:ids('cellLeaveFlight','cellCreateLink','cellJoinArmed','cellWeapon'),
 });
}
