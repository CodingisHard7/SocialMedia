// AI costs in credits with Mosscal AI (must match supabase/functions/ai). Free with the user's own key.
export const CREDITS_PER_PLANNED_POST = 2;
export const CREDITS_PER_WRITE = 1;

/** AI drafts nobody has touched yet: safe to re-plan. */
export const isUntouchedDraft = (p) => p.drafted_by_ai && p.version === 1 && p.client_status === 'not_shared' && !(p.media || []).length;

export const PROVIDER_LABEL = { managed: 'Mosscal AI', openai: 'OpenAI', anthropic: 'Anthropic (Claude)', google: 'Google (Gemini)' };
