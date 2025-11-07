/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([
  'N/https','N/runtime','N/record','N/search','N/format','N/log',
  './prq_qonto_config_loader','./prq_crypto_utils'
], (https, runtime, record, search, format, log, cfgLoader, cryptoUtils) => {

  const F = {
    todo:        'custbody_prq_qonto_transfer_todo',     // à faire (batch)
    done:        'custbody_prq_qonto_transfer_done',     // fait (verrou)
    status:      'custbody_prq_qonto_transfer_status',   // statut appel API
    error:       'custbody_prq_qonto_transfer_error',    // message erreur
    reqId:       'custbody_prq_qonto_transfer_reqid',    // id Qonto reçu
    payloadEcho: 'custbody_prq_qonto_transfer_payload'   // payload JSON envoyé
  };

  function uuid(){
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random()*16|0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  function writeOutcomeSingle(vpId, status, errorMsg, reqId, payloadForTrace){
    const values = {};
    if (F.status)      values[F.status]      = status || '';
    if (F.error)       values[F.error]       = errorMsg || '';
    if (F.reqId)       values[F.reqId]       = reqId || '';
    if (F.payloadEcho) values[F.payloadEcho] = payloadForTrace ? JSON.stringify(payloadForTrace) : '';

    record.submitFields({
      type: record.Type.VENDOR_PAYMENT,
      id: vpId,
      values,
      options: { ignoreMandatoryFields:true }
    });
  }

  function writeOutcomeMulti(vpIds, status, errorMsg, reqId, payloadForTrace){
    vpIds.forEach(vpId => {
      writeOutcomeSingle(vpId, status, errorMsg, reqId, payloadForTrace);
    });
  }

  function getApiAuth(){
    const C = cfgLoader.load();

    // localisation du custom record d'auth Qonto
    const s = search.create({
      type: C.storage.authRecType,
      filters: [['name','is', C.storage.authRecName]],
      columns: ['internalid']
    });
    const r = s.run().getRange({ start:0, end:1 });
    if (!r || !r.length) throw Error('Qonto auth record introuvable');

    const authRecId = r[0].getValue('internalid');
    const authRec = record.load({ type: C.storage.authRecType, id: authRecId });

    const encAccessStr = authRec.getValue({ fieldId:'custrecord_qonto_access_token' }) || '';
    if (!encAccessStr) throw Error('Access token absent');

    const accessToken = (function(){
      const decrypted = cryptoUtils.decryptToString(JSON.parse(encAccessStr));
      return (decrypted||'').replace(/^[\s\u0000-\u001F\u007F\uFEFF\u200B]+|[\s\u0000-\u001F\u007F\uFEFF\u200B]+$/g,'');
    })();

    return {
      apiBase:      C.endpoints.baseSandbox, // ou baseProd suivant env
      isSandbox:    C.env.isSandbox,
      stagingToken: C.oauth.x_qonto_staging_token,
      accessToken
    };
  }

  function buildTransfersForPayments(vpIds){
    const transfers = [];

    vpIds.forEach(vpId => {
      const vp = record.load({ type: record.Type.VENDOR_PAYMENT, id: vpId, isDynamic:false });

      const amountStr = Number(vp.getValue({ fieldId:'total' })||0).toFixed(2);
      const currency = 'EUR';

      const creditIban = 'FR7616958000016086070099689'; // TODO rendre paramétrable
      const creditAccountName = (vp.getText({ fieldId:'entity' })||'').toString();

      let creditAccountCurrency = 'EUR';
      try {
        const bankAccountId = vp.getValue({ fieldId:'account' });
        if (bankAccountId){
          const bankAcc = record.load({ type:'account', id: bankAccountId });
          const currId = bankAcc.getValue({ fieldId:'currency' });
          const c = search.lookupFields({ type:'currency', id: currId, columns:['symbol'] }) || {};
          let sym = Array.isArray(c.symbol) ? (c.symbol[0]?.text||c.symbol[0]?.value||'') : (c.symbol||'');
          sym = String(sym).toUpperCase().trim();
          if (sym) creditAccountCurrency = sym;
        }
      } catch(e){ /* fallback EUR */ }

      const vpTran = vp.getValue({ fieldId:'transactionnumber' });
      const appliedRefs = [];
      try {
        const n = vp.getLineCount({ sublistId:'apply' });
        for (let i=0; i<n; i++){
          if (!vp.getSublistValue({ sublistId:'apply', fieldId:'apply', line:i })) continue;
          const ref = vp.getSublistValue({ sublistId:'apply', fieldId:'refnum', line:i }) || '';
          if (ref) appliedRefs.push(String(ref));
        }
      } catch(_){ }
      const invoicePart = appliedRefs.length ? appliedRefs.join('+') : '';
      const reference = (invoicePart ? (invoicePart+' / ') : '') + vpTran;

      transfers.push({
        amount: amountStr,
        currency: currency,
        credit_iban: creditIban,
        credit_account_name: creditAccountName,
        credit_account_currency: creditAccountCurrency,
        reference: reference
      });
    });

    return transfers;
  }

  /**
   * Envoi d'UN groupe (tous les Vendor Payments d'une même Location valide)
   * - note = "B2C inbound - <LocationName> - <Date>"
   * - 1 appel API pour le groupe
   * - status/reqId/payload propagés à chaque VP du groupe
   */
  function sendGroupToQonto(vpIds, locationName){
    const todayStr = format.format({ value: new Date(), type: format.Type.DATE });
    const note = 'B2C inbound - ' + locationName + ' - ' + todayStr;

    const bodyJson = {
      request_multi_transfer: {
        note: note,
        transfers: buildTransfersForPayments(vpIds)
      }
    };

    // Marquer tous les paiements de ce groupe comme en attente, et tracer le payload
    writeOutcomeMulti(vpIds, 'PENDING', '', '', bodyJson);

    const { apiBase, isSandbox, stagingToken, accessToken } = getApiAuth();
    const url = apiBase + '/v2/requests/multi_transfers';

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + accessToken,
      'X-Qonto-Idempotency-Key': uuid()
    };
    if (isSandbox && stagingToken){
      headers['X-Qonto-Staging-Token'] = stagingToken;
    }

    const res = https.post({ url, headers, body: JSON.stringify(bodyJson) });

    if (res.code >= 200 && res.code < 300){
      let reqId = '';
      try {
        reqId = JSON.parse(res.body||'{}')?.request_multi_transfer?.id || '';
      } catch(_){ }

      // SUCCESS → done = T, todo = F
      vpIds.forEach(vpId => {
        record.submitFields({
          type: record.Type.VENDOR_PAYMENT,
          id: vpId,
          values: {
            [F.todo]: false,
            [F.done]: true
          },
          options: { ignoreMandatoryFields:true }
        });
      });

      writeOutcomeMulti(vpIds, 'SUCCESS', '', reqId, bodyJson);
      return { ok:true, reqId };
    }

    // ERREUR HTTP côté Qonto → pas de done, pas de décochage todo
    const errSnippet = (res.body||'').substring(0,1000);
    writeOutcomeMulti(vpIds, 'ERROR_HTTP_'+res.code, errSnippet, '', bodyJson);
    return { ok:false };
  }

  /**
   * Batch nocturne :
   * 1. Récupère tous les Vendor Payments elegibles (todo=T, done=F)
   * 2. Sépare en 2 catégories :
   *    - avec Location → groupés par Location
   *    - sans Location → marqués en erreur locale et NON envoyés
   * 3. Pour chaque Location : 1 appel Qonto avec tous les paiements de ce site
   */
  function sendGroupedByLocationBatch(){
    const groups = {}; // { locId: { name:'Paris', vpIds:[1,2,3] } }
    const withoutLocation = []; // vpIds sans location

    const s = search.create({
      type: search.Type.VENDOR_PAYMENT,
      filters: [
        ['mainline','is','T'],'AND',
        [F.todo,'is','T'],'AND',
        [F.done,'is','F']
      ],
      columns: [ 'internalid', 'location' ]
    });

    const paged = s.runPaged({ pageSize: 1000 });
    paged.pageRanges.forEach(range => {
      const page = paged.fetch({ index: range.index });
      log.debug('page.data', page.data);
      for (const r of page.data){
        const remaining = runtime.getCurrentScript().getRemainingUsage();
        if (remaining < 200){
          return; // stop pour laisser le prochain run reprendre
        }
        log.debug('r', r);
        const vpId    = r.getValue('internalid');
        const locId   = r.getValue('location');
        const locName = r.getText('location');

        if (!locId){
          // ❌ pas de location → on ne l'envoie pas
          withoutLocation.push(vpId);
          continue;
        }

        log.debug('vpId', vpId);

        if (!groups[locId]){
          groups[locId] = { name: (locName || 'Unknown Location'), vpIds: [] };
        }
        groups[locId].vpIds.push(vpId);
      }
    });

    log.debug('withoutLocation', withoutLocation);

    // 1) Traiter les paiements sans location : statut = ERROR_NO_LOCATION, message explicite
    withoutLocation.forEach(vpId => {
      writeOutcomeSingle(
        vpId,
        'ERROR_NO_LOCATION',
        'Paiement non envoyé : aucun site / location renseigné.',
        '',
        ''
      );
      // IMPORTANT : on NE touche PAS todo / done ici, pour que le contrôleur voie l’erreur
    });

    // 2) Pour chaque location valide → un call Qonto
    log.debug('groups', groups);
    Object.keys(groups).forEach(locId => {
      const bucket = groups[locId];
      log.debug('bucket', bucket);
      if (!bucket || !bucket.vpIds || !bucket.vpIds.length) return;
      try{
        sendGroupToQonto(bucket.vpIds, bucket.name);
      }catch(e){
        // Erreur interne JS pour tout le groupe de cette location
        writeOutcomeMulti(
          bucket.vpIds,
          'ERROR_INTERNAL',
          (e && e.message) || String(e),
          '',
          { internalError: true, location: bucket.name }
        );
        // pas de passage en done / pas de décochage todo sur erreur interne
        log.error('Qonto batch group error for location '+bucket.name, e);
      }
    });
  }

  function sendVendorPaymentToQontoSingle(vpId){
    // le bouton manuel ne force pas la présence location : ici on envoie quand même,
    // mais on mettra la note avec "Manual" comme localisation
    return sendGroupToQonto([vpId], 'Manual');
  }

  return {
    F,
    sendGroupedByLocationBatch,
    sendVendorPaymentToQontoSingle
  };
});