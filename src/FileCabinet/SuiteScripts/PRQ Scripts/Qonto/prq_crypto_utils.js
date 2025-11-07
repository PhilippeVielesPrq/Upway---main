/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/crypto', 'N/encode'], (crypto, encode) => {

  function sanitizeToken(token) {
    if (token == null) return '';
    let t = String(token).replace(/^[\s\u0000-\u001F\u007F\uFEFF\u200B]+|[\s\u0000-\u001F\u007F\uFEFF\u200B]+$/g, '');
    t = t.replace(/[^A-Za-z0-9._-]/g, '');
    return t;
  }

  function getAesKey() {
    return crypto.createSecretKey({
      secret: 'custsecret_qonto_aes_key',
      encoding: encode.Encoding.UTF_8
    });
  }

  function encryptString(plainText) {
    const clean = sanitizeToken(plainText);

    const sKey = getAesKey();
    const cipher = crypto.createCipher({
      algorithm: crypto.EncryptionAlg.AES,
      key: sKey,
      padding: crypto.Padding.PKCS5Padding
    });

    cipher.update({
      input: clean,
      inputEncoding: encode.Encoding.UTF_8
    });

    const payload = cipher.final({
      outputEncoding: encode.Encoding.BASE_64
    });

    return { iv: String(payload.iv), ciphertext: payload.ciphertext };
  }

  function decryptToString(enc) {
    const sKey = getAesKey();

    const decipher = crypto.createDecipher({
      algorithm: crypto.EncryptionAlg.AES,
      key: sKey,
      padding: crypto.Padding.PKCS5Padding,
      iv: enc.iv
    });

    decipher.update({
      input: enc.ciphertext,
      inputEncoding: encode.Encoding.BASE_64
    });

    const result = decipher.final({
      outputEncoding: encode.Encoding.UTF_8
    });

    return sanitizeToken(result);
  }

  return { encryptString, decryptToString, sanitizeToken };
});
