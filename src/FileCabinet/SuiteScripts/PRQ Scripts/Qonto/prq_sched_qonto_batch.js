/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */
define(['N/log', './prq_qonto_transfer_core'], (log, core) => {
  function execute() {
    try {
      core.sendGroupedByLocationBatch();
    } catch (e) {
      log.error('Qonto batch fatal', e);
    }
  }
  return { execute };
});