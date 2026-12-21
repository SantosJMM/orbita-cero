import {ids,mountView} from './reactive-view.mjs?v=1';

export function mountPairingView(root){
 return mountView(root,{
 text:ids('pairStatus','pairSubmit','pairInputLabel','pairOutputLabel','pairInstructions','pairExit','pairRecentDetails','pairCleanupSummary','pairCleanupCommit','network'),
 hidden:ids('pairOutput','pairEntry','pairChoices','pairResumeLinked','pairApprove','pairCleanup','pairCleanupConfirm','pairExit','pairOnlineGuest','pairManualHost','pairHost','pairGuest','pairStable','pairReplyLink','pairRecentSection','pairSavedSection','pairRecentEmpty','pairRecentCleanup','pairRecentConfirm','pairLink'),
 disabled:ids('pairSubmit','pairCleanupCommit','pairCleanupCancel','pairAccept','pairReject'),
 });
}
