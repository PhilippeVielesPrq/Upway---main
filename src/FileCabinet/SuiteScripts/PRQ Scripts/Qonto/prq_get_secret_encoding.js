/**
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 */
define(['N/ui/serverWidget','N/https','N/crypto','N/encode','N/log'],
(ui, https, crypto, encode, log) => {

  // Génère 16 caractères ASCII (=> 16 octets), pas de conversions exotiques
  function genAsciiIv16() {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let s = '';
    for (let i = 0; i < 16; i++) {
      s += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    }
    return s; // longueur JS = 16
  }

  function onRequest(ctx) {
    if (ctx.request.method === 'GET') {
      const form = ui.createForm({ title: 'Encrypt client_secret Qonto' });
      form.addField({ id:'custpage_secret', type: ui.FieldType.TEXT, label:'Client Secret (clair)' });
      form.addField({ id:'custpage_keyscriptid', type: ui.FieldType.TEXT, label:'Script ID de l’API Secret (clé AES)' })
          .defaultValue = 'custsecret_qonto_aes_key';
      form.addSubmitButton({ label:'Chiffrer' });
      ctx.response.writePage(form);
      return;
    }

    const secretPlain = ctx.request.parameters.custpage_secret || '';
    const keyScriptId = ctx.request.parameters.custpage_keyscriptid || '';
    if (!secretPlain || !keyScriptId) {
      ctx.response.write('⚠️ Renseigne le secret clair ET le Script ID de l’API Secret AES.');
      return;
    }

    // Clé AES depuis API Secrets → SecretKey
    const aesSecure = https.createSecureString({ input: `{${keyScriptId}}` });
    const aesKey    = crypto.createSecretKey({ secret: aesSecure });

    // IV = 16 ASCII chars (length === 16)
    const ivPlain = genAsciiIv16();

    // (debug temporaire)
    log.audit('IV check', { ivType: typeof ivPlain, ivLen: ivPlain.length, iv: ivPlain });

    const cipher = crypto.createCipher({
      algorithm: crypto.EncryptionAlg.AES,
      key: aesKey,   // SecretKey
      iv: ivPlain    // STRING ASCII de longueur 16
    });

    cipher.update({ input: secretPlain, inputEncoding: encode.Encoding.UTF_8 });
    const ctB64 = cipher.final({ outputEncoding: encode.Encoding.BASE_64 });

    // Sauvegarde l’IV en Base64 pour le JSON
    const ivB64 = encode.convert({
      string: ivPlain,
      inputEncoding: encode.Encoding.UTF_8,
      outputEncoding: encode.Encoding.BASE_64
    });

    ctx.response.write(`<pre>${JSON.stringify({ iv_b64: ivB64, ct_b64: ctB64 }, null, 2)}</pre>`);
  }

  return { onRequest };
});
