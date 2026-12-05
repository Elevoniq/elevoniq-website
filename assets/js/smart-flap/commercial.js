/**
 * smart-flap/commercial.js — Kaufmännische Berechnung des Quick Checks
 *
 * Getrennt von der energetischen Komponente (energy.js). Rechnet nur mit
 * Geldbeträgen und einer übergebenen Endenergiemenge; enthält keine eigenen
 * Zahlenwerte (alle Parameter aus config.js).
 *
 *   Jährliche Bruttoeinsparung = eingesparte Endenergie × Energiepreis
 *   Jährliche Nettoeinsparung  = Bruttoeinsparung − zusätzliche jährliche Kosten
 *   Statische Amortisation     = Gesamtinvestition / jährliche Nettoeinsparung
 *
 * Bei nicht positiver Nettoeinsparung gibt es keine Amortisationszeit.
 * Alle Werte netto, je Anlage. Keine Hochrechnung auf mehrere Anlagen.
 */
(function (root) {
  'use strict';

  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  /** Gesamtinvestition je Anlage inkl. Machbarkeitsstudie und ggf. Anrechnung. */
  function investment(c) {
    var installation = isNum(c.installationNet) ? c.installationNet : 0;
    var study = isNum(c.feasibilityStudyNet) ? c.feasibilityStudyNet : 0;
    var credit = c.feasibilityCreditedOnInstallation ? study : 0;
    return {
      installation: installation,
      study: study,
      studyCredit: credit,
      total: installation + study - credit
    };
  }

  /** Zusätzliche jährliche Kosten (Betreuung abzüglich Wartungseinsparungen). */
  function annualExtraCosts(c) {
    var service = isNum(c.annualServiceNet) ? c.annualServiceNet : 0;
    var maint = isNum(c.annualMaintenanceSavingsNet) ? c.annualMaintenanceSavingsNet : 0;
    return service - maint;
  }

  /** Energiepreis prüfen; ungültige Eingaben fallen auf den Beispielpreis zurück. */
  function sanitizePrice(value, c) {
    var def = c.defaultEnergyPriceEurPerKWh;
    if (value === undefined || value === null || value === '') {
      return { price: def, usedDefault: true, error: null };
    }
    var v = typeof value === 'number' ? value : parseFloat(String(value).replace(',', '.'));
    if (!isNum(v) || v < c.energyPriceMinEurPerKWh || v > c.energyPriceMaxEurPerKWh) {
      return { price: def, usedDefault: true, error: 'out_of_range' };
    }
    return { price: v, usedDefault: v === def, error: null };
  }

  function grossSavings(savedFinalEnergyKWh, price) {
    if (!isNum(savedFinalEnergyKWh) || !isNum(price) || savedFinalEnergyKWh < 0 || price < 0) return null;
    return savedFinalEnergyKWh * price;
  }

  function netSavings(gross, extraCosts) {
    if (!isNum(gross) || !isNum(extraCosts)) return null;
    return gross - extraCosts;
  }

  /**
   * Statische Amortisation in Jahren.
   * status: 'ok' | 'over_cap' | 'not_positive' | 'invalid'
   */
  function staticPayback(totalInvestment, net, capYears) {
    if (!isNum(totalInvestment) || !isNum(net) || totalInvestment < 0) return { years: null, status: 'invalid' };
    if (net <= 0) return { years: null, status: 'not_positive' };
    var years = totalInvestment / net;
    if (isNum(capYears) && years > capYears) return { years: years, status: 'over_cap' };
    return { years: years, status: 'ok' };
  }

  /**
   * Amortisations-Schwelle: Welche Einsparung wäre nötig, damit sich die
   * Investition in `years` Jahren statisch amortisiert?
   */
  function threshold(totalInvestment, years, extraCosts, price) {
    if (!isNum(totalInvestment) || !isNum(years) || years <= 0 || !isNum(extraCosts) || !isNum(price) || price <= 0) {
      return null;
    }
    var requiredNet = totalInvestment / years;
    var requiredGross = requiredNet + extraCosts;
    return {
      years: years,
      requiredNet: requiredNet,
      requiredGross: requiredGross,
      requiredFinalEnergyKWh: requiredGross / price
    };
  }

  root.ElevonIQSmartFlapCommercial = {
    investment: investment,
    annualExtraCosts: annualExtraCosts,
    sanitizePrice: sanitizePrice,
    grossSavings: grossSavings,
    netSavings: netSavings,
    staticPayback: staticPayback,
    threshold: threshold
  };
})(typeof window !== 'undefined' ? window : this);
