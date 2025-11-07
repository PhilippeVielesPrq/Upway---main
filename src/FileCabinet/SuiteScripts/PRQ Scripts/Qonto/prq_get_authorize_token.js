/**
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 *
 * Qonto OAuth2 (init + callback)
 */
define(['N/https', 'N/redirect', 'N/runtime', 'N/record', 'N/search', 'N/error', 'N/log', 'N/cache', './prq_qonto_config_loader', './prq_crypto_utils'],
  (https, redirect, runtime, record, search, error, log, cache, cfgLoader, prqCrypto) => {

    function findOrCreateAuthRecord(recType, recName) {
      const s = search.create({ type: recType, filters: [['name', 'is', recName]], columns: ['internalid'] });
      const r = s.run().getRange({ start: 0, end: 1 });
      if (r && r.length) return record.load({ type: recType, id: r[0].getValue('internalid') });

      const rec = record.create({ type: recType });
      rec.setValue({ fieldId: 'name', value: recName });
      rec.setValue({ fieldId: 'custrecord_qonto_expires_at_ms', value: 0 });
      return rec;
    }

    function saveTokens(rec, tokenResp) {
      // Chiffrer
      const encAccess = prqCrypto.encryptString(tokenResp.access_token || '');
      const encRefresh = prqCrypto.encryptString(tokenResp.refresh_token || '');

      // Stocker format JSON (string) : { iv, ciphertext }
      rec.setValue({
        fieldId: 'custrecord_qonto_access_token',
        value: JSON.stringify(encAccess)
      });
      rec.setValue({
        fieldId: 'custrecord_qonto_refresh_token',
        value: JSON.stringify(encRefresh)
      });

      rec.setValue({ fieldId: 'custrecord_qonto_scope', value: tokenResp.scope || '' });
      rec.setValue({ fieldId: 'custrecord_qonto_token_type', value: tokenResp.token_type || '' });
      rec.setValue({ fieldId: 'custrecord_qonto_expires_at_ms', value: tokenResp.expires_in || 0 });

      rec.save({ enableSourcing: true, ignoreMandatoryFields: true });
    }

    function genNonce() {
      return Date.now().toString(36) + Math.floor(Math.random() * 1e8).toString(36);
    }
    function putState(nonce) {
      const c = cache.getCache({ name: 'qonto_oauth_state', scope: cache.Scope.PUBLIC });
      c.put({ key: nonce, value: 'fresh', ttl: 600 }); // 10 min
    }
    function checkAndConsumeState(nonce) {
      if (!nonce) return false;
      const c = cache.getCache({ name: 'qonto_oauth_state', scope: cache.Scope.PUBLIC });
      const v = c.get({ key: nonce });
      if (v !== 'fresh') return false;
      c.put({ key: nonce, value: 'used', ttl: 300 }); // marquer comme utilisé
      return true;
    }

    function exchangeCodeForToken(TOKEN_URL, redirectUri, clientIdPublic, secClientSecret, code, isSandbox, stagingToken) {
      let body = https.createSecureString({
        input: 'grant_type=authorization_code' +
          '&code=' + encodeURIComponent(code) +
          '&client_id=' + encodeURIComponent(clientIdPublic) +
          '&client_secret='
      });
      body.appendSecureString({ secureString: secClientSecret, keepEncoding: true });
      body.appendString({ input: '&redirect_uri=' + encodeURIComponent(redirectUri) });

      const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
      if (isSandbox && stagingToken) headers['X-Qonto-Staging-Token'] = stagingToken;

      const res = https.post({ url: TOKEN_URL, headers, body });
      if (res.code < 200 || res.code >= 300) {
        throw error.create({ name: 'QONTO_TOKEN_EXCHANGE_FAILED', message: res.body || String(res.code) });
      }
      return JSON.parse(res.body);
    }

    function resolveCustomRecordTypeId(typeParam) {
      if (typeof typeParam === 'string' && /^customrecord_/i.test(typeParam)) return typeParam;
      if (/^\d+$/.test(String(typeParam))) {
        const s = search.create({ type: 'customrecordtype', filters: [['internalid', 'anyof', String(typeParam)]], columns: ['scriptid'] });
        const r = s.run().getRange({ start: 0, end: 1 });
        if (r && r.length) {
          const scriptId = r[0].getValue('scriptid');
          if (scriptId) return scriptId;
        }
        throw error.create({
          name: 'QONTO_BAD_RECTYPE_PARAM',
          message: "Impossible de résoudre le Script ID du Custom Record Type (fourni: " + String(typeParam) + ")."
        });
      }
      throw error.create({ name: 'QONTO_BAD_RECTYPE_PARAM_FORMAT', message: "Paramètre de type invalide (attendu 'customrecord_*')." });
    }

    function onRequest(ctx) {
      const script = runtime.getCurrentScript();

      // 1) Charger config non sensible depuis le JSON
      const C = cfgLoader.load();

      // 2) Construire URLs à partir du JSON
      const OAUTH_BASE = C.env.isSandbox ? (C.endpoints.oauthBaseSandbox || C.endpoints.oauthBaseProd) : C.endpoints.oauthBaseProd;
      const TOKEN_URL = OAUTH_BASE + '/oauth2/token';
      const AUTH_URL = OAUTH_BASE + '/oauth2/auth';

      // 3) Secrets restants via paramètres
      const secClientSecret = https.createSecureString({
            input: '{custsecret_qonto_client_secret}'
        }); // API Secret Qonto Client Secret
      const stagingToken = C.oauth.x_qonto_staging_token;

      const recType = resolveCustomRecordTypeId(C.storage.authRecType);
      const recName = C.storage.authRecName;

      // Deuxième exécution : redirection vers la page d’autorisation
      if (ctx.request.method === 'GET' && ctx.request.parameters && ctx.request.parameters.code) {
        const code = ctx.request.parameters.code;
        const state = ctx.request.parameters.state;

        if (!checkAndConsumeState(state)) throw error.create({ name: 'QONTO_STATE_INVALID', message: 'Invalid or expired OAuth state.' });

        const token = exchangeCodeForToken(
          TOKEN_URL,
          C.oauth.redirectUri,
          C.oauth.clientIdPublic,
          secClientSecret,
          code,
          C.env.isSandbox,
          stagingToken
        );

        const rec = findOrCreateAuthRecord(recType, recName);
        saveTokens(rec, token);
        log.debug('token', token);

        ctx.response.write('Qonto OAuth: tokens stored successfully. You can close this window.');
        return;
      }

      // Première exécution : redirection vers la page d’autorisation
      const state = genNonce();
      putState(state);

      const authUrl = AUTH_URL
        + `?response_type=code`
        + `&client_id=${encodeURIComponent(C.oauth.clientIdPublic)}`
        + `&redirect_uri=${encodeURIComponent(C.oauth.redirectUri)}`
        + `&scope=${encodeURIComponent(C.oauth.scope)}`
        + `&state=${encodeURIComponent(state)}`;

      log.debug('authUrl', authUrl);
      redirect.redirect({ url: authUrl });
    }

    return { onRequest };
  });
