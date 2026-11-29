'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { markConversationRead } from '@/app/actions';

/** Rafraîchit la conversation toutes les 5 secondes quand la page est visible, et la marque comme lue. */
export function ConversationLive({ conversationId, lastMessageId }: { conversationId: string; lastMessageId: string | null }) {
  const router = useRouter();
  useEffect(() => {
    markConversationRead(conversationId);
  }, [conversationId, lastMessageId]);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    const id = setInterval(tick, 5000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [router]);
  useEffect(() => {
    document.getElementById('fin-conversation')?.scrollIntoView({ block: 'end' });
  }, [lastMessageId]);
  return null;
}
