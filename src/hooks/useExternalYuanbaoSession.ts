import { useMemo } from 'react';
import { buildExternalWelcomeMessage } from '@/data/externalYuanbaoContent';
import { useYuanbaoChat } from '@/hooks/useYuanbaoChat';
import type { YuanbaoSession } from '@/hooks/useYuanbaoSession';

/**
 * 会外元宝独立会话状态：
 * 与会中侧栏的 `useYuanbaoSession` 完全隔离，仅包含会外欢迎消息，不自动推送会中纪要或录音卡片。
 */
export function useExternalYuanbaoSession(): YuanbaoSession {
  const initialMessages = useMemo(() => [buildExternalWelcomeMessage()], []);
  return useYuanbaoChat(initialMessages);
}
