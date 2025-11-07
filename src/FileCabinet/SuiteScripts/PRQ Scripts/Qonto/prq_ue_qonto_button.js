/**
* @NApiVersion 2.1
* @NScriptType UserEventScript
*/
define(['N/runtime', 'N/ui/serverWidget', 'N/search'], (runtime, ui, search) => {
    function beforeLoad(ctx) {
        if (ctx.type !== ctx.UserEventType.VIEW) return;
        var userLang = runtime.getCurrentUser().getPreference({ name: 'LANGUAGE' });
        var buttonLabel = (userLang === 'fr_FR') ? 'Envoi vers Qonto' : 'Send to Qonto';

        const form = ctx.form;
        const rec = ctx.newRecord;

        // Vérifier si la case "transfer Qonto fait" est cochée
        const done = rec.getValue({ fieldId: 'custbody_prq_qonto_transfer_done' });
        if (done) return; // ne pas afficher le bouton si déjà transféré

        // Client Script (même dossier)
        form.clientScriptModulePath = './prq_cs_qonto_button.js';

        // Ajout du bouton si non transféré
        form.addButton({ id: 'custpage_qonto_send', label: buttonLabel, functionName: 'PRQ_QONTO_send()' });
    }
    return { beforeLoad };
});