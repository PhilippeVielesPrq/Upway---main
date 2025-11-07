/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 *
 * Envoi d'une demande Qonto "request_multi_transfers" depuis un Vendor Payment
 * lorsque la case à cocher est vraie.
 */
define([
    'N/https',
    'N/runtime',
    'N/record',
    'N/search',
    'N/log',
    './prq_qonto_config_loader',
    './prq_crypto_utils'
], (https, runtime, record, search, log, cfgLoader, cryptoUtils) => {

    const F = {
        // Déclencheur
        trigger:        'custbody_qonto_trigger_transfer',

        // Traces résultat
        status:         'custbody_qonto_transfer_status',
        error:          'custbody_qonto_transfer_error',
        reqId:          'custbody_qonto_transfer_reqid',
        payloadEcho:    'custbody_qonto_transfer_payload'
    };

    function afterSubmit(ctx) {
        try {
            if (ctx.type !== ctx.UserEventType.CREATE && ctx.type !== ctx.UserEventType.EDIT) return;

            const vpId = ctx.newRecord.id;
            const vpType = ctx.newRecord.type;

            const trigger = ctx.newRecord.getValue({ fieldId: F.trigger });
            if (!trigger) {
                return;
            }

            const C = cfgLoader.load();
            const isSandbox = C.env.isSandbox;

            // Récupérer l'Access Token (chiffré dans custom record) et le déchiffrer
            const { recType, recName } = { recType: C.storage.authRecType, recName: C.storage.authRecName };
            const authId = findAuthRecord(search, recType, recName);
            if (!authId) {
                writeOutcome(vpType, vpId, 'ERROR', 'QONTO auth record introuvable');
                return;
            }

            const authRec = record.load({ type: recType, id: authId });
            const encAccessStr = authRec.getValue({ fieldId: 'custrecord_qonto_access_token' }) || '';
            if (!encAccessStr) {
                writeOutcome(vpType, vpId, 'ERROR', 'Access token absent dans QONTO record');
                return;
            }

            // Déchiffrer + normaliser l'access token
            const accessToken = (function () {
                const decrypted = cryptoUtils.decryptToString(JSON.parse(encAccessStr));
                return decrypted
                    ? decrypted.replace(/^[\s\u0000-\u001F\u007F\uFEFF\u200B]+|[\s\u0000-\u001F\u007F\uFEFF\u200B]+$/g, '')
                    : '';
            })();

            // Construire l'API base
            const apiBase = C.endpoints.baseSandbox;
            const url = apiBase + '/v2/requests/multi_transfers';

            const vp = record.load({ type: vpType, id: vpId, isDynamic: false });

            const vpTran = vp.getValue({ fieldId: 'transactionnumber' });
            const note = 'Automatic B2C Inbound Purchase ' + vpTran;

            const rawAmount = vp.getValue({ fieldId: 'total' }) || 0;
            const amountNum = Number(rawAmount) || 0;
            const amountStr = amountNum.toFixed(2);

            const currency = 'EUR';

            //const creditIban = vp.getValue({ fieldId: 'custbody_prq_qonto_trasnfer_iban' }) || '';
            const creditIban = "FR7616958000016086070099689";

            const creditAccountName = (vp.getText({ fieldId: 'entity' }) || '').toString();

            const appliedRefs = [];
            try {
                const lineCount = vp.getLineCount({ sublistId: 'apply' });
                for (let i = 0; i < lineCount; i++) {
                    try {
                        const isApplied = vp.getSublistValue({ sublistId: 'apply', fieldId: 'apply', line: i });
                        if (!isApplied) continue;

                        let invRef = vp.getSublistValue({ sublistId: 'apply', fieldId: 'refnum', line: i }) || '';
                        if (invRef) appliedRefs.push(String(invRef));
                    } catch (e) {

                    }
                }
            } catch (e) {

            }

            const invoicePart = appliedRefs.length ? appliedRefs.join('+') : '';
            const reference = (invoicePart ? (invoicePart + ' / ') : '') + vpTran;

            try {
                const bankAccountId = vp.getValue({ fieldId: 'account' });
                if (bankAccountId) {
                    const bankAcc = record.load({ type: 'account', id: bankAccountId });
                    const currId = bankAcc.getValue({ fieldId: 'currency' });

                    try {
                        const c = search.lookupFields({
                            type: 'currency',
                            id: currId,
                            columns: ['symbol']
                        }) || {};

                        const pick = (v) => {
                            if (!v) return '';
                            if (Array.isArray(v)) return (v[0] && (v[0].text || v[0].value)) || '';
                            return String(v);
                        };

                        let sym = pick(c.symbol).toUpperCase().trim();
                        creditAccountCurrency = sym;

                    } catch (e2) {
                        writeOutcome(vpType, vpId, 'ERROR', e2.message);
                        return;
                    }
                }
            } catch (e) {
                writeOutcome(vpType, vpId, 'ERROR', 'creditAccountCurrency introuvable');
                return;
            }

            const requestBody = {
                request_multi_transfer: {
                    note: note,
                    transfers: [
                        {
                            amount:                     amountStr,
                            currency:                   currency,
                            credit_iban:                creditIban,
                            credit_account_name:        creditAccountName,
                            credit_account_currency:    creditAccountCurrency,
                            reference:                  reference
                        }
                    ]
                }
            };

            // Garder une trace du payload
            record.submitFields({ type: vpType, id: vpId, values: { [F.payloadEcho]: JSON.stringify(requestBody) } });

            const headers = {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + accessToken,
                'X-Qonto-Idempotency-Key': generateUUIDv4()
            };

            // Sandbox: header de staging
            const STAGING_TOKEN = C.oauth.x_qonto_staging_token;
            if (isSandbox && STAGING_TOKEN) headers['X-Qonto-Staging-Token'] = STAGING_TOKEN;

            const res = https.post({
                url,
                headers,
                body: JSON.stringify(requestBody)
            });

            if (res.code >= 200 && res.code < 300) {
                let status = 'SUCCESS';
                let reqId = '';
                try {
                    const root = JSON.parse(res.body || '{}');
                    const rmt = root.request_multi_transfer;
                    reqId = (rmt && (rmt.id)) || '';
                } catch (e) {
                }
                writeOutcome(vpType, vpId, status, '', reqId);
            } else {
                writeOutcome(vpType, vpId, 'ERROR_HTTP_' + res.code, (res.body || '').substring(0, 1000));
            }

        } catch (e) {
            try {
                writeOutcome(ctx.newRecord.type, ctx.newRecord.id, 'ERROR', (e && e.message) ? e.message : String(e));
            } catch (_) { }
            throw e; 
        }
    }

    function findAuthRecord(search, recType, recName) {
        const s = search.create({
            type: recType,
            filters: [['name', 'is', recName]],
            columns: ['internalid']
        });
        const r = s.run().getRange({ start: 0, end: 1 });
        return r && r.length ? r[0].getValue('internalid') : null;
    }

    function generateUUIDv4() {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            const r = Math.random() * 16 | 0;
            const v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    }

    function writeOutcome(vpType, vpId, status, errorMsg, reqId) {
        const values = {};
        if (vpType && vpId) {
            if (F.status) values[F.status] = status || '';
            if (F.error) values[F.error] = errorMsg || '';
            if (F.reqId && typeof reqId !== 'undefined') values[F.reqId] = reqId || '';

            const isError = String(status || '').toUpperCase().startsWith('ERROR');
            if (isError) {
                if (F.payloadEcho) values[F.payloadEcho] = '';
                if (F.reqId) values[F.reqId] = '';
            }

            record.submitFields({
                type: vpType,
                id: vpId,
                values,
                options: { ignoreMandatoryFields: true }
            });
        }
    }


    return { afterSubmit };
});
