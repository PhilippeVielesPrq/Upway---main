/**
* @NApiVersion 2.1
* @NScriptType ClientScript
*/
define(['N/url', 'N/https', 'N/ui/dialog', 'N/currentRecord'], (url, https, dialog, currentRecord) => {
    function pageInit(context) { /* no-op */ }


    function PRQ_QONTO_send() {
        try {
            const rec = currentRecord.get();
            const id = rec.id;
            if (!id) {
                dialog.alert({ title: 'Qonto', message: "Aucun ID de paiement. Enregistrez le record d'abord." });
                return;
            }

            const suiteletUrl = url.resolveScript({
                scriptId: 'customscript_prq_sl_qonto_send',
                deploymentId: 'customdeploy_prq_sl_qonto_send',
                params: { vpId: id }
            });

            dialog.alert({ title: 'Qonto', message: 'Envoi en cours…' });

            const res = https.get({ url: suiteletUrl });
            let msg = 'Transfert terminé.';
            try { const body = JSON.parse(res.body || '{}'); if (body && body.message) msg = body.message; } catch (_) { }

            // Afficher le message final, puis recharger la page
            dialog.alert({ title: 'Qonto', message: msg }).then(() => {
                location.reload();
            });
        } catch (e) {
            dialog.alert({ title: 'Qonto – erreur', message: (e && e.message) || String(e) });
        }
    }


    return { pageInit, PRQ_QONTO_send };
});