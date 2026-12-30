// Loaded last: reopen where you left off (or the Overview) and check the backup status.
if (!restorePlace()) {
  phoneStart();
  render();
}
if (me.owner) hqBackupStatus();
else $("hqBackupStatus").remove();
