/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 *
 * Auto-charge la config Qonto (JSON) selon l'environnement NetSuite
 * en utilisant directement les IDs internes des fichiers.
 */
define(['N/file', 'N/runtime', 'N/error'], (file, runtime, error) => {

  const PROD_FILE_ID = 7688; // ID du fichier qonto_config_prod.json
  const SBX_FILE_ID  = 7689; // ID du fichier qonto_config_sb.json

  function loadJson(fileId) {
    try {
      const f = file.load({ id: fileId });
      return JSON.parse(f.getContents() || '{}');
    } catch (e) {
      throw error.create({
        name: 'QONTO_CFG_LOAD_FAILED',
        message: `Impossible de charger le JSON de configuration (fileId=${fileId}) : ${e.message || e}`
      });
    }
  }

  function load() {
    const isSandbox = runtime.envType !== runtime.EnvType.PRODUCTION;
    const fileId = isSandbox ? SBX_FILE_ID : PROD_FILE_ID;

    const cfg = loadJson(fileId);

    const normalized = {
      env: { isSandbox },
      endpoints: {
        oauthBaseProd: (cfg.endpoints && cfg.endpoints.oauthBaseProd) || '',
        oauthBaseSandbox: (cfg.endpoints && cfg.endpoints.oauthBaseSandbox) || '',
        baseSandbox: (cfg.endpoints && cfg.endpoints.baseSandbox) || ''
      },
      oauth: {
        clientIdPublic: (cfg.oauth && cfg.oauth.clientIdPublic) || '',
        redirectUri: (cfg.oauth && cfg.oauth.redirectUri) || '',
        scope: (cfg.oauth && cfg.oauth.scope) || '',
        x_qonto_staging_token: (cfg.oauth && cfg.oauth.x_qonto_staging_token) || '',
      },
      storage: {
        authRecType: (cfg.storage && cfg.storage.authRecType) || '',
        authRecName: (cfg.storage && cfg.storage.authRecName) || ''
      },
      _meta: { fileId }
    };

    // validations minimales
    if (!normalized.oauth.clientIdPublic)
      throw error.create({ name: 'QONTO_MISSING_CLIENT_ID', message: 'clientIdPublic absent du JSON.' });
    if (!normalized.oauth.redirectUri)
      throw error.create({ name: 'QONTO_MISSING_REDIRECT_URI', message: 'redirectUri absent du JSON.' });
    if (!normalized.storage.authRecType)
      throw error.create({ name: 'QONTO_MISSING_RECTYPE', message: 'authRecType absent du JSON.' });
    if (!normalized.storage.authRecName)
      throw error.create({ name: 'QONTO_MISSING_RECNAME', message: 'authRecName absent du JSON.' });

    if (isSandbox && !normalized.endpoints.oauthBaseSandbox)
      throw error.create({ name: 'QONTO_MISSING_SB_ENDPOINT', message: 'endpoints.oauthBaseSandbox absent du JSON sandbox.' });
    if (isSandbox && !normalized.oauth.x_qonto_staging_token)
      throw error.create({ name: 'QONTO_MISSING_STAGINK_TOKEN', message: 'oauth.x_qonto_staging_token absent du JSON sandbox.' });
    if (!isSandbox && !normalized.endpoints.oauthBaseProd)
      throw error.create({ name: 'QONTO_MISSING_PROD_ENDPOINT', message: 'endpoints.oauthBaseProd absent du JSON prod.' });

    return normalized;
  }

  return { load };
});
