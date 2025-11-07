/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/ui/serverWidget','N/record', 'N/search'], (serverWidget, record, search) => {

  // --- Dictionnaire interne ---
  const I18N = {
    paidOn:  { fr:'Acquitée le', nl:'Betaald op', en:'Paid on', de:'Bezahlt am', es:'Pagado el', it:'Pagato il' },
    dueDate: { fr:'A régler avant le', nl:'Te betalen voor', en:'To be paid before', de:'Zu bezahlen vor', es:'A pagar antes del', it:'Da pagare entro' },
    validUntil: { fr:'Valable jusqu’au', nl:'Geldig tot', en:'Valid until', de:'Gültig bis', es:'Válido hasta', it:'Valido fino al' },
    vat: { fr: 'TVA', nl: 'BTW', en: 'VAT', de: 'MwSt', es: 'IVA', it: 'NEEDS_IT_TRANSLATION TVA' },
    invoiceCurrency: {
      EUR: { fr:'Facture libellée en Euro', nl:'Factuur uitgedrukt in Euro', en:'Invoice in Euro', de:'Rechnung ausgestellt in Euro', es:'Factura en euros', it:'Fattura in Euro' },
      CHF: { fr:'Facture libellée en Franc Suisse', nl:'Factuur uitgedrukt in Zwitserse Frank', en:'Invoice in Swiss Franc', de:'Rechnung in Schweizer Franken', es:'Factura en francos suizos', it:'Fattura in franchi svizzeri' }
    },
    termsOfSales: {
      fr:"Les conditions générales de vente sont disponibles à l'adresse suivante",
      nl:'De algemene voorwaarden zijn beschikbaar op',
      en:'The general conditions of sale are available at',
      de:'Die Allgemeinen Geschäftsbedingungen sind verfügbar unter',
      es:'Las condiciones generales de venta están disponibles en',
      it:'Le condizioni generali di vendita sono disponibili su'
    },
    swissDeliveryDutyPaid: {
      fr:'Incoterms : DDP (Delivery Duty Paid)',
      nl:'Incoterms: DDP (Delivery Duty Paid)',
      en:'Incoterms: DDP (Delivery Duty Paid)',
      de:'Incoterms: DDP (Delivery Duty Paid)',
      es:'Incoterms: DDP (Delivery Duty Paid)',
      it:'Incoterms: DDP (Delivery Duty Paid)'
    },
    product: {
      fr: 'Produit',
      nl: 'Product',
      en: 'Product',
      de: 'Produkt',
      es: 'Producto',
      it: 'NEEDS_IT_TRANSLATION Produit',
    },
    quantity: {
      fr: 'Quantité',
      nl: 'Hoeveelheid',
      en: 'Quantity',
      de: 'Anzahl',
      es: 'Cantidad',
      it: 'NEEDS_IT_TRANSLATION Quantité',
    },
    unitPriceWithoutTaxes: {
      fr: 'Prix unitaire (HT)',
      nl: 'Eenheidsprijs (excl. BTW)',
      en: 'Unit price (excl VAT)',
      de: 'Einheitspreis (exkl. MwSt.)',
      es: 'Precio unitario (sin IVA)',
      it: 'NEEDS_IT_TRANSLATION Prix unitaire (HT)',
    },
    totalWithoutTaxes: {
      fr: 'Total (HT)',
      nl: 'Totaal (excl. BTW)',
      en: 'Total (excl VAT)',
      de: 'Gesamt (exkl. MwSt.)',
      es: 'Total (sin IVA)',
      it: 'NEEDS_IT_TRANSLATION Total (HT)',
    },
    vat: {
      fr: 'TVA',
      nl: 'BTW',
      en: 'VAT',
      de: 'MwSt',
      es: 'IVA',
      it: 'NEEDS_IT_TRANSLATION TVA',
    },
    totalWithTaxes: {
      fr: 'Total (TTC)',
      nl: 'Totaal (incl. BTW)',
      en: 'Total (incl VAT)',
      de: 'Gesamt (inkl. MwSt.)',
      es: 'Total (incluido IVA)',
      it: 'NEEDS_IT_TRANSLATION Total (TTC)',
    },
    date: {
    fr: 'Date',
    nl: 'Datum',
    en: 'Date',
    de: 'Datum',
    es: 'Fecha',
    it: 'NEEDS_IT_TRANSLATION Date',
  },
   invoice: {
    fr: 'Facture',
    en: 'Invoice',
    nl: 'Factuur',
    de: 'Rechnung',
    es: 'Factura',
    it: 'NEEDS_IT_TRANSLATION Facture',
  },
    netWeight:  { fr:'Poids net', nl:'Nettogewicht', en:'Net weight', de:'Nettogewicht', es:'Peso neto', it:'Peso netto' },
    grossWeight:{ fr:'Poids brut', nl:'Brutogewicht', en:'Gross weight', de:'Bruttogewicht', es:'Peso bruto', it:'Peso lordo' },
    billing:    { fr:'Facturation', nl:'Facturatie', en:'Billing', de:'Rechnung', es:'Facturación', it:'Fatturazione' },
    shipping:   { fr:'Livraison', nl:'Levering', en:'Shipping', de:'Lieferung', es:'Envío', it:'Spedizione' },
    unitPrice:  { fr:'Prix unitaire', nl:'Stukprijs', en:'Unit price', de:'Stückpreis', es:'Precio unitario', it:'Prezzo unitario' },
    total:      { fr:'Total', nl:'Totaal', en:'Total', de:'Gesamt', es:'Total', it:'Totale' },
    subtotalExcl:{ fr:'Sous-total (HT)', nl:'Subtotaal (excl. btw)', en:'Subtotal (excl.)', de:'Zwischensumme (exkl.)', es:'Subtotal (sin IVA)', it:'Subtotale (imp. escl.)' },
    vatAmount:  { fr:'Dont TVA', nl:'Incl. btw', en:'VAT amount', de:'Enth. MwSt.', es:'IVA incluido', it:'IVA' },
    subtotalIncl:{ fr:'Sous-total (TTC)', nl:'Subtotaal (incl.)', en:'Subtotal (incl.)', de:'Zwischensumme (inkl.)', es:'Subtotal (con IVA)', it:'Subtotale (imp. incl.)' },
    marginVat:  { fr:'TVA sur marge', nl:'BTW op marge', en:'VAT on margin', de:'Differenzbesteuerung', es:'IVA sobre margen', it:'IVA sul margine' },
    termsLabel: { fr:'Conditions de vente', nl:'Verkoopvoorwaarden', en:'Terms of sale', de:'Verkaufsbedingungen', es:'Condiciones de venta', it:'Condizioni di vendita' },
    number:     { fr:'N°', nl:'Nr.', en:'No.', de:'Nr.', es:'N.º', it:'N.' },
    salesOrder: { fr:'Commande client', nl:'Verkooporder', en:'Sales Order', de:'Kundenauftrag', es:'Pedido de venta', it:'Ordine di vendita' },
  };

  const TERMS_BY_COUNTRY = {
    fr: 'https://upway.fr/policies/terms-of-service',
    nl: 'https://upway.be/policies/terms-of-service',
    de: 'https://upway.de/policies/terms-of-service',
    at: 'https://upway.at/policies/terms-of-service',
    es: 'https://upway.es/policies/terms-of-service',
    en: 'https://upway.co/policies/terms-of-service'
  };

  const pick = (dict, lang, fallback='en') => dict[lang] || dict[fallback];
  const pickCurr = (dict, curr, lang, fb='en') =>
    (dict[curr] && (dict[curr][lang] || dict[curr][fb])) || (dict['EUR'][lang] || dict['EUR'][fb]);

  function langOfPDF(rec) {
    try {
      const customerId = rec.getValue('entity');
      if (!customerId) return null;
      const cust = record.load({ type: record.Type.CUSTOMER, id: customerId });
      const localeCode = cust.getValue('language');
      log.debug("localeCode", localeCode);
      const shortLang = localeCode.split('_')[0].toLowerCase();
      log.debug("shortLang", shortLang);

      if (!shortLang) return null;
      return shortLang
    } catch (e) {
      return null;
    }
  }

  function currencyOf(rec){
    const t = rec.getText('currency') || 'Euro';
    log.debug("currencyOf", t);
    return t.split(' ')[0];
  }

  function isVatOnMargin(rec, line) {
    const v = rec.getSublistValue({
      sublistId: 'item',
      fieldId: 'custcol_prq_is_margin_vat',
      line
    });
    return v === true || v === 'T' || v === 'true' || v === 1 || v === '1';
  }

  function formatAsFR(dateObj){
    if (!dateObj) return '';
    var d = String(dateObj.getDate()).padStart(2,'0');
    var m = String(dateObj.getMonth()+1).padStart(2,'0');
    var y = String(dateObj.getFullYear());
    return `${d}/${m}/${y}`;
  }

  function findLatestPaymentDate(invoiceId) {
    // Cherche les paiements / avoirs appliqués à cette facture et prend la date la + récente
    var s = search.create({
      type: 'transaction',
      filters: [
        ['type', 'anyof', 'CustPymt', 'CustCred'], 'AND',
        ['appliedtotransaction', 'anyof', invoiceId]
      ],
      columns: [{ name: 'trandate', sort: search.Sort.DESC }]
    });
    var r = s.run().getRange({ start: 0, end: 1 });
    if (r && r.length) {
      // trandate est renvoyée comme string “DD/MM/YYYY” si compte FR, mais on préfère Date
      var jsDate = r[0].getValue({ name: 'trandate' });
      // NetSuite renvoie parfois un objet Date selon contexte; normalisons :
      var asDate = (jsDate instanceof Date) ? jsDate : new Date(jsDate);
      return isNaN(asDate) ? '' : formatAsFR(asDate);
    }
    return '';
  }

  function buildPayload(rec){
    // priorité: langue du customer, sinon langue de la transaction, sinon 'en'
    const lang = langOfPDF(rec) || 'en';
    const curr = currencyOf(rec);    
    var issuedAt = rec.getValue('trandate');
    var issuedAtStr = issuedAt ? formatAsFR(new Date(issuedAt)) : '';
    var settledOn = findLatestPaymentDate(rec.id) || '';


    // Labels déjà traduits (envoyés au PDF)
    const labels = {
      paidOn:                 pick(I18N.paidOn,  lang),
      dueDate:                pick(I18N.dueDate, lang),
      validUntil:             pick(I18N.validUntil, lang),
      invoiceCurrency:        pickCurr(I18N.invoiceCurrency, curr, lang),
      termsOfSales:           pick(I18N.termsOfSales, lang),
      swissDDP:               pick(I18N.swissDeliveryDutyPaid, lang),
      netWeight:              pick(I18N.netWeight, lang),
      grossWeight:            pick(I18N.grossWeight, lang),
      invoice:                pick(I18N.invoice, lang),
      billing:                pick(I18N.billing, lang),
      shipping:               pick(I18N.shipping, lang),
      product:                pick(I18N.product, lang),
      unitPriceWithoutTaxes:  pick(I18N.unitPriceWithoutTaxes, lang),
      totalWithoutTaxes:      pick(I18N.totalWithoutTaxes, lang),
      totalWithTaxes:         pick(I18N.totalWithTaxes, lang),
      vat:                    pick(I18N.vat, lang),
      quantity:               pick(I18N.quantity, lang),
      unitPrice:              pick(I18N.unitPrice, lang),
      total:                  pick(I18N.total, lang),
      subtotalExcl:           pick(I18N.subtotalExcl, lang),
      vatAmount:              pick(I18N.vatAmount, lang),
      subtotalIncl:           pick(I18N.subtotalIncl, lang),
      marginVat:              pick(I18N.marginVat, lang),
      termsLabel:             pick(I18N.termsLabel, lang),
      number:                 pick(I18N.number, lang),
      vat:                    pick(I18N.vat, lang),
      date:                   pick(I18N.date, lang),
      salesOrder:             pick(I18N.salesOrder, lang)
    };

    let createdFromRaw = rec.getText('createdfrom') || '';
    let createdFromClean = '';

    if (createdFromRaw) {
      // Supprime "Sales Order " au début, s'il est présent
      createdFromClean = createdFromRaw.replace(/^Sales Order\s*/i, '').trim();
    }


    const header = {
      tranId: rec.getValue('tranid'),
      createdFrom: createdFromClean,
      issuedAt: issuedAtStr,
      dueDate: rec.getValue('duedate'),
      billTo: {
        addressee: rec.getValue('billaddressee'),
        addr1: rec.getValue('billaddr1'),
        addr2: rec.getValue('billaddr2'),
        zip: rec.getValue('billzip'),
        city: rec.getValue('billcity'),
        country: rec.getText('billcountry') || (rec.getValue('billcountry') || '')
      },
      shipTo: {
        addressee: rec.getValue('shipaddressee'),
        addr1: rec.getValue('shipaddr1'),
        addr2: rec.getValue('shipaddr2'),
        zip: rec.getValue('shipzip'),
        city: rec.getValue('shipcity'),
        country: rec.getText('shipcountry') || (rec.getValue('shipcountry') || '')
      },
      currency: curr,
      termsUrl: TERMS_BY_COUNTRY[lang] || ''
    };

    const groups = { vatOnMargin: [], standard: [] };
    const n = rec.getLineCount({ sublistId:'item' }) || 0;

    for (let i=0; i<n; i++){
      const qty = Number(rec.getSublistValue({ sublistId:'item', fieldId:'quantity', line:i }) || 0);
      if (!qty) continue;

      const line = {
        description: rec.getSublistValue({ sublistId:'item', fieldId:'description', line:i })
          || rec.getSublistText({ sublistId:'item', fieldId:'item', line:i }),
        quantity: qty,
        rate: Number(rec.getSublistValue({ sublistId:'item', fieldId:'rate', line:i }) || 0),
        amount: Number(rec.getSublistValue({ sublistId:'item', fieldId:'amount', line:i }) || 0),
        taxrate: Number((rec.getSublistText({ sublistId:'item', fieldId:'taxrate1', line:i }) || '0').replace('%','')) || 0,
        taxamount: Number(rec.getSublistValue({ sublistId:'item', fieldId:'tax1amt', line:i }) || 0)
      };
      (isVatOnMargin(rec,i) ? groups.vatOnMargin : groups.standard).push(line);
    }

    const calcTotals = (lines, showVat) => {
      const vat = showVat ? lines.reduce((s,l)=> s + l.taxamount, 0) : 0;
      const excl = lines.reduce((s,l)=> s + (l.amount - (showVat?0:l.taxamount)), 0);
      const incl = excl + vat;
      return { subTotalExcl:excl, vat, subTotalIncl:incl, total:incl };
    };

    const docs = [];
    if (groups.standard.length){
      docs.push({
        codeSuffix:'S',
        taxMode:'standard',
        titleLabel:`Facture #${header.tranId}`,
        lines: groups.standard,
        totals: calcTotals(groups.standard, true)
      });
    }
    if (groups.vatOnMargin.length){
      docs.push({
        codeSuffix:'M',
        taxMode:'vatOnMargin',
        titleLabel:`Facture #${header.tranId}`,
        lines: groups.vatOnMargin,
        totals: calcTotals(groups.vatOnMargin, false)
      });
    }

    return {
      labels,   // déjà traduits selon la langue client
      header,
      documents: docs,
      payment: {
        hasDueDate: !!header.dueDate,
        dueDate: header.dueDate,
        settledOn: settledOn
      }
    };
  }

  function beforeLoad(ctx){
    if (ctx.type !== ctx.UserEventType.PRINT) return;
    log.debug("START");
    const rec = ctx.newRecord;
    const payload = buildPayload(rec);

    log.debug("payload", payload);

    const f = ctx.form.addField({
      id: 'custpage_invoice_payload_json',
      type: serverWidget.FieldType.LONGTEXT,
      label: 'Invoice JSON (volatile)'
    });
    f.updateDisplayType({ displayType: serverWidget.FieldDisplayType.HIDDEN });
    f.defaultValue = JSON.stringify(payload);
  }

  return { beforeLoad };
});
