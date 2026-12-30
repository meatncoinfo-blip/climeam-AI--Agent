export type PlanKey = 'starter' | 'growth' | 'pro';
export type CrmLevel = 'simple' | 'standard' | 'advanced';
export interface Plan { key: PlanKey; name: string; priceUsdMonthly: number; conversationsPerMonth: number; crmLevel: CrmLevel; channels: string[]; teamSeats: number; services: string[]; }
export declare const PLANS: Record<PlanKey, Plan>;
export declare const SERVICE_KEYS: string[];
export declare const ADMIN_SERVICES: [string, string][];
export declare const TRIAL_SERVICES: string[];
export declare const TRIAL_DAYS: number;
export declare const CREDIT_PACK: { key: string; conversations: number; priceUsd: number };
export declare const CRM_LEVELS: Record<CrmLevel, { key: CrmLevel; name: string; features: string[] }>;
export declare const CONVERSATION_RULE: { windowHours: number; aiRepliesPerCountedConversation: number };
export declare const AI_MODELS: Record<string, { name: string; input: number; cached: number; output: number }>;
export declare function countedConversations(aiReplies: number): number;
