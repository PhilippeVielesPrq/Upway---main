/**
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 */
define(['N/log', './prq_qonto_transfer_core'], (log, core) => {
    function onRequest(ctx) {
        const vpId = (ctx.request.parameters || {}).vpId;
        if (!vpId) {
            ctx.response.setHeader({ name: 'Content-Type', value: 'application/json' });
            ctx.response.write(JSON.stringify({ ok: false, message: 'Paramètre manquant: vpId' }));
            return;
        }

        try {
            const r = core.sendVendorPaymentToQontoSingle(vpId);
            const message = r.ok ? 'Transfert Qonto effectué.' : 'Échec transfert Qonto.';
            ctx.response.setHeader({ name: 'Content-Type', value: 'application/json' });
            ctx.response.write(JSON.stringify({ ok: !!r.ok, message }));
        } catch (e) {
            log.error('Suitelet Qonto', e);
            ctx.response.setHeader({ name: 'Content-Type', value: 'application/json' });
            ctx.response.write(JSON.stringify({ ok: false, message: 'Erreur: ' + ((e && e.message) || String(e)) }));
        }
    }
    return { onRequest };
});