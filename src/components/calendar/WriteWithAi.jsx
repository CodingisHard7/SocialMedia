import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Sparkles } from 'lucide-react';
import { backend } from '@/api/backend';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { parseHashtags } from '@/lib/post';

/** Writes or rewrites the post with AI. Fills the form; nothing is saved until the user taps Save. */
export default function WriteWithAi({ clientId, form, onApply }) {
  const queryClient = useQueryClient();
  const [instruction, setInstruction] = useState('');
  const hasText = Boolean(form.caption.trim());
  const write = useMutation({
    mutationFn: () => backend.ai.writePost({
      clientId, instruction,
      post: { ...form, hashtags: parseHashtags(form.hashtags) },
    }),
    onSuccess: (out) => {
      queryClient.invalidateQueries({ queryKey: ['entitlement'] });
      const overrides = out.caption_overrides || {};
      onApply({
        topic: out.topic || form.topic,
        headline: out.headline || form.headline,
        caption: out.caption || form.caption,
        caption_overrides: overrides,
        same_caption: Object.keys(overrides).length === 0,
        hashtags: (out.hashtags || []).length ? parseHashtags(out.hashtags).join(' ') : form.hashtags,
      });
      setInstruction('');
    },
  });

  return (
    <div className="space-y-2 rounded-lg border border-primary/30 bg-accent/40 p-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input aria-label="What should the AI do?" value={instruction} onChange={(e) => setInstruction(e.target.value)} maxLength={500}
          placeholder={hasText ? 'Optional: e.g. shorter, more playful, mention the patio' : 'Optional: anything the AI should know'}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); write.mutate(); } }} />
        <Button type="button" variant="secondary" className="shrink-0" disabled={write.isPending} onClick={() => write.mutate()}>
          {write.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />}
          {write.isPending ? 'Writing…' : hasText ? 'Rewrite with AI' : 'Write with AI'}
        </Button>
      </div>
      {write.error && <p className="text-sm text-destructive" role="alert">{write.error.message}</p>}
      {write.isSuccess && <p className="text-xs text-muted-foreground" role="status">Filled in below. Review it, then Save.</p>}
    </div>
  );
}
