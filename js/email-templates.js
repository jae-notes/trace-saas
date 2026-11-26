(function (globalScope) {
  'use strict';

  function formatMoney(value) {
    const num = Number(value);
    return Number.isFinite(num) ? '$' + num.toFixed(2) : '$0.00';
  }

  /**
   * Generate a polished local email draft for rate negotiation or subscription cancellation.
   */
  function buildEmailDraft(options) {
    const name = (options && options.name) ? String(options.name).trim() : 'your service';
    const frequency = (options && options.frequency) ? String(options.frequency).toLowerCase() : 'monthly';
    const currentAmount = formatMoney(options && options.current_amount);
    const hasPrevious = options && options.previous_amount !== null && options.previous_amount !== undefined;
    const previousAmount = hasPrevious ? formatMoney(options.previous_amount) : null;
    const priceHike = Boolean(options && options.price_hike && hasPrevious);
    const hikeDate = (options && options.hike_date) ? String(options.hike_date).trim() : '';
    const actionType = (options && options.action_type === 'negotiate' && priceHike) ? 'negotiate' : 'cancel';

    if (actionType === 'negotiate') {
      const datePhrase = hikeDate ? ' starting on ' + hikeDate : '';
      return {
        subject: 'Billing Inquiry: Rate Increase on My ' + name + ' Account',
        body:
          'Hello ' + name + ' Billing Support,\n\n' +
          'I noticed that my ' + frequency + ' rate increased from ' + previousAmount + ' to ' + currentAmount + datePhrase + '.\n\n' +
          'I have been a loyal customer and would like to keep my subscription active, provided we can restore my previous rate of ' +
          previousAmount + ' or apply a loyalty retention discount to my account. ' +
          'If a rate adjustment is not available, please let me know so I can cancel before the next billing cycle.\n\n' +
          'Thank you for your help,\n' +
          '[Your Name]\n' +
          '[Account Email]'
      };
    }

    const hikeReason = priceHike
      ? ' following the recent rate increase from ' + previousAmount + ' to ' + currentAmount + (hikeDate ? ' on ' + hikeDate : '')
      : '';

    return {
      subject: 'Subscription Cancellation Request — ' + name,
      body:
        'Hello ' + name + ' Billing Support,\n\n' +
        'Please cancel my ' + frequency + ' subscription (' + currentAmount + ') effective immediately' + hikeReason +
        ' and disable all future auto-renewals on my payment method.\n\n' +
        'Please reply with written confirmation once the cancellation has been processed.\n\n' +
        'Thank you,\n' +
        '[Your Name]\n' +
        '[Account Email]'
    };
  }

  /**
   * Generate a concise 2-3 sentence live-chat or retention-call script ready to paste or read aloud.
   */
  function buildChatScript(options) {
    const name = (options && options.name) ? String(options.name).trim() : 'your service';
    const frequency = (options && options.frequency) ? String(options.frequency).toLowerCase() : 'monthly';
    const currentAmount = formatMoney(options && options.current_amount);
    const hasPrevious = options && options.previous_amount !== null && options.previous_amount !== undefined;
    const previousAmount = hasPrevious ? formatMoney(options.previous_amount) : null;
    const priceHike = Boolean(options && options.price_hike && hasPrevious);
    const hikeDate = (options && options.hike_date) ? String(options.hike_date).trim() : '';
    const actionType = (options && options.action_type === 'negotiate' && priceHike) ? 'negotiate' : 'cancel';

    if (actionType === 'negotiate') {
      const datePhrase = hikeDate ? ' on ' + hikeDate : '';
      return {
        body:
          'Hi, I noticed my ' + frequency + ' ' + name + ' bill went up from ' + previousAmount + ' to ' + currentAmount + datePhrase + '. ' +
          'I would like to stay as a customer if you can restore my ' + previousAmount + ' rate or apply a loyalty retention offer. ' +
          'If not, please help me cancel before my next billing date.'
      };
    }

    const hikePhrase = priceHike
      ? ' after the recent increase from ' + previousAmount + ' to ' + currentAmount + (hikeDate ? ' on ' + hikeDate : '')
      : '';

    return {
      body:
        'Hi, I would like to cancel my ' + frequency + ' ' + name + ' plan (' + currentAmount + ') effective immediately' + hikePhrase +
        ' and stop all future auto-renewals. Could you process the cancellation now and share my confirmation number?'
    };
  }

  const EmailTemplates = {
    buildEmailDraft,
    buildChatScript
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = EmailTemplates;
  }
  globalScope.Trace = globalScope.Trace || {};
  globalScope.Trace.EmailTemplates = EmailTemplates;
})(typeof window !== 'undefined' ? window : globalThis);
