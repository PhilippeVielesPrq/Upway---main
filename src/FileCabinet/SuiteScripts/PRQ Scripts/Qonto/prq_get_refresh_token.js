/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 * @NModuleScope SameAccount
 *
 * Rafraîchit périodiquement les tokens Qonto.
 */
define([
    'N/https',
    'N/record',
    'N/runtime',
    'N/log',
    'N/search', 
    './prq_qonto_config_loader',
    './prq_crypto_utils'
], (https, record, runtime, log, search, cfgLoader, cryptoUtils) => {

    function execute() {
        log.audit('QONTO_REFRESH', 'Début du refresh des tokens Qonto');

        const C = cfgLoader.load();
        const isSandbox = C.env.isSandbox;
        const baseUrl = isSandbox
            ? C.endpoints.oauthBaseSandbox
            : C.endpoints.oauthBaseProd;
        const TOKEN_URL = baseUrl + '/oauth2/token';
        const recType = C.storage.authRecType;
        const recName = C.storage.authRecName;

        const recId = findAuthRecord(recType, recName);
        if (!recId) {
            log.error('QONTO_REFRESH', `Aucun enregistrement trouvé pour ${recName}`);
            return;
        }

        const rec = record.load({ type: recType, id: recId });

        const encRefreshStr = rec.getValue({ fieldId: 'custrecord_qonto_refresh_token' }) || '';
        if (!encRefreshStr) {
            log.error('QONTO_REFRESH', 'Aucun refresh_token trouvé dans le record');
            return;
        }

        let refreshToken = cryptoUtils.decryptToString(JSON.parse(encRefreshStr));

        const CLIENT_ID = C.oauth.clientIdPublic;
        const CLIENT_SECRET_SEC = https.createSecureString({
            input: '{custsecret_qonto_client_secret}'
        }); // API Secret Qonto Client Secret
        const STAGING_TOKEN = C.oauth.x_qonto_staging_token;

        // Appel du endpoint
        let body = https.createSecureString({
            input: 'grant_type=refresh_token'
                + '&refresh_token=' + encodeURIComponent(refreshToken)
                + '&client_id=' + encodeURIComponent(CLIENT_ID)
                + '&client_secret='
        });
        body.appendSecureString({ secureString: CLIENT_SECRET_SEC, keepEncoding: true });
        body.appendString({ input: '&redirect_uri=' + encodeURIComponent(C.oauth.redirectUri) });

        const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
        if (isSandbox && STAGING_TOKEN) headers['X-Qonto-Staging-Token'] = STAGING_TOKEN;

        const res = https.post({ url: TOKEN_URL, headers, body });
        if (res.code < 200 || res.code >= 300) {
            log.error('QONTO_REFRESH', `Erreur refresh token (${res.code}): ${res.body}`);
            return;
        }

        const tokenResp = JSON.parse(res.body);

        // Chiffrer et sauvegarder les nouveaux tokens
        const encAccess = cryptoUtils.encryptString(tokenResp.access_token || '');
        const encRefresh = cryptoUtils.encryptString(tokenResp.refresh_token || '');

        rec.setValue({
            fieldId: 'custrecord_qonto_access_token',
            value: JSON.stringify(encAccess)
        });
        rec.setValue({
            fieldId: 'custrecord_qonto_refresh_token',
            value: JSON.stringify(encRefresh)
        });
        rec.setValue({
            fieldId: 'custrecord_qonto_scope',
            value: tokenResp.scope || ''
        });
        rec.setValue({
            fieldId: 'custrecord_qonto_token_type',
            value: tokenResp.token_type || ''
        });
        rec.setValue({
            fieldId: 'custrecord_qonto_expires_at_ms',
            value: tokenResp.expires_in || 0
        });
        rec.save({ enableSourcing: true, ignoreMandatoryFields: true });

        log.audit('QONTO_REFRESH', 'Tokens mis à jour avec succès');
    }

    function findAuthRecord(recType, recName) {
        const s = search.create({
            type: recType,
            filters: [['name', 'is', recName]],
            columns: ['internalid']
        });
        const r = s.run().getRange({ start: 0, end: 1 });
        return r && r.length ? r[0].getValue('internalid') : null;
    }

    return { execute };
});
