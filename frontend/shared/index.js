// Plans, services and the counting rule. The API and the web page read this same file.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.Climeam = root.Climeam || {}).plans = make(); })(typeof self !== 'undefined' ? self : this, function () {
  const PLANS = {
    starter: { key: 'starter', name: 'Starter', priceUsdMonthly: 49, conversationsPerMonth: 300, crmLevel: 'simple', channels: ['whatsapp'], teamSeats: 2,
      services: ['whatsapp', 'inbox', 'live_replies', 'ai_setup', 'simple_crm', 'lead_capture', 'human_takeover', 'basic_reports', 'invoices'] },
    growth: { key: 'growth', name: 'Growth', priceUsdMonthly: 99, conversationsPerMonth: 1000, crmLevel: 'standard', channels: ['whatsapp', 'instagram', 'facebook'], teamSeats: 5,
      services: ['whatsapp', 'instagram', 'facebook', 'inbox', 'live_replies', 'ai_setup', 'standard_crm', 'lead_capture', 'human_takeover', 'booking', 'orders', 'invoices', 'follow_up', 'pipeline', 'tags_groups', 'quick_replies', 'templates', 'basic_automations', 'analytics'] },
    pro: { key: 'pro', name: 'Pro', priceUsdMonthly: 199, conversationsPerMonth: 2000, crmLevel: 'advanced', channels: ['whatsapp', 'instagram', 'facebook', 'website', 'telegram', 'tiktok', 'x'], teamSeats: 15,
      services: ['whatsapp', 'instagram', 'facebook', 'website_chat', 'telegram', 'tiktok', 'x', 'all_social_media', 'ecommerce_sync', 'erp_sync', 'inbox', 'live_replies', 'ai_setup', 'advanced_crm', 'lead_capture', 'human_takeover', 'booking', 'orders', 'invoices', 'follow_up', 'pipeline', 'tags_groups', 'quick_replies', 'templates', 'campaigns', 'basic_automations', 'advanced_automations', 'chatbot_flows', 'fraud_checker', 'lead_finder', 'api_webhooks', 'white_label', 'analytics', 'advanced_analytics', 'custom_fields', 'multi_location'] }
  };
  const SERVICE_KEYS = ['whatsapp', 'facebook', 'instagram', 'website_chat', 'telegram', 'tiktok', 'x', 'all_social_media', 'ecommerce_sync', 'erp_sync', 'booking', 'orders', 'invoices', 'campaigns', 'basic_automations', 'advanced_automations', 'chatbot_flows', 'fraud_checker', 'lead_finder', 'api_webhooks', 'white_label', 'simple_crm', 'standard_crm', 'advanced_crm', 'inbox', 'live_replies', 'ai_setup', 'lead_capture', 'human_takeover', 'follow_up', 'pipeline', 'tags_groups', 'quick_replies', 'templates', 'analytics', 'advanced_analytics', 'custom_fields', 'multi_location', 'basic_reports'];
  // The switches staff use most, in the order they are shown.
  const ADMIN_SERVICES = [['whatsapp', 'WhatsApp'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['website_chat', 'Website chat'], ['telegram', 'Telegram'], ['tiktok', 'TikTok'], ['x', 'X'], ['ecommerce_sync', 'Ecommerce sync'], ['erp_sync', 'ERP/CRM sync'], ['booking', 'Booking'], ['orders', 'Orders'], ['invoices', 'Invoices'], ['campaigns', 'Campaigns'], ['basic_automations', 'Automations'], ['chatbot_flows', 'Chatbot flows'], ['fraud_checker', 'Fraud checker'], ['lead_finder', 'Lead finder'], ['api_webhooks', 'API and webhooks'], ['white_label', 'White-label']];
  // Sold later: shown as "Planned" everywhere, never as ready.
  const PLANNED_SERVICES = ['ecommerce_sync', 'lead_finder', 'api_webhooks'];
  // During the free trial these are open too, so a new customer can test a whole sale from chat to invoice.
  const TRIAL_SERVICES = ['website_chat', 'booking', 'orders'];
  const TRIAL_DAYS = 14;
  const CREDIT_PACK = { key: 'pack500', conversations: 500, priceUsd: 19 };
  const CRM_LEVELS = {
    simple: { key: 'simple', name: 'Simple CRM', features: ['Contacts and customer profile', 'Chat history', 'Tags and notes', 'Lead list', 'Follow-up list', 'Search and filter'] },
    standard: { key: 'standard', name: 'Standard CRM', features: ['Everything in Simple', 'Lead pipeline board', 'Assigned team member', 'Follow-up tasks and due dates', 'Quick replies', 'Message templates', 'Basic automations', 'Reports by channel'] },
    advanced: { key: 'advanced', name: 'Advanced CRM', features: ['Everything in Standard', 'Campaign audiences', 'Chatbot flows', 'ERP/CRM sync', 'Fraud checker', 'Activity log', 'White-label chat'] }
  };
  // Fair counting rule: 1 counted conversation = same customer, same channel, within 24 hours, up to 10 AI replies.
  const CONVERSATION_RULE = { windowHours: 24, aiRepliesPerCountedConversation: 10 };
  function countedConversations(aiReplies) { return Math.max(1, Math.ceil((aiReplies || 0) / CONVERSATION_RULE.aiRepliesPerCountedConversation)); }
  // Cloudflare Workers AI USD per 1 million tokens, checked 31 December 2026. Free allocation: 10,000 Neurons/day.
  const AI_MODELS = {
    '@cf/meta/llama-3.1-8b-instruct-fp8-fast': { name: 'Cloudflare Workers AI - Llama 3.1 8B Fast', input: 0.045, cached: 0, output: 0.384 },
    'gemini-3.1-flash-lite': { name: 'Gemini Flash Lite (fallback)', input: 0, cached: 0, output: 0 }
  };
  return { PLANS, SERVICE_KEYS, ADMIN_SERVICES, PLANNED_SERVICES, TRIAL_SERVICES, TRIAL_DAYS, CREDIT_PACK, CRM_LEVELS, CONVERSATION_RULE, AI_MODELS, countedConversations };
});
